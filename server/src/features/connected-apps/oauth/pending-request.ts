import { settings } from "@tlaf/settings";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";

import { createToken } from "#/shared/auth/tokens.ts";
import { AppError } from "#/shared/http/errors.ts";

import type { Sessions } from "#/shared/auth/sessions.ts";
import type { Context } from "hono";

const COOKIE_PREFIX = "tlaf_connect_";
/** The browser sends these with every request, next to those of signing in, and Node refuses
 * requests with more than 16 kB of headers. */
const MAX_PENDING = 2;

const PendingRequestSchema = z.object({
  clientId: z.string(),
  redirectUri: z.string(),
  state: z.string().optional(),
  codeChallenge: z.string(),
});
type PendingRequest = z.infer<typeof PendingRequestSchema>;

/**
 * What an app asked for, while the person signs in and decides. Their browser keeps it, one cookie
 * for each request: strangers can start as many as they like without filling the database, and
 * nobody can be led to answer a request that began in another browser.
 */
export function createPendingRequests({ cookieOptions }: Pick<Sessions, "cookieOptions">) {
  return {
    /** Returns the request's id. */
    keep(c: Context, request: PendingRequest): string {
      // Browsers send the oldest cookies first.
      const names = Object.keys(getCookie(c)).filter((name) => name.includes(COOKIE_PREFIX));
      for (const name of names.slice(0, 1 - MAX_PENDING)) {
        // The name is complete already.
        deleteCookie(c, name, { ...cookieOptions, prefix: undefined });
      }
      const id = createToken();
      const value = Buffer.from(JSON.stringify(request)).toString("base64url");
      setCookie(c, `${COOKIE_PREFIX}${id}`, value, {
        ...cookieOptions,
        maxAge: settings.connectedApps.requestMinutes * 60,
      });
      return id;
    },

    read(c: Context, id: string): PendingRequest {
      const value = getCookie(c, `${COOKIE_PREFIX}${id}`, cookieOptions.prefix);
      if (value == null) throw new AppError("not_found", "The request expired or was answered");
      return PendingRequestSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString()));
    },

    forget: (c: Context, id: string) =>
      void deleteCookie(c, `${COOKIE_PREFIX}${id}`, cookieOptions),
  };
}
