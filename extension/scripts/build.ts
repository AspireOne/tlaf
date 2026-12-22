// Builds the extension into dist/, ready for "Load unpacked". It belongs to one server: the one
// at PUBLIC_URL. Another output folder can be given as an argument.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { build, type Plugin } from "rolldown";

const PROJECT = join(import.meta.dirname, "..");
const OUTPUT = process.argv[2] ?? join(PROJECT, "dist");
const appUrl = new URL(process.env["PUBLIC_URL"] || "http://localhost:5300").origin;

const MEET = "https://meet.google.com/*";

const manifest = {
  manifest_version: 3,
  name: "Tl;Af",
  description: "Nahraje hovor v Google Meet a připraví z něj přepis a zápis.",
  version: "1.0.0",
  // Content scripts in the page's own world, and long-lived background connections.
  minimum_chrome_version: "120",
  icons: { 16: "icons/16.png", 48: "icons/48.png", 128: "icons/128.png" },
  action: { default_title: "Otevřít Tl;Af" },
  background: { service_worker: "background.js" },
  host_permissions: [`${appUrl.replace(/:\d+$/u, "")}/*`],
  content_scripts: [
    // Must run before Meet's scripts, to see the audio they set up.
    { matches: [MEET], js: ["page.js"], run_at: "document_start", world: "MAIN" },
    { matches: [MEET], js: ["content.js"], run_at: "document_idle" },
  ],
};

const cssAsText: Plugin = {
  name: "css-as-text",
  resolveId: (source, importer) =>
    source.endsWith("?text") && importer != null ? join(importer, "..", source) : null,
  load: async (id) =>
    id.endsWith("?text")
      ? {
          code: `export default ${JSON.stringify(await readFile(id.replace("?text", ""), "utf8"))}`,
          moduleType: "js" as const,
        }
      : null,
};

await rm(OUTPUT, { recursive: true, force: true });
for (const part of ["page", "content", "background"]) {
  await build({
    input: join(PROJECT, "src", part, "main.ts"),
    platform: "browser",
    plugins: [cssAsText],
    transform: { define: { APP_URL: JSON.stringify(appUrl) } },
    // Content scripts cannot be modules.
    output: { file: join(OUTPUT, `${part}.js`), format: "iife" },
    logLevel: "warn",
  });
}
await cp(join(PROJECT, "icons"), join(OUTPUT, "icons"), { recursive: true });
await writeFile(join(OUTPUT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`Extension for ${appUrl} built in ${OUTPUT}\n`);
