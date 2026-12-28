// Lets Mozilla sign the built extension, which it does not list anywhere, and saves the signed file.
// Safe to repeat: a version that Mozilla has already is only waited for.
//
//   AMO_ISSUER=… AMO_SECRET=… node scripts/publish-firefox.ts SOURCE_ARCHIVE SIGNED_FILE
import { createHmac, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";

import { settings } from "@tlaf/settings";

import { FIREFOX_ARCHIVE, log, poll, readEnvironment } from "./release.ts";

type Upload = { uuid: string; processed: boolean; valid: boolean; validation: unknown };
type Version = { source?: string | null; file: { status: string; url: string } };

const API = "https://addons.mozilla.org/api/v5/addons";
const VALIDATION_MINUTES = 10;
/** Usually a matter of minutes. Run it again when a person at Mozilla wants to look first. */
const SIGNING_MINUTES = 30;
const TOKEN_SECONDS = 60;
const REVIEWER_NOTES = `Built from the attached source. In its root, with pnpm 12 (it downloads the right Node by itself):
  pnpm install --frozen-lockfile
  pnpm --filter extension build
The result is in extension/dist-firefox.

The extension records Google Meet calls, only after a click, to a Tl;Af server that the person chose and confirmed. It sends nothing before that and nothing anywhere else.`;

const { firefoxId, version } = settings.extension;
const addon = `${API}/addon/${encodeURIComponent(firefoxId)}`;
const issuer = readEnvironment("AMO_ISSUER");
const secret = readEnvironment("AMO_SECRET");

const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");

function createToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: issuer, jti: randomUUID(), iat: now, exp: now + TOKEN_SECONDS };
  const content = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${content}.${createHmac("sha256", secret).update(content).digest("base64url")}`;
}

const request = (url: string, method = "GET", body?: FormData | string) =>
  fetch(url, {
    method,
    headers: {
      authorization: `JWT ${createToken()}`,
      ...(typeof body === "string" ? { "content-type": "application/json" } : {}),
    },
    ...(body == null ? {} : { body }),
  });

async function read<Reply>(response: Response): Promise<Reply> {
  if (!response.ok) {
    throw new Error(`${response.url}: ${response.status} ${await response.text()}`);
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- As Mozilla documents it.
  return (await response.json()) as Reply;
}

async function createForm(fields: Record<string, string>, field: string, path: string) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set(field, new File([await readFile(path)], basename(path)));
  return form;
}

/** Null when Mozilla does not know this version yet. */
async function findVersion(): Promise<Version | null> {
  const response = await request(`${addon}/versions/v${version}/`);
  return response.status === 404 ? null : read<Version>(response);
}

async function submit(): Promise<void> {
  log(`Uploading version ${version}`);
  const form = await createForm({ channel: "unlisted" }, "upload", FIREFOX_ARCHIVE);
  const { uuid } = await read<Upload>(await request(`${API}/upload/`, "POST", form));
  const { valid, validation } = await poll("The validation", VALIDATION_MINUTES, async () => {
    const upload = await read<Upload>(await request(`${API}/upload/${uuid}/`));
    return upload.processed ? upload : null;
  });
  if (!valid) throw new Error(`Mozilla refused it: ${JSON.stringify(validation, null, 2)}`);
  // Creates the add-on the first time, and a new version of it afterwards.
  const body = JSON.stringify({ version: { upload: uuid, approval_notes: REVIEWER_NOTES } });
  await read(await request(`${addon}/`, "PUT", body));
}

async function sign(source: string, signedFile: string): Promise<void> {
  const known = await findVersion();
  if (known == null) await submit();
  else log(`Mozilla has version ${version} already`);
  // A run may have ended between the two.
  if (known?.source == null) {
    const form = await createForm({}, "source", source);
    await read(await request(`${addon}/versions/v${version}/`, "PATCH", form));
    log("Sent the source");
  }
  const url = await poll("The signature", SIGNING_MINUTES, async () => {
    const signed = await findVersion();
    return signed?.file.status === "public" ? signed.file.url : null;
  });
  const response = await request(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  await writeFile(signedFile, Buffer.from(await response.arrayBuffer()));
  log(`Saved ${signedFile}`);
}

const [source, signedFile] = process.argv.slice(2);
if (source == null || signedFile == null) {
  throw new Error("Usage: node scripts/publish-firefox.ts SOURCE_ARCHIVE SIGNED_FILE");
}
await sign(source, signedFile);
