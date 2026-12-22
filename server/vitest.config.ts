import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "server",
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test/cheap-passwords.ts"],
    // Tests that start query processes take seconds on a busy machine.
    testTimeout: 20_000,
    // Tests provoke errors on purpose; raise LOG_LEVEL here when debugging one.
    env: { LOG_LEVEL: "silent" },
  },
});
