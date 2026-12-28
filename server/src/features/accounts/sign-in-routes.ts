import { settings } from "@tlaf/settings";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";

import { hashToken } from "#/shared/auth/tokens.ts";
import { createRouter } from "#/shared/http/router.ts";
import { logger } from "#/shared/logger.ts";

import { admit, admitReviewer, type Refusal } from "./accounts-store.ts";
import { GOOGLE_CALLBACK_PATH, SignInAttemptSchema, type GoogleClient } from "./google-client.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Database } from "#/shared/db/schema.ts";
import type { Clock } from "#/shared/time.ts";
import type { Context } from "hono";
import type { Kysely } from "kysely";

const log = logger.child({ module: "sign-in" });

/** One for each attempt, because people open several links at once. */
const COOKIE_PREFIX = "tlaf_sign_in_";
const cookieName = (state: string) => `${COOKIE_PREFIX}${state}`;
/** The browser sends these cookies with every request, and Node refuses requests with more than
 * 16 kB of headers. So there are only a few, and whoever wanted a longer address starts at the
 * first page. */
const MAX_PENDING = 5;
const MAX_NEXT_LENGTH = 300;

const PendingSchema = SignInAttemptSchema.extend({ next: z.string().optional() });

/** How it ended, for the web app's sign-in page. Nothing when somebody changed their mind. */
type SignInResult = "signed_in" | "failed" | Refusal;

export type SignInDependencies = {
  db: Kysely<Database>;
  sessions: Sessions;
  google: GoogleClient;
  allowedDomain: string | null;
  reviewerToken: string | null;
  publicUrl: string;
  now: Clock;
};

/**
 * Signing in with Google, or as the reviewer with a link. The browser itself goes through these addresses, so they answer with
 * redirects and are not in the contract. Every way ends at the web app's sign-in page, which
 * leads on to `next`; it checks that this is a page of the app.
 */
export function createSignInRoutes(deps: SignInDependencies) {
  const { db, sessions, google, allowedDomain, reviewerToken, publicUrl, now } = deps;

  const { cookieOptions } = sessions;

  function toSignInPage(c: Context, next: string | undefined, result?: SignInResult) {
    const query = new URLSearchParams({
      ...(next != null && { next }),
      ...(result != null && { result }),
    });
    return c.redirect(`${publicUrl}/sign-in?${query.toString()}`);
  }

  /** Makes room for one more. Browsers send the oldest cookies first. */
  function forgetOldAttempts(c: Context) {
    const names = Object.keys(getCookie(c)).filter((name) => name.includes(COOKIE_PREFIX));
    for (const name of names.slice(0, 1 - MAX_PENDING)) {
      // The name is complete already.
      deleteCookie(c, name, { ...cookieOptions, prefix: undefined });
    }
  }

  const router = createRouter();
  router.get("/session/google", async (c) => {
    const wanted = c.req.query("next");
    const next = wanted != null && wanted.length <= MAX_NEXT_LENGTH ? wanted : undefined;
    try {
      const { url, attempt } = await google.begin();
      forgetOldAttempts(c);
      setCookie(c, cookieName(attempt.state), JSON.stringify({ ...attempt, next }), {
        ...cookieOptions,
        maxAge: settings.accounts.signInMinutes * 60,
      });
      return c.redirect(url.href);
    } catch (error) {
      log.error({ err: error }, "Google cannot be reached");
      return toSignInPage(c, next, "failed");
    }
  });

  router.get(GOOGLE_CALLBACK_PATH, async (c) => {
    const cookie = cookieName(c.req.query("state") ?? "");
    const pending = readPending(getCookie(c, cookie, cookieOptions.prefix));
    if (pending != null) deleteCookie(c, cookie, cookieOptions);
    if (pending == null) {
      log.warn("Somebody came back from Google without having left, or too late");
      return toSignInPage(c, undefined, "failed");
    }
    const { next, ...attempt } = pending;
    if (c.req.query("error") === "access_denied") return toSignInPage(c, next);
    try {
      const person = await google.finish(new URL(c.req.url).searchParams, attempt);
      const admission = await admit(db, now(), person, allowedDomain);
      if ("refusal" in admission) {
        const { refusal } = admission;
        log.warn({ email: person.email, refusal }, "Somebody without access tried to sign in");
        return toSignInPage(c, next, refusal);
      }
      await sessions.start(c, admission.userId);
      log.info({ userId: admission.userId }, "Signed in");
      return toSignInPage(c, next, "signed_in");
    } catch (error) {
      log.error({ err: error }, "Signing in with Google failed");
      return toSignInPage(c, next, "failed");
    }
  });

  router.get("/session/reviewer", async (c) => {
    // Hashes, so that the time the comparison takes says nothing about the token.
    const isReviewer =
      reviewerToken != null && hashToken(c.req.query("token") ?? "") === hashToken(reviewerToken);
    if (!isReviewer) {
      log.warn("Somebody tried the reviewer's link without its token");
      return toSignInPage(c, undefined, "no_access");
    }
    const admission = await admitReviewer(db, now());
    if ("refusal" in admission) {
      log.warn({ refusal: admission.refusal }, "The reviewer may not sign in");
      return toSignInPage(c, undefined, admission.refusal);
    }
    await sessions.start(c, admission.userId);
    log.info({ userId: admission.userId }, "Signed in as the reviewer");
    return toSignInPage(c, undefined, "signed_in");
  });
  return router;
}

function readPending(cookie: string | undefined): z.infer<typeof PendingSchema> | null {
  if (cookie == null) return null;
  try {
    return PendingSchema.parse(JSON.parse(cookie));
  } catch {
    return null;
  }
}
