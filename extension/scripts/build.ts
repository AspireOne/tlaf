// Builds the extension for one server, the one at PUBLIC_URL: into dist/, ready for "Load
// unpacked", and as the archive the web app offers for download.
//
//   node scripts/build.ts [FOLDER]    builds into another folder, without the archive
import { cp, glob, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { zipSync } from "fflate";
import { build, type Plugin } from "rolldown";

const PROJECT = join(import.meta.dirname, "..");
const customOutput = process.argv[2];
const OUTPUT = customOutput ?? join(PROJECT, "dist");
const ARCHIVE = join(PROJECT, "../web/public/tlaf-extension.zip");
const appUrl = new URL(process.env["PUBLIC_URL"] || "http://localhost:5300").origin;

const MEET = "https://meet.google.com/*";
/** Match patterns cannot name a port. */
const APP = `${appUrl.replace(/:\d+$/u, "")}/*`;

/** Tells the web app that it need not offer the extension, or that there is a newer one. */
const APP_SCRIPT = `if (location.origin === ${JSON.stringify(appUrl)}) {
  document.documentElement.dataset.tlafExtension = ${JSON.stringify(settings.extension.version)};
}
`;

const manifest = {
  manifest_version: 3,
  name: "Tl;Af",
  description: "Nahraje hovor v Google Meet a připraví z něj přepis a zápis.",
  version: settings.extension.version,
  // Content scripts in the page's own world, and long-lived background connections.
  minimum_chrome_version: "120",
  icons: { 16: "icons/16.png", 48: "icons/48.png", 128: "icons/128.png" },
  permissions: [
    // Wakes the background up when uploads or notes wait for the server.
    "alarms",
    // Tells that the notes are ready, when the Meet tab is long closed.
    "notifications",
    // Puts the bar into Meet tabs that were open before the extension.
    "scripting",
    // Remembers where the bar is, and which notes are awaited.
    "storage",
    // Keeps the browser from deleting recordings that wait, however long they are.
    "unlimitedStorage",
  ],
  action: { default_title: "Otevřít Tl;Af" },
  background: { service_worker: "background.js" },
  host_permissions: [APP, MEET],
  content_scripts: [
    // Must run before Meet's scripts, to see the audio they set up.
    { matches: [MEET], js: ["page.js"], run_at: "document_start", world: "MAIN" },
    { matches: [MEET], js: ["content.js"], run_at: "document_idle" },
    { matches: [APP], js: ["app.js"], run_at: "document_start" },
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
await writeFile(join(OUTPUT, "app.js"), APP_SCRIPT);
await cp(join(PROJECT, "icons"), join(OUTPUT, "icons"), { recursive: true });
await writeFile(join(OUTPUT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
if (customOutput == null) {
  const files: Record<string, Uint8Array> = {};
  for await (const path of glob("**/*.*", { cwd: OUTPUT })) {
    files[path] = await readFile(join(OUTPUT, path));
  }
  await writeFile(ARCHIVE, zipSync(files));
}
process.stdout.write(`Extension for ${appUrl} built in ${OUTPUT}\n`);
