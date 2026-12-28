/** What building, publishing and hosting the extension have to agree on. */
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { settings } from "@tlaf/settings";

const ARCHIVES = join(import.meta.dirname, "../dist-stores");
export const CHROME_ARCHIVE = join(ARCHIVES, "tlaf-chrome-store.zip");
/** With the key, so that it can stand in for the store's: it has the same id. */
export const MANUAL_ARCHIVE = join(ARCHIVES, "tlaf-chrome-manual.zip");
export const FIREFOX_ARCHIVE = join(ARCHIVES, "tlaf-firefox-unsigned.zip");

/** Where Firefox looks for updates. Built into every copy of the extension: never change it. */
export const FIREFOX_UPDATES_URL = `${settings.extension.site}/updates.json`;

const POLL_MS = 5000;

/** Asks again and again until there is an answer other than null. */
export async function poll<Answer>(
  what: string,
  minutes: number,
  ask: () => Promise<Answer | null>,
): Promise<Answer> {
  const deadline = Date.now() + minutes * 60_000;
  for (;;) {
    const answer = await ask();
    if (answer != null) return answer;
    if (Date.now() > deadline) throw new Error(`${what} took longer than ${minutes} minutes`);
    await sleep(POLL_MS);
  }
}

export function readEnvironment(name: string): string {
  const value = process.env[name];
  if (value == null || value === "") throw new Error(`${name} is not set`);
  return value;
}

export function log(message: string): void {
  process.stdout.write(`${message}\n`);
}
