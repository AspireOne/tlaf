import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "extension",
    globalSetup: ["e2e/build-extension.ts"],
    include: ["src/**/*.test.ts", "e2e/**/*.test.ts"],
    // The browser tests record several real seconds.
    testTimeout: 60_000,
  },
  // The build inlines style sheets; no test looks at them.
  plugins: [
    {
      name: "css-as-text",
      enforce: "pre",
      load: (id) => (id.endsWith(".css?text") ? 'export default ""' : null),
    },
  ],
});
