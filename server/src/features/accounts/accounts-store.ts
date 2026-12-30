import { AppError } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";
import { formatInstant } from "#/shared/time.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { GoogleIdentity } from "./google-client.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "accounts" });

const MAX_NAME_LENGTH = 100;

export async function hasUsers(db: Kysely<Database>): Promise<boolean> {
  return (await db.selectFrom("user").select("id").limit(1).executeTakeFirst()) != null;
}

/** Why somebody Google has identified may not sign in. */
export type Refusal = "no_access" | "deactivated";

/**
 * Finds the account of somebody Google has identified, or says why they may not sign in.
 * Creates the account for the first person ever, who becomes the administrator, for people an
 * administrator added, and for people from the allowed domain.
 */
export async function admit(
  db: Kysely<Database>,
  now: Temporal.Instant,
  person: GoogleIdentity,
  allowedDomain: string | null,
): Promise<{ userId: number } | { refusal: Refusal }> {
  const { googleId, email, pictureUrl, domain } = person;
  const name = person.name.slice(0, MAX_NAME_LENGTH);
  if (!person.isEmailVerified) return { refusal: "no_access" };
  const isFromDomain = allowedDomain != null && domain === allowedDomain;
  // A personal Google account can keep the company address of somebody who has left. It gets
  // nothing for that address: neither an account nor a place on the list.
  const ownsEmail = allowedDomain == null || isFromDomain || !email.endsWith(`@${allowedDomain}`);
  return db.transaction().execute(async (trx) => {
    const known = await trx
      .selectFrom("user")
      .select(["id", "googleId", "deactivatedAt"])
      .where((eb) => eb.or([eb("googleId", "=", googleId), eb("email", "=", email)]))
      // The address may meanwhile belong to another account.
      .orderBy((eb) => eb("googleId", "is", googleId), "desc")
      .executeTakeFirst();
    if (known != null) {
      if (known.googleId != null && known.googleId !== googleId) {
        log.warn({ userId: known.id }, "The account's email now belongs to another Google account");
        return { refusal: "no_access" };
      }
      if (known.googleId == null && !ownsEmail) return { refusal: "no_access" };
      if (known.deactivatedAt != null) return { refusal: "deactivated" };
      await trx
        .updateTable("user")
        .set({ googleId, name, pictureUrl })
        .where("id", "=", known.id)
        .execute();
      if (ownsEmail) await followEmail(trx, known.id, email);
      return { userId: known.id };
    }

    if (!ownsEmail) return { refusal: "no_access" };
    const isFirst = !(await hasUsers(trx));
    const added = await trx
      .deleteFrom("allowedEmail")
      .where("email", "=", email)
      .returning("email")
      .executeTakeFirst();
    const mayJoin = added != null || isFromDomain || (allowedDomain == null && isFirst);
    if (!mayJoin) return { refusal: "no_access" };
    const { id } = await trx
      .insertInto("user")
      .values({
        googleId,
        email,
        name,
        pictureUrl,
        isAdmin: isFirst ? 1 : 0,
        createdAt: formatInstant(now),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    log.info({ userId: id, isAdmin: isFirst }, "Account created");
    return { userId: id };
  });
}

/** Reserved for no real address, so no Google account can ever have it. */
const REVIEWER = { email: "reviewer@tlaf.invalid", name: "Reviewer" };

/**
 * Finds or creates the account of the browser stores' reviewers. Never the first one on a server:
 * nobody would become the administrator after it.
 */
export async function admitReviewer(
  db: Kysely<Database>,
  now: Temporal.Instant,
): Promise<{ userId: number } | { refusal: Refusal }> {
  return db.transaction().execute(async (trx) => {
    const known = await trx
      .selectFrom("user")
      .select(["id", "deactivatedAt"])
      .where("email", "=", REVIEWER.email)
      .executeTakeFirst();
    if (known?.deactivatedAt != null) return { refusal: "deactivated" };
    if (known != null) return { userId: known.id };
    if (!(await hasUsers(trx))) return { refusal: "no_access" };
    const { id } = await trx
      .insertInto("user")
      .values({ ...REVIEWER, isAdmin: 0, createdAt: formatInstant(now) })
      .returning("id")
      .executeTakeFirstOrThrow();
    log.info({ userId: id }, "Reviewer's account created");
    return { userId: id };
  });
}

/** People can change the address of their Google account. Another account may still have it here. */
async function followEmail(trx: Kysely<Database>, userId: number, email: string): Promise<void> {
  const others = await trx
    .selectFrom("user")
    .select("id")
    .where("email", "=", email)
    .where("id", "!=", userId)
    .execute();
  if (others.length > 0) return;
  await trx.updateTable("user").set({ email }).where("id", "=", userId).execute();
  // An administrator may have added the new address, not knowing whose it is.
  await trx.deleteFrom("allowedEmail").where("email", "=", email).execute();
}

/** Lets somebody sign in. Adding an address twice changes nothing. */
export async function allowEmail(
  db: Kysely<Database>,
  now: Temporal.Instant,
  email: string,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const account = await trx
      .selectFrom("user")
      .select("id")
      .where("email", "=", email)
      .executeTakeFirst();
    if (account != null) throw new AppError("email_taken", "An account with this email exists");
    await trx
      .insertInto("allowedEmail")
      .values({ email, createdAt: formatInstant(now) })
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  });
}

/** What an administrator wants with somebody else's account. */
type Management = { adminId: number; userId: number };

/** Makes somebody an administrator or a member. */
export const setAdmin = (db: Kysely<Database>, target: Management, isAdmin: boolean) =>
  manageUser(db, target, (trx) =>
    trx
      .updateTable("user")
      .set({ isAdmin: isAdmin ? 1 : 0 })
      .where("id", "=", target.userId)
      .execute(),
  );

/** Locks an account, signs its owner out everywhere and disconnects their apps, or opens it again. */
export const setActive = (
  db: Kysely<Database>,
  now: Temporal.Instant,
  target: Management,
  isActive: boolean,
) =>
  manageUser(db, target, async (trx) => {
    const { userId } = target;
    const deactivatedAt = isActive ? null : formatInstant(now);
    await trx.updateTable("user").set({ deactivatedAt }).where("id", "=", userId).execute();
    if (isActive) return;
    await trx.deleteFrom("session").where("userId", "=", userId).execute();
    await trx.deleteFrom("oauthCode").where("userId", "=", userId).execute();
    await trx.deleteFrom("oauthGrant").where("userId", "=", userId).execute();
  });

/** Deletes a deactivated account. Its meetings go with it, and the sweeper deletes their audio. */
export const deleteUser = (db: Kysely<Database>, target: Management) =>
  manageUser(db, target, async (trx, { deactivatedAt }) => {
    if (deactivatedAt == null) throw new AppError("forbidden", "Deactivate the account first");
    await trx.deleteFrom("user").where("id", "=", target.userId).execute();
  });

/**
 * Lets an administrator do something with somebody else's account. Nobody can change their own,
 * so one administrator always remains. That they still are one is checked together with the
 * change: otherwise two could take the role from each other at the same moment.
 */
async function manageUser(
  db: Kysely<Database>,
  { adminId, userId }: Management,
  manage: (trx: Kysely<Database>, user: { deactivatedAt: string | null }) => Promise<unknown>,
): Promise<void> {
  if (adminId === userId) throw new AppError("forbidden", "This is your own account");
  await db.transaction().execute(async (trx) => {
    const admin = await trx
      .selectFrom("user")
      .select("id")
      .where("id", "=", adminId)
      .where("isAdmin", "=", 1)
      .where("deactivatedAt", "is", null)
      .executeTakeFirst();
    if (admin == null) throw new AppError("forbidden", "Only an administrator can do this");
    const user = await trx
      .selectFrom("user")
      .select("deactivatedAt")
      .where("id", "=", userId)
      .executeTakeFirst();
    if (user == null) throw new AppError("not_found", "No such account");
    await manage(trx, user);
  });
}
