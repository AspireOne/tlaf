import type { KnipConfig } from "knip";

// Patterns ending in `!` also belong to the production graph. `knip --production` then reports
// production code that only tests, or nothing, use.
const config: KnipConfig = {
  workspaces: {
    ".": {
      // Lefthook runs these outside the package.json script graph.
      entry: ["scripts/*.mjs"],
      // Provides the `tsc` binary that scripts/check.mjs runs.
      ignoreDependencies: ["@typescript/native"],
    },
    server: {
      entry: [
        "scripts/*.ts!",
        "src/shared/db/migrations/*.ts!",
        // Compared by tsc, imported by nothing.
        "src/shared/db/schema-check.ts!",
      ],
      project: ["src/**/*.ts!", "!src/test/**!", "scripts/**/*.ts!"],
      // Installed with the system, or by the Dockerfile.
      ignoreBinaries: ["ffmpeg"],
    },
    web: {
      entry: ["app/routes/**/*.tsx!"],
      project: [
        "app/**/*.{ts,tsx,css}!",
        "!app/test/**!",
        "__tests__/**/*.ts",
        "generated/**/*.ts!",
      ],
    },
    extension: {
      entry: ["src/{page,content,background,app,connection}/main.ts!", "scripts/*.ts!"],
      project: ["src/**/*.ts!", "scripts/*.ts!", "generated/*.ts!"],
    },
    // Python; uv runs it.
    stt: { ignoreBinaries: ["uv"] },
  },
  ignoreIssues: {
    // The database schema exports a type per table, as Kysely documents it.
    "server/src/shared/db/schema.ts": ["types"],
    // Generated files: their exported types are the API contract and the route map.
    "web/generated/api/schema.ts": ["types"],
    "web/generated/route-tree.gen.ts": ["types"],
    "extension/generated/api-schema.ts": ["types"],
    // shadcn/ui components expose their variants and prop types as public API.
    "web/app/shared/ui/*.tsx": ["exports", "types"],
  },
};

export default config;
