import { resolve } from "node:path";

import { expect, test } from "vitest";

import { loadConfig } from "./config.ts";

test("a relative data directory becomes absolute, or recordings could not be played", () => {
  const { dataDir } = loadConfig({
    DATA_DIR: "./data",
    DEEPSEEK_API_KEY: "key",
    GOOGLE_OAUTH_CLIENT_ID: "id",
    GOOGLE_OAUTH_CLIENT_SECRET: "secret",
  });

  expect(dataDir).toBe(resolve("data"));
});
