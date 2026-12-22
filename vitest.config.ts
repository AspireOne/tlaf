import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["server/vitest.config.ts", "web/vitest.config.ts", "extension/vitest.config.ts"],
    // Cap concurrency across projects to keep aggregate memory predictable.
    maxWorkers: 4,
  },
});
