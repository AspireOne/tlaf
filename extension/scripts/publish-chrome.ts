// Uploads the built extension to the Chrome Web Store and submits it for review. It reaches people
// by itself once Google approves it. Safe to repeat: does nothing for a version that is there.
//
//   CHROME_ACCESS_TOKEN=… CHROME_PUBLISHER_ID=… node scripts/publish-chrome.ts
import { readFile } from "node:fs/promises";

import { settings } from "@tlaf/settings";

import { CHROME_ARCHIVE, log, poll, readEnvironment } from "./release.ts";

type Revision = { state?: string; distributionChannels?: { crxVersion?: string }[] };
type Status = {
  publishedItemRevisionStatus?: Revision;
  submittedItemRevisionStatus?: Revision;
  lastAsyncUploadState?: string;
};

const API = "https://chromewebstore.googleapis.com";
const UPLOAD_MINUTES = 5;
const { id, version } = settings.extension;
const item = `v2/publishers/${readEnvironment("CHROME_PUBLISHER_ID")}/items/${id}`;
const token = readEnvironment("CHROME_ACCESS_TOKEN");

async function call<Reply>(method: "GET" | "POST", path: string, body?: BodyInit): Promise<Reply> {
  const response = await fetch(`${API}/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body == null ? {} : { body }),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- As the store documents it.
  return (await response.json()) as Reply;
}

const readStatus = () => call<Status>("GET", `${item}:fetchStatus`);
const has = (revision: Revision | undefined) =>
  revision?.distributionChannels?.some(({ crxVersion }) => crxVersion === version) === true;

async function publish(): Promise<void> {
  const { publishedItemRevisionStatus: published, submittedItemRevisionStatus: submitted } =
    await readStatus();
  if (has(published)) return log(`Version ${version} is in the store already`);
  if (submitted?.state === "PENDING_REVIEW") {
    if (has(submitted)) return log(`Version ${version} is waiting for its review already`);
    throw new Error(
      "The store is still reviewing an earlier version. Wait for it, or cancel that review in the dashboard, and run this job again.",
    );
  }

  log(`Uploading version ${version}`);
  const { uploadState } = await call<{ uploadState?: string }>(
    "POST",
    `upload/${item}:upload`,
    await readFile(CHROME_ARCHIVE),
  );
  const uploaded =
    uploadState === "IN_PROGRESS"
      ? await poll("The upload", UPLOAD_MINUTES, async () => {
          const { lastAsyncUploadState: state } = await readStatus();
          return state === "IN_PROGRESS" ? null : (state ?? "unknown");
        })
      : uploadState;
  if (uploaded !== "SUCCEEDED") throw new Error(`The upload ended as ${uploaded ?? "unknown"}`);

  const { state } = await call<{ state?: string }>("POST", `${item}:publish`);
  log(`Submitted version ${version}: ${state ?? "unknown"}`);
}

await publish();
