import { existsSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

/** Treats `NAME=` (empty) the same as an unset variable, as `.env.example` leaves some empty. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const envSchema = z.object({
  // Unset, the server listens on every interface, as the container needs.
  HOST: optional(z.union([z.ipv4(), z.ipv6(), z.hostname()])),
  PORT: z.coerce.number().int().positive().default(3300),
  DATA_DIR: z
    .string()
    .min(1)
    .default(join(import.meta.dirname, "../../../data")),
  // The built web app (`web/dist`). In development Vite serves it instead.
  WEB_DIST_DIR: optional(
    z
      .string()
      .refine((dir) => existsSync(join(dir, "index.html")), "No index.html in WEB_DIST_DIR"),
  ),
  PUBLIC_URL: z.url({ protocol: /^https?$/u }).default("http://localhost:5300"),
  STT_URL: z.url({ protocol: /^https?$/u }).default("http://127.0.0.1:8100"),
  DEEPSEEK_API_KEY: z.string().min(1, "Summaries need a DeepSeek API key"),
});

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
};

/** Reads the configuration from the environment and fails fast on invalid values. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.parse(env);
  return {
    host: parsed.HOST ?? null,
    port: parsed.PORT,
    dataDir: parsed.DATA_DIR,
    webDistDir: parsed.WEB_DIST_DIR ?? null,
    publicUrl: new URL(parsed.PUBLIC_URL).origin,
    sttUrl: parsed.STT_URL,
    deepseekApiKey: parsed.DEEPSEEK_API_KEY,
  };
}
