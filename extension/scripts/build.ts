// Builds the extension, the same for every server: for Chromium browsers into dist/, ready for
// "Load unpacked", for Firefox into dist-firefox/, and both as archives for the stores into
// dist-stores/. Only the manifests differ.
//
//   node scripts/build.ts [FOLDER]    builds into FOLDER and FOLDER-firefox, without the archives
import { createHash } from "node:crypto";
import { cp, glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { settings } from "@tlaf/settings";
import { zipSync } from "fflate";
import { build, type Plugin } from "rolldown";

import { CHROME_ARCHIVE, FIREFOX_ARCHIVE, FIREFOX_UPDATES_URL, MANUAL_ARCHIVE } from "./release.ts";

const PROJECT = join(import.meta.dirname, "..");
const customOutput = process.argv[2];
const OUTPUT = customOutput ?? join(PROJECT, "dist");
const FIREFOX_OUTPUT = `${OUTPUT}-firefox`;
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

const { id, firefoxId, key, version, connectionPage } = settings.extension;
if (deriveId(key) !== id) throw new Error(`The extension's key belongs to ${deriveId(key)}`);

/** As browsers do it: half of the key's hash, with the letters a to p for its digits. */
function deriveId(publicKey: string): string {
  const hash = createHash("sha256").update(Buffer.from(publicKey, "base64")).digest("hex");
  return hash
    .slice(0, 32)
    .replaceAll(/./gu, (digit) => "abcdefghijklmnop"[parseInt(digit, 16)] ?? "");
}

/** What all browsers understand the same way. */
const common = {
  manifest_version: 3,
  name: "Tl;Af",
  description: "Nahraje hovor v Google Meet a připraví z něj přepis a zápis.",
  version,
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  permissions: [
    // Lets a click on the toolbar button see whether the tab shows the web app, to connect to it.
    "activeTab",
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
  host_permissions: [MEET],
  optional_host_permissions: ANY_SERVER,
  options_ui: { page: connectionPage, open_in_tab: true },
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
const action = { default_title: "Otevřít Tl;Af" };

const chromiumManifest = {
  ...common,
  key,
  // Content scripts in the page's own world, and long-lived background connections.
  minimum_chrome_version: "120",
  action,
  background: { service_worker: "background.js" },
  // The web app of any server may look whether the extension is there, and lead people to the page
  // that connects it. The price: so can every other website. The page asks before it does anything.
  web_accessible_resources: [{ resources: ["manifest.json", connectionPage], matches: ANY_SERVER }],
};

const firefoxManifest = {
  ...common,
  // Otherwise Firefox hides the button in a menu, and it is the only way from the web app to the
  // page that connects it: Firefox gives the extension another address in every browser.
  action: { ...action, default_area: "navbar" },
  // Firefox has no service workers for extensions.
  background: { scripts: ["background.js"] },
  browser_specific_settings: {
    gecko: {
      id: firefoxId,
      update_url: FIREFOX_UPDATES_URL,
      // The oldest that understands the declaration below.
      strict_min_version: "140.0",
      // The calls, and the names of the people in them. They go to the chosen server only.
      data_collection_permissions: {
        required: ["personalCommunications", "personallyIdentifyingInfo"],
      },
    },
  },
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

for (const folder of [OUTPUT, FIREFOX_OUTPUT]) await rm(folder, { recursive: true, force: true });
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
await cp(OUTPUT, FIREFOX_OUTPUT, { recursive: true });
await writeManifest(OUTPUT, chromiumManifest);
await writeManifest(FIREFOX_OUTPUT, firefoxManifest);
if (customOutput == null) {
  // The Chrome Web Store knows the key already, and refuses it in a manifest.
  const { key: _, ...storeManifest } = chromiumManifest;
  await pack(OUTPUT, CHROME_ARCHIVE, storeManifest);
  await pack(OUTPUT, MANUAL_ARCHIVE, chromiumManifest);
  await pack(FIREFOX_OUTPUT, FIREFOX_ARCHIVE, firefoxManifest);
}
process.stdout.write(`Extension built in ${OUTPUT} and ${FIREFOX_OUTPUT}\n`);

async function writeManifest(folder: string, manifest: object): Promise<void> {
  await writeFile(join(folder, "manifest.json"), toJson(manifest));
}

function toJson(manifest: object): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

async function pack(folder: string, archive: string, manifest: object): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  for await (const path of glob("**/*.*", { cwd: folder })) {
    files[path] = await readFile(join(folder, path));
  }
  files["manifest.json"] = Buffer.from(toJson(manifest));
  await mkdir(dirname(archive), { recursive: true });
  await writeFile(archive, zipSync(files));
}
