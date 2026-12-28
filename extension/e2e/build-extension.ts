import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    /** For Chromium browsers. The one for Firefox is next to it. */
    extensionDir: string;
    firefoxExtensionDir: string;
  }
}

/** Builds the extension once for all browser tests. */
export default async function buildExtension(project: TestProject) {
  const folder = await mkdtemp(join(tmpdir(), "tlaf-extension-"));
  const cwd = join(import.meta.dirname, "..");
  await promisify(execFile)("node", ["scripts/build.ts", folder], { cwd });
  const firefoxFolder = `${folder}-firefox`;
  project.provide("extensionDir", folder);
  project.provide("firefoxExtensionDir", firefoxFolder);
  return async () => {
    for (const built of [folder, firefoxFolder]) await rm(built, { recursive: true, force: true });
  };
}
