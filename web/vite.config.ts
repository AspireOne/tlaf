import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { viteAliases } from "./vite-aliases.ts";

// `localhost` may resolve to ::1 first; the server listens on 127.0.0.1 in development.
const API_SERVER_URL = "http://127.0.0.1:3300";

export default defineConfig({
  plugins: [
    // Must run before the React plugin. Route generation settings live in tsr.config.json,
    // which `pnpm routes:generate` shares.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: viteAliases,
  },
  build: {
    target: "baseline-widely-available",
  },
  server: {
    port: 5300,
    strictPort: true,
    proxy: {
      "/api": API_SERVER_URL,
      // What connected apps talk to.
      "/mcp": API_SERVER_URL,
      "/oauth": API_SERVER_URL,
      "/.well-known": API_SERVER_URL,
    },
  },
});
