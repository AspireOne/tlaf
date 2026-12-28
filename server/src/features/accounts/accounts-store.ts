import { AppError } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";
import { formatInstant } from "#/shared/time.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { GoogleIdentity } from "./google-client.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "accounts" });

export const MAX_NAME_LENGTH = 100;

export async function hasUsers(db: Kysely<Database>): Promise<boolean> {
  return (await db.selectFrom("user").select("id").limit(1).executeTakeFirst()) != null;
}

/**
 * Returns the account of somebody Google has identified, or null when they have no access.
 * Creates the account for the first person ever, who becomes the administrator, for people an
 * administrator added, and for people from the allowed domain.
 */
export async function admit(
  db: Kysely<Database>,
  now: Temporal.Instant,
  person: GoogleIdentity,
  allowedDomain: string | null,
): Promise<number | null> {
  const { googleId, email, name, domain } = person;
  if (!person.isEmailVerified) return null;
  return db.transaction().execute(async (trx) => {
    const known = await trx
      .selectFrom("user")
      .select(["id", "googleId"])
      .where((eb) => eb.or([eb("googleId", "=", googleId), eb("email", "=", email)]))
      // The address may meanwhile belong to another account.
      .orderBy((eb) => eb("googleId", "is", googleId), "desc")
      .executeTakeFirst();
    if (known?.googleId === googleId) return known.id;
    if (known?.googleId === null) {
      await trx.updateTable("user").set({ googleId }).where("id", "=", known.id).execute();
      return known.id;
    }
    if (known != null) {
      log.warn({ userId: known.id }, "The account's email now belongs to another Google account");
      return null;
    }

    const isFirst = !(await hasUsers(trx));
    const added = await trx
      .deleteFrom("allowedEmail")
      .where("email", "=", email)
      .returning("email")
      .executeTakeFirst();
    const mayJoin = added != null || (allowedDomain == null ? isFirst : domain === allowedDomain);
    if (!mayJoin) return null;
    const { id } = await trx
      .insertInto("user")
      .values({
        googleId,
        email,
        name: name.slice(0, MAX_NAME_LENGTH),
        isAdmin: isFirst ? 1 : 0,
        createdAt: formatInstant(now),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    log.info({ userId: id, isAdmin: isFirst }, "Account created");
    return id;
  });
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

/** Deletes an account with all its meetings. The sweeper deletes their audio. */
export async function deleteUser(db: Kysely<Database>, userId: number): Promise<void> {
  await db.deleteFrom("user").where("id", "=", userId).execute();
}
