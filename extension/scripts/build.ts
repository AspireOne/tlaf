// Builds the extension, the same for every server: into dist/, ready for "Load unpacked", and as
// the archive the web app offers for download.
//
//   node scripts/build.ts [FOLDER]    builds into another folder, without the archive
import { createHash } from "node:crypto";
import { cp, glob, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

import { settings } from "@tlaf/settings";
import { zipSync } from "fflate";
import { build, type Plugin } from "rolldown";

const PROJECT = join(import.meta.dirname, "..");
const customOutput = process.argv[2];
const OUTPUT = customOutput ?? join(PROJECT, "dist");
const ARCHIVE = join(PROJECT, "../web/public/tlaf-extension.zip");
/** The web app's fonts. */
const FONTS = [
  import.meta.resolve("@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2"),
  import.meta.resolve("@fontsource-variable/figtree/files/figtree-latin-ext-wght-normal.woff2"),
  import.meta
    .resolve("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2"),
  import.meta
    .resolve("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2"),
].map((url) => fileURLToPath(url));

const MEET = "https://meet.google.com/*";
/** People choose their server later, and the browser asks them for access to that one only. */
const ANY_SERVER = ["https://*/*", "http://*/*"];

const { id, key, version, connectionPage } = settings.extension;
if (deriveId(key) !== id) throw new Error(`The extension's key belongs to ${deriveId(key)}`);

/** As browsers do it: half of the key's hash, with the letters a to p for its digits. */
function deriveId(publicKey: string): string {
  const hash = createHash("sha256").update(Buffer.from(publicKey, "base64")).digest("hex");
  return hash
    .slice(0, 32)
    .replaceAll(/./gu, (digit) => "abcdefghijklmnop"[parseInt(digit, 16)] ?? "");
}

const manifest = {
  manifest_version: 3,
  name: "Tl;Af",
  description: "Nahraje hovor v Google Meet a připraví z něj přepis a zápis.",
  version,
  key,
  // Content scripts in the page's own world, and long-lived background connections.
  minimum_chrome_version: "120",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  permissions: [
    // Wakes the background up when uploads or notes wait for the server.
    "alarms",
    // Tells that the notes are ready, when the Meet tab is long closed.
    "notifications",
    // Puts the bar into Meet tabs that were open before the extension, and tells the web app of
    // the connected server that the extension is there.
    "scripting",
    // Remembers the server, where the bar is, and which notes are awaited.
    "storage",
    // Keeps the browser from deleting recordings that wait, however long they are.
    "unlimitedStorage",
  ],
  action: { default_title: "Otevřít Tl;Af" },
  background: { service_worker: "background.js" },
  host_permissions: [MEET],
  optional_host_permissions: ANY_SERVER,
  options_ui: { page: connectionPage, open_in_tab: true },
  // The web app of any server may look whether the extension is there, and lead people to the page
  // that connects it. The price: so can every other website. The page asks before it does anything.
  web_accessible_resources: [{ resources: ["manifest.json", connectionPage], matches: ANY_SERVER }],
  content_security_policy: {
    // No website may put the page into a frame, where people would not see what they click.
    extension_pages: "script-src 'self'; object-src 'none'; frame-ancestors 'none'",
  },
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
for (const part of ["page", "content", "background", "app", "connection"]) {
  await build({
    input: join(PROJECT, "src", part, "main.ts"),
    platform: "browser",
    plugins: [cssAsText],
    // Content scripts cannot be modules.
    output: { file: join(OUTPUT, `${part}.js`), format: "iife" },
    logLevel: "warn",
  });
}
const connection = join(PROJECT, "src/connection");
await cp(join(connection, "connection.html"), join(OUTPUT, connectionPage));
await cp(join(connection, "connection.css"), join(OUTPUT, "connection.css"));
for (const font of FONTS) await cp(font, join(OUTPUT, "fonts", basename(font)));
await cp(join(PROJECT, "icons"), join(OUTPUT, "icons"), { recursive: true });
await writeFile(join(OUTPUT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
if (customOutput == null) {
  const files: Record<string, Uint8Array> = {};
  for await (const path of glob("**/*.*", { cwd: OUTPUT })) {
    files[path] = await readFile(join(OUTPUT, path));
  }
  await writeFile(ARCHIVE, zipSync(files));
}
process.stdout.write(`Extension built in ${OUTPUT}\n`);
