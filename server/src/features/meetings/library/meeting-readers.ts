import { AppError } from "#/shared/http/errors.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { ExpressionBuilder, Kysely } from "kysely";

/** For queries: the person recorded the meeting, or its owner added them. */
export const whereReadableBy = (userId: number) => (eb: ExpressionBuilder<Database, "meeting">) =>
  eb.or([
    eb("meeting.ownerId", "=", userId),
    eb.exists(
      eb
        .selectFrom("meetingReader")
        .select("meetingReader.userId")
        .whereRef("meetingReader.meetingId", "=", "meeting.id")
        .where("meetingReader.userId", "=", userId),
    ),
  ]);

/** For queries: one of the two people recorded the meeting and added the other. */
export const whereSharedBetween =
  (userId: number, personId: number) => (eb: ExpressionBuilder<Database, "meeting">) =>
    eb.and([
      eb("meeting.ownerId", "in", [userId, personId]),
      eb.exists(
        eb
          .selectFrom("meetingReader")
          .select("meetingReader.userId")
          .whereRef("meetingReader.meetingId", "=", "meeting.id")
          .where("meetingReader.userId", "in", [userId, personId]),
      ),
    ]);

/** For queries: the meeting's owner added somebody. */
export const hasReaders = (eb: ExpressionBuilder<Database, "meeting">) =>
  eb.exists(
    eb
      .selectFrom("meetingReader")
      .select("meetingReader.userId")
      .whereRef("meetingReader.meetingId", "=", "meeting.id"),
  );

/** The people the owner has added, by meeting. */
export async function readersOf(db: Kysely<Database>, meetingIds: readonly string[]) {
  const readers = await db
    .selectFrom("meetingReader")
    .innerJoin("user", "user.id", "meetingReader.userId")
    .select(["meetingReader.meetingId", "user.id", "user.name", "user.email", "user.pictureUrl"])
    .where("meetingReader.meetingId", "in", meetingIds)
    .orderBy("user.name")
    .execute();
  return Map.groupBy(readers, ({ meetingId }) => meetingId);
}

/** Everybody a meeting can be shared with, and whether the call seems to have had them in it. */
export async function listColleagues(db: Kysely<Database>, ownerId: number, meetingId: string) {
  const people = await db
    .selectFrom("user")
    .select(["id", "name", "email", "pictureUrl", "deactivatedAt"])
    .orderBy("name")
    .execute();
  const participants = await db
    .selectFrom("participant")
    .select("name")
    .where("meetingId", "=", meetingId)
    .execute();
  const inCall = new Set(participants.map(({ name }) => nameKey(name)));
  const namesakes = Map.groupBy(people, ({ name }) => nameKey(name));
  return people
    .filter(({ id, deactivatedAt }) => id !== ownerId && deactivatedAt == null)
    .map(({ id, name, email, pictureUrl }) => {
      const key = nameKey(name);
      // Of two people with the same name, nobody can tell which one it was. One of them may well
      // be the owner, whom Meet shows too.
      const wasInCall = inCall.has(key) && namesakes.get(key)?.length === 1;
      return { id, name, email, pictureUrl, wasInCall };
    });
}

/**
 * Only case and spacing may differ. Meet and the account usually take the name from the same Google
 * account, while accents and the order of words can tell two people apart.
 */
const nameKey = (name: string) =>
  name.normalize("NFC").toLowerCase().trim().replaceAll(/\s+/gu, " ");

export async function addReader(
  db: Kysely<Database>,
  meetingId: string,
  userId: number,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom("user")
      .select("id")
      .where("id", "=", userId)
      .where("deactivatedAt", "is", null)
      .executeTakeFirst();
    if (user == null) throw new AppError("not_found", "No such account");
    await trx
      .insertInto("meetingReader")
      .values({ meetingId, userId })
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  });
}

export async function removeReader(
  db: Kysely<Database>,
  meetingId: string,
  userId: number,
): Promise<void> {
  await db
    .deleteFrom("meetingReader")
    .where("meetingId", "=", meetingId)
    .where("userId", "=", userId)
    .execute();
}
