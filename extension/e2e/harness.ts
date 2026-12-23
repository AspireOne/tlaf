import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { chromium, type BrowserContext, type Page, type Worker } from "playwright";
import { afterAll, beforeAll, beforeEach, onTestFinished, vi } from "vitest";

const PROJECT = join(import.meta.dirname, "..");
export const MEET_URL = "https://meet.google.com/abc-defg-hij";
export const COOKIE = "tlaf_session=secret";

type Request = { method: string; url: URL; cookie: string | undefined; body: Buffer };
type Answer = { status: number; json?: unknown; html?: string };

/** Our server refusing a request. */
export const refusal = (status: number, code: string): Answer => ({
  status,
  json: { code, message: "" },
});

/** Stands in for the server, and for what is between it and the browser. */
export const server = {
  url: "",
  /** Every request that got a proper answer. */
  requests: [] as Request[],
  /** Answers instead of the server, when it returns something. */
  intercept: (_path: string): Answer | null => null,
  /** Until this resolves, nothing is answered. */
  hold: Promise.resolve(),
  /** What the server says about the recorded meeting. */
  meeting: {
    status: "transcribing",
    title: "Porada týmu" as string | null,
    summary: null as unknown,
  },
};

function respond({ method, url }: Request): Answer {
  if (url.pathname === "/api/recordings") {
    const count = sent(/\/recordings$/u).length;
    return { status: 201, json: { meetingId: `m${count}`, takeId: 6 + count } };
  }
  if (method === "GET") return { status: 200, json: server.meeting };
  return { status: 204 };
}

export const sent = (pattern: RegExp) =>
  server.requests.filter(({ url }) => pattern.test(url.pathname));
export const uploads = () => sent(/\/audio\/\d+$/u);
export const finished = () => sent(/\/finish$/u);
export const eventually = (check: () => void | Promise<void>) =>
  vi.waitFor(check, { timeout: 25_000, interval: 200 });

/** The paths of the audio of a take, when nothing is missing or out of order. */
export const unbroken = (takeId = 7) =>
  uploads().map((_, seq) => `/api/takes/${takeId}/audio/${seq}`);

const httpServer = createServer((incoming, response) => {
  const parts: Buffer[] = [];
  incoming.on("data", (part: Buffer) => parts.push(part));
  incoming.on("end", () => void answer());
  async function answer(): Promise<void> {
    await server.hold;
    const { method = "", headers } = incoming;
    const url = new URL(incoming.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      // The same cookie the real server sets when somebody signs in.
      response.setHeader("set-cookie", `${COOKIE}; HttpOnly; SameSite=Lax; Path=/`);
      response.setHeader("content-type", "text/html");
      response.end("<title>Tl;Af</title>");
      return;
    }
    const request = { method, url, cookie: headers.cookie, body: Buffer.concat(parts) };
    const intercepted = server.intercept(url.pathname);
    if (intercepted == null) server.requests.push(request);
    const { status, json, html } = intercepted ?? respond(request);
    if (json != null) response.setHeader("content-type", "application/json");
    if (html != null) response.setHeader("content-type", "text/html");
    response.writeHead(status).end(json == null ? html : JSON.stringify(json));
  }
});

let extensionDir = "";

/** Builds the extension once for the tests of a file, for a server of their own. */
export function useExtension(): void {
  beforeAll(async () => {
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const address = httpServer.address();
    if (address == null || typeof address === "string") throw new Error("The server has no port");
    server.url = `http://localhost:${address.port}`;
    extensionDir = await mkdtemp(join(tmpdir(), "tlaf-extension-"));
    await promisify(execFile)("node", ["scripts/build.ts", extensionDir], {
      cwd: PROJECT,
      env: { ...process.env, PUBLIC_URL: server.url },
    });
  });
  beforeEach(() => {
    server.requests = [];
    server.intercept = () => null;
    server.hold = Promise.resolve();
    server.meeting = { status: "transcribing", title: "Porada týmu", summary: null };
  });
  afterAll(async () => {
    httpServer.close();
    await rm(extensionDir, { recursive: true, force: true });
  });
}

/** A copy of the built extension, for tests that change its files. */
export async function copyExtension(): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), "tlaf-extension-"));
  onTestFinished(() => rm(copy, { recursive: true, force: true }));
  await cp(extensionDir, copy, { recursive: true });
  return copy;
}

/** Installs the extension like "Load unpacked", or reloads it when it is there already. */
export async function installExtension(context: BrowserContext, path = extensionDir) {
  const session = await context.browser()?.newBrowserCDPSession();
  const started = context.waitForEvent("serviceworker");
  await session?.send("Extensions.loadUnpacked", { path });
  await started;
}

type BrowserOptions = { reducedMotion?: "reduce" | "no-preference" };

/** A browser without the extension, signed in. */
export async function openBareBrowser({ reducedMotion = "reduce" }: BrowserOptions = {}) {
  const context = await chromium.launchPersistentContext("", {
    // The full browser: the headless shell has no extensions.
    channel: "chromium",
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging", "--autoplay-policy=no-user-gesture-required"],
    reducedMotion,
  });
  onTestFinished(() => context.close());
  const fakeMeet = await readFile(join(import.meta.dirname, "fake-meet.html"), "utf8");
  await context.route("https://meet.google.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: fakeMeet }),
  );
  const app = await context.newPage();
  await app.goto(server.url);
  return context;
}

/** A browser with the extension, signed in. */
export async function openBrowser(options: BrowserOptions = {}): Promise<BrowserContext> {
  const context = await openBareBrowser(options);
  await installExtension(context);
  return context;
}

export async function openCall(context: BrowserContext, url = MEET_URL) {
  const meet = await context.newPage();
  await meet.goto(url);
  return { meet, bar: await findBar(meet) };
}

/** A call that is being recorded. */
export async function recordCall(context: BrowserContext, url = MEET_URL) {
  const call = await openCall(context, url);
  await call.bar.press("Nahrávat");
  await call.bar.waitFor("Ukončit nahrávání");
  return call;
}

export async function background(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
}

/** Lets an alarm of the background go off now. */
export async function ring(context: BrowserContext, alarm: "retry-uploads" | "check-notes") {
  const worker = await background(context);
  await worker.evaluate((name) => chrome.alarms.create(name, { when: Date.now() }), alarm);
}

export type Bar = Awaited<ReturnType<typeof findBar>>;

/**
 * The bar as a screen reader sees it. Its shadow root is closed, so the page and Playwright's
 * locators cannot look inside.
 */
async function findBar(page: Page) {
  const session = await page.context().newCDPSession(page);

  async function read() {
    const { nodes } = await session.send("Accessibility.getFullAXTree");
    const byId = new Map(nodes.map((node) => [node.nodeId, node]));
    const named = (node: (typeof nodes)[number]) => String(node.name?.value ?? "");
    const role = (node: (typeof nodes)[number]) => String(node.role?.value);
    const root = nodes.find((node) => role(node) === "group" && named(node) === "Tl;Af");
    const inside: typeof nodes = [];
    const collect = (node: (typeof nodes)[number] | undefined) => {
      if (node == null) return;
      inside.push(node);
      for (const id of node.childIds ?? []) collect(byId.get(id));
    };
    collect(root);
    const buttons = inside.filter((node) => role(node) === "button");
    const texts = inside.filter((node) => role(node) === "StaticText").map((node) => named(node));
    return {
      buttons,
      names: buttons.map((node) => named(node)),
      /** Everything it says, the labels of its buttons included. */
      text: [...texts, ...buttons.map((node) => named(node))].join(" | "),
      focused: named(
        buttons.find((node) => node.properties?.some(isFocused)) ?? { nodeId: "", ignored: true },
      ),
    };
  }

  async function centerOf(name: string): Promise<[number, number]> {
    const { buttons, text } = await read();
    const button = buttons.find((node) => node.name?.value === name);
    if (button?.backendDOMNodeId == null) throw new Error(`No button "${name}" in: ${text}`);
    const { backendDOMNodeId: backendNodeId } = button;
    const { model } = await session.send("DOM.getBoxModel", { backendNodeId });
    const [left = 0, top = 0, , , right = 0, bottom = 0] = model.border;
    return [(left + right) / 2, (top + bottom) / 2];
  }

  /** Waits until the bar says this. */
  const waitFor = (words: string) =>
    vi.waitFor(
      async () => {
        const { text } = await read();
        if (!text.includes(words)) throw new Error(`Expected "${words}" in the bar, got: ${text}`);
      },
      { timeout: 25_000, interval: 50 },
    );

  return {
    read,
    waitFor,
    centerOf,
    async press(name: string, options?: { clickCount: number }): Promise<void> {
      await waitFor(name);
      await page.mouse.click(...(await centerOf(name)), options);
    },
    isVisible: () => page.locator("tlaf-widget:not([hidden])").isVisible(),
  };
}

const isFocused = ({ name, value }: { name: string; value: { value?: unknown } }) =>
  name === "focused" && value.value === true;
