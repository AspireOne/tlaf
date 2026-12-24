import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    extensionDir: string;
  }
}

/** Builds the extension once for all browser tests. */
export default async function buildExtension(project: TestProject) {
  const folder = await mkdtemp(join(tmpdir(), "tlaf-extension-"));
  const cwd = join(import.meta.dirname, "..");
  await promisify(execFile)("node", ["scripts/build.ts", folder], { cwd });
  project.provide("extensionDir", folder);
  return () => rm(folder, { recursive: true, force: true });
}
