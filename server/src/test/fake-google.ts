import type { GoogleClient, GoogleIdentity } from "#/features/accounts/google-client.ts";

/** Google without Google: whoever a test makes a code for comes back from it. */
export function createFakeGoogle(): GoogleClient & {
  codeFor: (person: Partial<GoogleIdentity> & { email: string }) => string;
} {
  const people = new Map<string, GoogleIdentity>();
  let attempts = 0;
  return {
    begin: () => {
      const state = `state-${attempts++}`;
      return Promise.resolve({
        url: new URL(`https://google.test/?state=${state}`),
        attempt: { state, nonce: "nonce", codeVerifier: "verifier" },
      });
    },
    finish: (query) => {
      const person = people.get(query.get("code") ?? "");
      return person == null
        ? Promise.reject(new Error("Google does not know this code"))
        : Promise.resolve(person);
    },
    codeFor: (person) => {
      const code = `code-${people.size}`;
      people.set(code, {
        ...{ googleId: person.email, isEmailVerified: true, name: person.email, domain: null },
        ...{ pictureUrl: null },
        ...person,
      });
      return code;
    },
  };
}
