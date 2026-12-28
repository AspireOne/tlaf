import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { z } from "zod";

/** Treats `NAME=` (empty) the same as an unset variable, as `.env.example` leaves some empty. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z
  .object({
    // Unset, the server listens on every interface, as the container needs.
    HOST: optional(z.union([z.ipv4(), z.ipv6(), z.hostname()])),
    PORT: z.coerce.number().int().positive().default(3300),
    DATA_DIR: z
      .string()
      .min(1)
      .default(join(import.meta.dirname, "../../../data"))
      // Serving the recordings needs an absolute path.
      .transform((dir) => resolve(dir)),
    // The built web app (`web/dist`). In development Vite serves it instead.
    WEB_DIST_DIR: optional(
      z
        .string()
        .refine((dir) => existsSync(join(dir, "index.html")), "No index.html in WEB_DIST_DIR"),
    ),
    PUBLIC_URL: z.url({ protocol: /^https?$/u }).default("http://localhost:5300"),
    STT_URL: z.url({ protocol: /^https?$/u }).default("http://127.0.0.1:8100"),
    DEEPSEEK_API_KEY: z.string().min(1, "Summaries need a DeepSeek API key"),
    GOOGLE_OAUTH_CLIENT_ID: z.string().min(1, "Signing in needs a Google OAuth client"),
    GOOGLE_OAUTH_CLIENT_SECRET: z.string().min(1, "Signing in needs a Google OAuth client"),
    GOOGLE_OAUTH_ALLOWED_DOMAIN: optional(z.hostname().toLowerCase()),
    REVIEWER_TOKEN: optional(z.string().min(32, "REVIEWER_TOKEN opens an account; make it long")),
    OPERATOR_NAME: optional(z.string().trim().min(1)),
    OPERATOR_EMAIL: optional(z.email()),
  })
  .refine(
    (env) => (env.OPERATOR_NAME == null) === (env.OPERATOR_EMAIL == null),
    "Set both OPERATOR_NAME and OPERATOR_EMAIL, or neither",
  );

/** Who answers for the personal data on this server. The privacy policy names them. */
export type Operator = { name: string; email: string };

/** What differs per machine, and secrets. Everything tunable lives in `settings/settings.ts`. */
export type Config = {
  /** The address to listen on; null for every interface. */
  host: string | null;
  port: number;
  /** Holds the database and the recorded audio. */
  dataDir: string;
  /** Null when the server does not serve the web app itself. */
  webDistDir: string | null;
  /** The origin people open the app at. Links and the session cookie depend on it. */
  publicUrl: string;
  sttUrl: string;
  deepseekApiKey: string;
  googleClientId: string;
  googleClientSecret: string;
  /** Everybody from this Google Workspace domain may sign in. Null lets in only people added in
   * the app. */
  allowedDomain: string | null;
  /** Whoever has it signs in as the reviewer, without Google. Null turns that off. */
  reviewerToken: string | null;
  /** Null until somebody fills it in. The privacy policy is incomplete without it. */
  operator: Operator | null;
};

/** Reads the configuration from the environment and fails fast on invalid values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  const { OPERATOR_NAME: name, OPERATOR_EMAIL: email } = parsed;
  return {
    host: parsed.HOST ?? null,
    port: parsed.PORT,
    dataDir: parsed.DATA_DIR,
    webDistDir: parsed.WEB_DIST_DIR ?? null,
    publicUrl: new URL(parsed.PUBLIC_URL).origin,
    sttUrl: parsed.STT_URL,
    deepseekApiKey: parsed.DEEPSEEK_API_KEY,
    googleClientId: parsed.GOOGLE_OAUTH_CLIENT_ID,
    googleClientSecret: parsed.GOOGLE_OAUTH_CLIENT_SECRET,
    allowedDomain: parsed.GOOGLE_OAUTH_ALLOWED_DOMAIN ?? null,
    reviewerToken: parsed.REVIEWER_TOKEN ?? null,
    operator: name != null && email != null ? { name, email } : null,
  };
}
