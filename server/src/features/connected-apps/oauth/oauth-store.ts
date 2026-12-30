import { createHash } from "node:crypto";

import { settings } from "@tlaf/settings";

import { createToken, hashToken } from "#/shared/auth/tokens.ts";
import { AppError } from "#/shared/http/errors.ts";
import { logger } from "#/shared/logger.ts";
import { formatInstant } from "#/shared/time.ts";

import { OAuthError } from "./oauth-error.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { OAuthClient } from "./oauth-client.ts";
import type { ExpressionBuilder, Kysely, Transaction } from "kysely";

const log = logger.child({ module: "connected-apps" });

const ACCESS_TOKEN = Temporal.Duration.from({
  minutes: settings.connectedApps.accessTokenMinutes,
});
const UNUSED = Temporal.Duration.from({ hours: settings.connectedApps.unusedDays * 24 });
/** An app exchanges its code at once. */
const CODE = Temporal.Duration.from({ minutes: 5 });
/** An app that runs several times at once, or did not get the answer, may repeat itself. */
const REPEATED_REFRESH = Temporal.Duration.from({ seconds: 30 });

export type TokenSet = { accessToken: string; refreshToken: string; expiresInSeconds: number };

/**
 * Lets an app in: the code it exchanges for its first tokens. Whoever deactivates a person deletes
 * their codes and grants, so none may appear afterwards: that they are active is checked together
 * with the change.
 */
export async function issueCode(
  db: Kysely<Database>,
  now: Temporal.Instant,
  userId: number,
  { clientId, clientName }: OAuthClient,
  { redirectUri, codeChallenge }: { redirectUri: string; codeChallenge: string },
): Promise<string> {
  const code = createToken();
  await db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom("user")
      .select("id")
      .where("id", "=", userId)
      .where("deactivatedAt", "is", null)
      .executeTakeFirst();
    if (user == null) throw new AppError("signed_out", "The account was deactivated");
    await trx.deleteFrom("oauthCode").where("expiresAt", "<=", formatInstant(now)).execute();
    await trx
      .insertInto("oauthCode")
      .values({
        ...{ codeHash: hashToken(code), userId, clientId, clientName, redirectUri, codeChallenge },
        expiresAt: formatInstant(now.add(CODE)),
      })
      .execute();
  });
  return code;
}

/**
 * Exchanges a code for tokens. It works once: a second use means that somebody else has it, so the
 * app is disconnected (OAuth 2.1 §4.1.3).
 */
export async function exchangeCode(
  db: Kysely<Database>,
  now: Temporal.Instant,
  exchange: { code: string; clientId: string; redirectUri: string; codeVerifier: string },
): Promise<TokenSet> {
  const result = await db.transaction().execute(async (trx) => {
    const code = await trx
      .selectFrom("oauthCode")
      .selectAll()
      .where("codeHash", "=", hashToken(exchange.code))
      .where("expiresAt", ">", formatInstant(now))
      .executeTakeFirst();
    // Checked before the reuse: whoever only found a used code must not be able to disconnect
    // the app with it.
    if (
      code == null ||
      code.clientId !== exchange.clientId ||
      code.redirectUri !== exchange.redirectUri ||
      code.codeChallenge !== toChallenge(exchange.codeVerifier)
    ) {
      return null;
    }
    if (code.grantId != null) {
      await trx.deleteFrom("oauthGrant").where("id", "=", code.grantId).execute();
      log.warn({ grantId: code.grantId }, "A code was used twice; the app is disconnected");
      return null;
    }
    const { userId, clientId, clientName, codeHash } = code;
    const { id: grantId } = await trx
      .insertInto("oauthGrant")
      .values({ userId, clientId, clientName, createdAt: formatInstant(now) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx.updateTable("oauthCode").set({ grantId }).where("codeHash", "=", codeHash).execute();
    log.info({ grantId, userId, clientId }, "App connected");
    return issueTokens(trx, now, grantId);
  });
  if (result == null) throw new OAuthError("invalid_grant", "The code is not valid");
  return result;
}

/** The answers of the last moments, by the hash of the refresh token. Only in memory: the database
 * has no usable tokens. */
export type RecentRefreshes = Map<string, { tokens: TokenSet; at: Temporal.Instant }>;

/**
 * Exchanges a refresh token for new tokens. It works once: a later use means that two parties have
 * it, so the app is disconnected (OAuth 2.1 §4.3.1). Asked again right away, it gives the same
 * answer. Different tokens would let both parties go on side by side, unnoticed.
 */
export async function refreshTokens(
  db: Kysely<Database>,
  now: Temporal.Instant,
  recent: RecentRefreshes,
  refresh: { refreshToken: string; clientId: string },
): Promise<TokenSet> {
  for (const [hash, { at }] of recent) {
    if (Temporal.Instant.compare(at, now.subtract(REPEATED_REFRESH)) < 0) recent.delete(hash);
  }
  const result = await db.transaction().execute(async (trx) => {
    const token = await trx
      .selectFrom("oauthToken")
      .innerJoin("oauthGrant", "oauthGrant.id", "oauthToken.grantId")
      .select(["oauthToken.tokenHash", "oauthToken.usedAt", "oauthToken.grantId"])
      .where("oauthToken.tokenHash", "=", hashToken(refresh.refreshToken))
      .where("oauthToken.kind", "=", "refresh")
      .where("oauthToken.expiresAt", ">", formatInstant(now))
      .where("oauthGrant.clientId", "=", refresh.clientId)
      // Renewing tokens is not using the app.
      .where(lastUse, ">", formatInstant(now.subtract(UNUSED)))
      .executeTakeFirst();
    if (token == null) return null;
    const { tokenHash, grantId, usedAt } = token;
    if (usedAt != null) {
      const repeated = recent.get(tokenHash);
      if (repeated != null) return repeated.tokens;
      // The server has restarted meanwhile and forgot the answer. That is no sign of a thief.
      if (usedAt >= formatInstant(now.subtract(REPEATED_REFRESH))) return null;
      await trx.deleteFrom("oauthGrant").where("id", "=", grantId).execute();
      log.warn({ grantId }, "A refresh token was used twice; the app is disconnected");
      return null;
    }
    await trx
      .updateTable("oauthToken")
      .set({ usedAt: formatInstant(now) })
      .where("tokenHash", "=", tokenHash)
      .execute();
    const tokens = await issueTokens(trx, now, grantId);
    // Before the transaction ends: the same app may be asking again already.
    recent.set(tokenHash, { tokens, at: now });
    return tokens;
  });
  if (result == null) throw new OAuthError("invalid_grant", "The refresh token is not valid");
  return result;
}

async function issueTokens(
  trx: Transaction<Database>,
  now: Temporal.Instant,
  grantId: number,
): Promise<TokenSet> {
  const accessToken = createToken();
  const refreshToken = createToken();
  // Here, so that they do not pile up: an active app gets new ones every hour.
  await trx.deleteFrom("oauthToken").where("expiresAt", "<=", formatInstant(now)).execute();
  await trx
    .insertInto("oauthToken")
    .values([
      {
        ...{ tokenHash: hashToken(accessToken), grantId, kind: "access" },
        expiresAt: formatInstant(now.add(ACCESS_TOKEN)),
      },
      {
        ...{ tokenHash: hashToken(refreshToken), grantId, kind: "refresh" },
        expiresAt: formatInstant(now.add(UNUSED)),
      },
    ])
    .execute();
  return { accessToken, refreshToken, expiresInSeconds: ACCESS_TOKEN.total("seconds") };
}

/** Whose meetings the token opens; null when it opens none. Notes that the app was used. */
export async function findTokenOwner(
  db: Kysely<Database>,
  now: Temporal.Instant,
  accessToken: string,
): Promise<number | null> {
  const grant = await db
    .selectFrom("oauthToken")
    .innerJoin("oauthGrant", "oauthGrant.id", "oauthToken.grantId")
    .innerJoin("user", "user.id", "oauthGrant.userId")
    .select(["oauthGrant.id", "oauthGrant.userId"])
    .where("oauthToken.tokenHash", "=", hashToken(accessToken))
    .where("oauthToken.kind", "=", "access")
    .where("oauthToken.expiresAt", ">", formatInstant(now))
    .where("user.deactivatedAt", "is", null)
    // An app that comes back too late must not renew its time by that.
    .where(lastUse, ">", formatInstant(now.subtract(UNUSED)))
    .executeTakeFirst();
  if (grant == null) return null;
  await db
    .updateTable("oauthGrant")
    .set({ lastUsedAt: formatInstant(now) })
    .where("id", "=", grant.id)
    .execute();
  return grant.userId;
}

/** The apps this person let in, newest first. */
export async function listGrants(db: Kysely<Database>, now: Temporal.Instant, userId: number) {
  await db
    .deleteFrom("oauthGrant")
    .where(lastUse, "<=", formatInstant(now.subtract(UNUSED)))
    .execute();
  return db
    .selectFrom("oauthGrant")
    .select(["id", "clientId", "clientName", "createdAt", "lastUsedAt"])
    .where("userId", "=", userId)
    .orderBy("id", "desc")
    .execute();
}

/** Disconnects one of this person's apps. Its tokens stop working at once. */
export async function deleteGrant(
  db: Kysely<Database>,
  userId: number,
  grantId: number,
): Promise<void> {
  const deleted = await db
    .deleteFrom("oauthGrant")
    .where("id", "=", grantId)
    .where("userId", "=", userId)
    .returning("id")
    .executeTakeFirst();
  if (deleted == null) throw new AppError("not_found", "No such connected app");
}

/** For queries: when the app last read something, or was connected. */
const lastUse = (eb: ExpressionBuilder<Database, "oauthGrant">) =>
  eb.fn.coalesce("oauthGrant.lastUsedAt", "oauthGrant.createdAt");

/** The S256 challenge a PKCE verifier belongs to (RFC 7636 §4.2). */
const toChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
