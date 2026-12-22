import react from "@vitejs/plugin-react";
import { defineProject } from "vitest/config";

import { viteAliases } from "./vite-aliases.ts";

export default defineProject({
  plugins: [react()],
  resolve: {
    alias: viteAliases,
  },
  test: {
    name: "web",
    environment: "jsdom",
    include: ["app/**/*.test.{ts,tsx}"],
    setupFiles: ["./__tests__/setup-jsdom.ts"],
    // Long forms take seconds to type through on a busy machine.
    testTimeout: 20_000,
  },
});
