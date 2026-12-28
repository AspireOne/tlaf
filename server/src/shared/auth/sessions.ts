import { settings } from "@tlaf/settings";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import { createToken, hashToken } from "#/shared/auth/tokens.ts";
import { AppError } from "#/shared/http/errors.ts";
import { formatInstant, type Clock } from "#/shared/time.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { Context } from "hono";
import type { Kysely } from "kysely";

const COOKIE = "tlaf_session";
const SESSION = Temporal.Duration.from({ hours: settings.accounts.sessionDays * 24 });

export type SignedInUser = {
  id: number;
  email: string;
  name: string;
  pictureUrl: string | null;
  isAdmin: boolean;
};

export type Sessions = ReturnType<typeof createSessions>;

/**
 * Signs people in with a cookie. The extension uses the same one: Chrome sends it with an
 * extension's requests to a host it has permission for.
 */
export function createSessions(db: Kysely<Database>, publicUrl: string, now: Clock) {
  const secure = publicUrl.startsWith("https:");
  // `__Host-` keeps sites on neighbouring subdomains from planting a session of their own, which
  // would send this person's recordings to somebody else's account. Browsers accept it only over
  // HTTPS.
  const prefix = secure ? "host" : undefined;

  async function start(c: Context, userId: number): Promise<void> {
    const token = createToken();
    await db
      .insertInto("session")
      .values({
        tokenHash: hashToken(token),
        userId,
        expiresAt: formatInstant(now().add(SESSION)),
      })
      .execute();
    setCookie(c, COOKIE, token, {
      prefix,
      httpOnly: true,
      secure,
      sameSite: "Lax",
      path: "/",
      maxAge: SESSION.total("seconds"),
    });
  }

  async function end(c: Context): Promise<void> {
    const token = getCookie(c, COOKIE, prefix);
    if (token != null) {
      await db.deleteFrom("session").where("tokenHash", "=", hashToken(token)).execute();
    }
    deleteCookie(c, COOKIE, { prefix, path: "/", secure });
  }

  async function findUser(c: Context): Promise<SignedInUser | null> {
    const token = getCookie(c, COOKIE, prefix);
    if (token == null) return null;
    const row = await db
      .selectFrom("session")
      .innerJoin("user", "user.id", "session.userId")
      .select(["user.id", "user.email", "user.name", "user.pictureUrl", "user.isAdmin"])
      .where("session.tokenHash", "=", hashToken(token))
      .where("session.expiresAt", ">", formatInstant(now()))
      .where("user.deactivatedAt", "is", null)
      .executeTakeFirst();
    return row == null ? null : { ...row, isAdmin: row.isAdmin === 1 };
  }

  async function requireUser(c: Context): Promise<SignedInUser> {
    const user = await findUser(c);
    if (user == null) throw new AppError("signed_out", "Sign in first");
    return user;
  }

  async function requireAdmin(c: Context): Promise<SignedInUser> {
    const user = await requireUser(c);
    if (!user.isAdmin) throw new AppError("forbidden", "Only an administrator can do this");
    return user;
  }

  return { start, end, findUser, requireUser, requireAdmin };
}
