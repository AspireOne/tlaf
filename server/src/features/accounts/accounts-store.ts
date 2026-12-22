import { settings } from "@tlaf/settings";

import { createToken, hashToken } from "#/shared/auth/tokens.ts";
import { isConstraintError } from "#/shared/db/constraint-errors.ts";
import { AppError } from "#/shared/http/errors.ts";
import { formatInstant } from "#/shared/time.ts";

import { hashPassword } from "./passwords.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Kysely } from "kysely";

export async function hasUsers(db: Kysely<Database>): Promise<boolean> {
  return (await db.selectFrom("user").select("id").limit(1).executeTakeFirst()) != null;
}

/** Creates a single-use invitation and returns its token. */
export async function createInvitation(
  db: Kysely<Database>,
  now: Temporal.Instant,
  { makesAdmin }: { makesAdmin: boolean },
): Promise<{ token: string; expiresAt: string }> {
  const token = createToken();
  const expiresAt = formatInstant(now.add({ hours: settings.accounts.invitationDays * 24 }));
  await db
    .insertInto("invitation")
    .values({ tokenHash: hashToken(token), makesAdmin: makesAdmin ? 1 : 0, expiresAt })
    .execute();
  return { token, expiresAt };
}

/** The address a person opens to accept an invitation. */
export function invitationUrl(publicUrl: string, token: string): string {
  return `${publicUrl}/invite/${token}`;
}

export async function isInvitationValid(
  db: Kysely<Database>,
  now: Temporal.Instant,
  token: string,
): Promise<boolean> {
  const row = await db
    .selectFrom("invitation")
    .select("tokenHash")
    .where("tokenHash", "=", hashToken(token))
    .where("expiresAt", ">", formatInstant(now))
    .executeTakeFirst();
  return row != null;
}

export type NewAccount = { email: string; name: string; password: string };

/** Uses up the invitation and creates the account. Returns the new user's ID. */
export async function acceptInvitation(
  db: Kysely<Database>,
  now: Temporal.Instant,
  token: string,
  account: NewAccount,
): Promise<number> {
  // Hashing is slow on purpose, so it stays outside the transaction.
  const passwordHash = await hashPassword(account.password);
  try {
    return await db.transaction().execute(async (trx) => {
      const invitation = await trx
        .deleteFrom("invitation")
        .where("tokenHash", "=", hashToken(token))
        .where("expiresAt", ">", formatInstant(now))
        .returning("makesAdmin")
        .executeTakeFirst();
      if (invitation == null) {
        throw new AppError("invitation_invalid", "The invitation was used or has expired");
      }
      const { id } = await trx
        .insertInto("user")
        .values({
          email: account.email,
          name: account.name,
          passwordHash,
          isAdmin: invitation.makesAdmin,
          createdAt: formatInstant(now),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return id;
    });
  } catch (error) {
    if (isConstraintError(error, "unique")) {
      throw new AppError("email_taken", "An account with this email exists");
    }
    throw error;
  }
}

/** Sets a new password and signs the person out everywhere. */
export async function resetPassword(
  db: Kysely<Database>,
  email: string,
  password: string,
): Promise<void> {
  const passwordHash = await hashPassword(password);
  await db.transaction().execute(async (trx) => {
    const user = await trx
      .updateTable("user")
      .set({ passwordHash })
      .where("email", "=", email.toLowerCase())
      .returning("id")
      .executeTakeFirst();
    if (user == null) throw new AppError("not_found", `No account uses ${email}`);
    await trx.deleteFrom("session").where("userId", "=", user.id).execute();
  });
}
