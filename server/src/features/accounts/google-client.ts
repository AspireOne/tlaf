import * as openid from "openid-client";
import { z } from "zod";

import type { Config } from "#/shared/config.ts";

const ISSUER = new URL("https://accounts.google.com");
/** Google sends people back here. It must be registered with the OAuth client, letter by letter. */
export const GOOGLE_CALLBACK_PATH = "/session/google/callback";

/** Who somebody is, according to Google. */
export type GoogleIdentity = {
  /** Never changes, unlike the email. */
  googleId: string;
  /** Lowercase. */
  email: string;
  isEmailVerified: boolean;
  name: string;
  /** Where their browser and those of colleagues load their picture from. */
  pictureUrl: string | null;
  /** The Google Workspace that manages the account. Null for a personal account, even one with a
   * company's email address. */
  domain: string | null;
};

/** What the browser keeps while somebody is at Google. It ties the answer to the question. */
export const SignInAttemptSchema = z.object({
  state: z.string(),
  nonce: z.string(),
  codeVerifier: z.string(),
});
type SignInAttempt = z.infer<typeof SignInAttemptSchema>;

export type GoogleClient = {
  /** The address at Google where somebody picks their account. */
  begin: () => Promise<{ url: URL; attempt: SignInAttempt }>;
  /** Reads who came back. `query` is what Google added to the callback's address. */
  finish: (query: URLSearchParams, attempt: SignInAttempt) => Promise<GoogleIdentity>;
};

const ClaimsSchema = z.object({
  sub: z.string(),
  email: z.string().toLowerCase(),
  email_verified: z.boolean(),
  name: z.string().optional(),
  picture: z.string().optional(),
  hd: z.string().toLowerCase().optional(),
});

export function createGoogleClient({
  publicUrl,
  googleClientId,
  googleClientSecret,
}: Pick<Config, "publicUrl" | "googleClientId" | "googleClientSecret">): GoogleClient {
  const callbackUrl = `${publicUrl}/api${GOOGLE_CALLBACK_PATH}`;
  let known: openid.Configuration | null = null;

  /** Asked for at the first sign-in, so that the server starts without Google. */
  async function configuration(): Promise<openid.Configuration> {
    known ??= await openid.discovery(ISSUER, googleClientId, googleClientSecret);
    return known;
  }

  return {
    async begin() {
      const attempt = {
        state: openid.randomState(),
        nonce: openid.randomNonce(),
        codeVerifier: openid.randomPKCECodeVerifier(),
      };
      const url = openid.buildAuthorizationUrl(await configuration(), {
        redirect_uri: callbackUrl,
        scope: "openid email profile",
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge: await openid.calculatePKCECodeChallenge(attempt.codeVerifier),
        code_challenge_method: "S256",
        // Otherwise Google picks the last account by itself, even one that was just refused.
        prompt: "select_account",
      });
      return { url, attempt };
    },
    async finish(query, { state, nonce, codeVerifier }) {
      // Not the request's own address: behind a proxy that is a different one.
      const url = new URL(`${callbackUrl}?${query.toString()}`);
      const tokens = await openid.authorizationCodeGrant(await configuration(), url, {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: true,
      });
      const claims = ClaimsSchema.parse(tokens.claims());
      return {
        googleId: claims.sub,
        email: claims.email,
        isEmailVerified: claims.email_verified,
        name: claims.name ?? claims.email,
        pictureUrl: claims.picture ?? null,
        domain: claims.hd ?? null,
      };
    },
  };
}
