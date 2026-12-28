// Builds the site on GitHub Pages: the extension's privacy policy, and with a signed extension also
// what Firefox installs and where it looks for updates.
//
//   node scripts/build-site.ts FOLDER [SIGNED_FILE VERSION]
import { createHash } from "node:crypto";
import { cp, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { settings } from "@tlaf/settings";

import { FIREFOX_UPDATES_URL, log } from "./release.ts";

const { firefoxId, site } = settings.extension;
/** What the web app links to. */
const LATEST = "tlaf.xpi";

const [folder, signedFile, version] = process.argv.slice(2);
if (folder == null) {
  throw new Error("Usage: node scripts/build-site.ts FOLDER [SIGNED_FILE VERSION]");
}
await cp(join(import.meta.dirname, "../site"), folder, { recursive: true });
if (signedFile != null && version != null) await addExtension(folder, signedFile, version);
log(`Site built in ${folder}`);

async function addExtension(target: string, path: string, release: string): Promise<void> {
  // Under a name of its own, or a cache could hand out an older file that the hash does not fit.
  const name = `tlaf-${release}.xpi`;
  await cp(path, join(target, LATEST));
  await cp(path, join(target, name));
  const hash = createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
  const update = {
    version: release,
    update_link: `${site}/${name}`,
    update_hash: `sha256:${hash}`,
  };
  const updates = { addons: { [firefoxId]: { updates: [update] } } };
  await writeFile(
    join(target, basename(new URL(FIREFOX_UPDATES_URL).pathname)),
    `${JSON.stringify(updates, null, 2)}\n`,
  );
}
