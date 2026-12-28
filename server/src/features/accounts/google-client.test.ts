import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { createGoogleClient } from "./google-client.ts";

const ISSUER = "https://accounts.google.com";
const TOKENS_URL = "https://oauth2.googleapis.com/token";
const CLIENT_ID = "client-id";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Google answers with a token for Anna, and keeps what it was asked. */
function mockGoogle(claims: () => object) {
  const asked: URLSearchParams[] = [];
  server.use(
    http.get(`${ISSUER}/.well-known/openid-configuration`, () =>
      HttpResponse.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/o/oauth2/v2/auth`,
        token_endpoint: TOKENS_URL,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
      }),
    ),
    http.post(TOKENS_URL, async ({ request }) => {
      asked.push(new URLSearchParams(await request.text()));
      const now = Math.floor(Date.now() / 1000);
      const payload = {
        ...{ iss: ISSUER, aud: CLIENT_ID, sub: "42", iat: now, exp: now + 3600 },
        ...{ email: "Anna@Firma.cz", email_verified: true, name: "Anna Nová", hd: "firma.cz" },
        picture: "https://lh3.googleusercontent.com/anna",
        ...claims(),
      };
      // Read straight from Google over TLS, so the signature is not checked.
      const token = `${encode({ alg: "RS256" })}.${encode(payload)}.${encode({})}`;
      return HttpResponse.json({ access_token: "x", token_type: "Bearer", id_token: token });
    }),
  );
  return asked;
}

const createClient = () =>
  createGoogleClient({
    publicUrl: "https://tlaf.test",
    googleClientId: CLIENT_ID,
    googleClientSecret: "secret",
  });

test("goes to Google and reads who came back", async () => {
  let nonce = "";
  const asked = mockGoogle(() => ({ nonce }));
  const google = createClient();

  const { url, attempt } = await google.begin();
  nonce = attempt.nonce;
  const person = await google.finish(
    new URLSearchParams({ code: "code", state: attempt.state, iss: ISSUER }),
    attempt,
  );

  const redirectUri = "https://tlaf.test/api/session/google/callback";
  expect(url.searchParams.get("redirect_uri")).toBe(redirectUri);
  expect(asked[0]?.get("redirect_uri")).toBe(redirectUri);
  expect(asked[0]?.get("code_verifier")).toBe(attempt.codeVerifier);
  expect(person).toEqual({
    ...{ googleId: "42", email: "anna@firma.cz", isEmailVerified: true },
    ...{ name: "Anna Nová", domain: "firma.cz" },
    pictureUrl: "https://lh3.googleusercontent.com/anna",
  });
});

test("refuses an answer to somebody else's question", async () => {
  mockGoogle(() => ({ nonce: "another" }));
  const google = createClient();
  const { attempt } = await google.begin();

  const answer = (state: string) =>
    google.finish(new URLSearchParams({ code: "code", state }), attempt);

  const refusal = (about: string) => ({ cause: { message: expect.stringContaining(about) } });
  await expect(answer("another")).rejects.toMatchObject(refusal("state"));
  await expect(answer(attempt.state)).rejects.toMatchObject(refusal("nonce"));
});
