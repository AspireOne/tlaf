import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { chromium, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, expect, onTestFinished, test, vi } from "vitest";

import type { Activity } from "#/shared/messages.ts";
import type { AddressInfo } from "node:net";

const PROJECT = join(import.meta.dirname, "..");
const MEET_URL = "https://meet.google.com/abc-defg-hij";
const COOKIE = "tlaf_session=secret";

type Request = { method: string; url: URL; cookie: string | undefined; body: Buffer };

/** Stands in for the server: notes every request, and can be switched off. */
const requests: Request[] = [];
let isDown = false;
/** How many more uploads are refused because another account than the one that recorded is signed in. */
let refusalsLeft = 0;
const server = createServer((request, response) => {
  const parts: Buffer[] = [];
  request.on("data", (part: Buffer) => parts.push(part));
  request.on("end", () => {
    if (isDown) {
      response.writeHead(502).end();
      return;
    }
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/") {
      // The same cookie the real server sets when somebody signs in.
      response.setHeader("set-cookie", `${COOKIE}; HttpOnly; SameSite=Lax; Path=/`);
      response.end("Tl;Af");
      return;
    }
    if (refusalsLeft > 0 && url.pathname.includes("/takes/")) {
      refusalsLeft--;
      response.writeHead(403, { "content-type": "application/json" });
      response.end(JSON.stringify({ code: "forbidden", message: "" }));
      return;
    }
    const { method = "", headers } = request;
    requests.push({ method, url, cookie: headers.cookie, body: Buffer.concat(parts) });
    if (url.pathname !== "/api/recordings") {
      response.writeHead(204).end();
      return;
    }
    response.writeHead(201, { "content-type": "application/json" });
    response.end(JSON.stringify({ meetingId: "m1", takeId: 7 }));
  });
});

let extensionDir: string;
let appUrl: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  appUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  extensionDir = await mkdtemp(join(tmpdir(), "tlaf-extension-"));
  await promisify(execFile)("node", ["scripts/build.ts", extensionDir], {
    cwd: PROJECT,
    env: { ...process.env, PUBLIC_URL: appUrl },
  });
});

afterAll(async () => {
  server.close();
  await rm(extensionDir, { recursive: true, force: true });
});

/** A browser with the extension, signed in, in a call. */
async function joinCall(): Promise<{ context: BrowserContext; meet: Page }> {
  requests.length = 0;
  isDown = false;
  refusalsLeft = 0;
  const context = await chromium.launchPersistentContext("", {
    // The full browser: the headless shell has no extensions.
    channel: "chromium",
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  onTestFinished(() => context.close());
  const fakeMeet = await readFile(join(import.meta.dirname, "fake-meet.html"), "utf8");
  await context.route("https://meet.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: fakeMeet }),
  );
  const app = await context.newPage();
  await app.goto(appUrl);
  const meet = await context.newPage();
  await meet.goto(MEET_URL);
  return { context, meet };
}

/** The bar's shadow root is closed, so it is found on screen, by its place, as a person would. */
async function clickRecord(meet: Page): Promise<void> {
  await meet.locator("tlaf-widget:not([hidden])").waitFor();
  const box = await meet.locator("tlaf-widget").boundingBox();
  if (box == null) throw new Error("The recording bar is not visible");
  await meet.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const sent = (pattern: RegExp) => requests.filter(({ url }) => pattern.test(url.pathname));
const uploads = () => sent(/\/audio\/\d+$/u);
const finished = () => sent(/\/finish$/u);
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 100 });

test("records what the call plays and who lit up, and ends when the tab closes", async () => {
  const { meet } = await joinCall();
  await clickRecord(meet);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(2));
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));

  const [start] = sent(/\/recordings$/u);
  expect(start?.cookie).toBe(COOKIE);
  expect(JSON.parse(String(start?.body))).toEqual({
    ...{ meetCode: "abc-defg-hij", title: "Porada týmu" },
  });
  // Unbroken sound: pieces follow each other exactly, and the silent microphone is left out.
  expect(uploads().map(({ url }) => url.searchParams.get("channel"))).toEqual(
    uploads().map(() => "remote-0"),
  );
  expect(uploads().map(({ url }) => url.pathname)).toEqual(
    uploads().map((_, seq) => `/api/takes/7/audio/${seq}`),
  );
  const [first, second] = uploads();
  if (first == null || second == null) throw new Error("There are two uploads");
  const gapMs =
    Number(second.url.searchParams.get("startMs")) -
    Number(first.url.searchParams.get("startMs")) -
    first.body.length / 32;
  expect(Math.abs(gapMs)).toBeLessThanOrEqual(1);
  expect(crossingsPerSecond(second.body)).toBeCloseTo(440, -1);

  const activity = sent(/\/activity$/u).map(({ body }) => JSON.parse(String(body)) as Activity);
  expect(activity.flatMap(({ participants }) => participants)).toEqual([
    { deviceId: "spaces/x/devices/1", name: "Anna Nová" },
    { deviceId: "spaces/x/devices/2", name: "Boris Malý" },
  ]);
  expect(new Set(activity.flatMap(({ speaking }) => speaking).map((s) => s.deviceId))).toEqual(
    new Set(["spaces/x/devices/1", "spaces/x/devices/2"]),
  );
  expect(finished()).toEqual([requests.at(-1)]);
});

test("closing the tab loses nothing, not even of a recording shorter than one upload", async () => {
  const { meet } = await joinCall();
  await clickRecord(meet);
  await eventually(() => expect(sent(/\/activity$/u).length).toBeGreaterThanOrEqual(1));
  await meet.waitForTimeout(3000);
  expect(uploads()).toEqual([]);

  await meet.close({ runBeforeUnload: false });
  await eventually(() => expect(finished()).toHaveLength(1));

  const [only] = uploads();
  if (only == null) throw new Error("The last seconds were lost");
  expect(only.body.length / 32).toBeGreaterThan(2500);
});

test("audio waits in the browser while the server is down, then arrives whole", async () => {
  const { meet } = await joinCall();
  await clickRecord(meet);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));

  isDown = true;
  await meet.waitForTimeout(6000);
  isDown = false;
  await meet.evaluate("hangUp()");
  await eventually(() => expect(finished()).toHaveLength(1));

  expect(uploads().length).toBeGreaterThanOrEqual(3);
  expect(uploads().map(({ url }) => url.pathname)).toEqual(
    uploads().map((_, seq) => `/api/takes/7/audio/${seq}`),
  );
});

/** How often the sound crosses zero: twice per wave. */
function crossingsPerSecond(pcm: Buffer): number {
  const samples = new Int16Array(new Uint8Array(pcm).buffer);
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i] ?? 0) >= 0 !== (samples[i - 1] ?? 0) >= 0) crossings++;
  }
  return crossings / (samples.length / 16_000);
}

test("audio waits for the account that recorded it, and then arrives in order", async () => {
  const { context, meet } = await joinCall();
  await clickRecord(meet);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));

  refusalsLeft = Infinity;
  await meet.waitForTimeout(6000);
  await meet.close();
  await context.pages()[0]?.waitForTimeout(1000);
  expect(finished()).toEqual([]);

  // The browser wakes the extension up within half a minute. The owner signs in just after the
  // first piece was refused.
  refusalsLeft = 1;
  await vi.waitFor(() => expect(refusalsLeft).toBe(0), { timeout: 45_000, interval: 200 });
  await context.serviceWorkers()[0]?.evaluate("chrome.alarms.create({ when: Date.now() })");
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(
    uploads().map((_, seq) => `/api/takes/7/audio/${seq}`),
  );
});
