import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { chromium, type BrowserContext, type Page, type Worker } from "playwright";
import { afterAll, beforeAll, beforeEach, expect, inject, onTestFinished, vi } from "vitest";

const { id, key, connectionPage } = settings.extension;
const extensionDir = inject("extensionDir");
/** Where the web app of a server leads people to connect the extension to it. */
export const connectionUrl = (address: string) =>
  `chrome-extension://${id}/${connectionPage}?server=${encodeURIComponent(address)}`;
export const MEET_URL = "https://meet.google.com/abc-defg-hij";
export const MEET_PATTERN = "https://meet.google.com/*";
export const SERVER_PATTERN = "http://localhost/*";
export const COOKIE = "tlaf_session=secret";

type Request = { method: string; url: URL; cookie: string | undefined; body: Buffer };
type Answer = { status: number; json?: unknown; html?: string; location?: string };

/** Our server refusing a request. */
export const refusal = (status: number, code: string): Answer => ({
  status,
  json: { code, message: "" },
});

export const USER = { id: 1, name: "Anna Nová", email: "anna@example.com", isAdmin: false };

/** Stands in for the server, and for what is between it and the browser. */
export const server = {
  url: "",
  /** The same server under a second address, which passes for another server. */
  otherUrl: "",
  /** Every request that got a proper answer. */
  requests: [] as Request[],
  /** Answers instead of the server, when it returns something. */
  intercept: (_path: string, _origin: string): Answer | null => null,
  /** Until this resolves, nothing is answered. */
  hold: Promise.resolve(),
  /** What the server says about the recorded meeting. */
  meeting: {
    status: "transcribing",
    title: "Porada týmu" as string | null,
    hasNotes: false,
  },
};

function respond({ method, url }: Request): Answer {
  if (url.pathname === "/api/recordings") {
    const takes = new Set(starts().map(({ takeId }) => takeId));
    return { status: 201, json: { meetingId: `m${takes.size}`, userId: USER.id } };
  }
  if (url.pathname === "/api/health") return { status: 200, json: { status: "ok", app: "tlaf" } };
  if (url.pathname === "/api/me") return { status: 200, json: USER };
  if (url.pathname.endsWith("/finish")) return { status: 200, json: { discarded: false } };
  if (method === "GET") return { status: 200, json: server.meeting };
  return { status: 204 };
}

export const sent = (pattern: RegExp) =>
  server.requests.filter(({ url }) => pattern.test(url.pathname));

type Start = {
  takeId: number;
  meetCode: string;
  title: string | null;
  late: { ageMs: number; isOver: boolean; userId: number | null } | null;
};
export const starts = () =>
  sent(/\/recordings$/u).map(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- What the extension sends.
    ({ body }) => JSON.parse(String(body)) as Start,
  );
/** The number that the browser gave to a take, in the order of their starts. */
export function takeOf(index: number): number {
  const takeId = starts()[index]?.takeId;
  if (takeId == null) throw new Error(`There are only ${starts().length} starts`);
  return takeId;
}
export const uploads = () => sent(/\/audio\/\d+$/u);
export const finished = () => sent(/\/finish$/u);
export const eventually = (check: () => void | Promise<void>) =>
  vi.waitFor(check, { timeout: 25_000, interval: 200 });

/** The paths of the audio of a take, when nothing is missing or out of order. */
export const unbroken = (takeId = takeOf(0)) =>
  uploads().map((_, seq) => `/api/takes/${takeId}/audio/${seq}`);

const httpServer = createServer((incoming, response) => {
  const parts: Buffer[] = [];
  incoming.on("data", (part: Buffer) => parts.push(part));
  incoming.on("end", () => void answer());
  async function answer(): Promise<void> {
    await server.hold;
    const { method = "", headers } = incoming;
    const url = new URL(incoming.url ?? "/", `http://${headers.host ?? "localhost"}`);
    if (!url.pathname.startsWith("/api/")) {
      // The same cookie the real server sets when somebody signs in.
      response.setHeader("set-cookie", `${COOKIE}; HttpOnly; SameSite=Lax; Path=/`);
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end(
        `<title>Tl;Af</title><a href="${connectionUrl(url.origin)}">Připojit rozšíření</a>`,
      );
      return;
    }
    const request = { method, url, cookie: headers.cookie, body: Buffer.concat(parts) };
    const intercepted = server.intercept(url.pathname, url.origin);
    if (intercepted == null) server.requests.push(request);
    const { status, json, html, location } = intercepted ?? respond(request);
    if (json != null) response.setHeader("content-type", "application/json");
    if (location != null) response.setHeader("location", location + url.pathname);
    if (html != null) response.setHeader("content-type", "text/html");
    response.writeHead(status).end(json == null ? html : JSON.stringify(json));
  }
});

/** Runs the server for the tests of a file. */
export function useServer(): void {
  beforeAll(async () => {
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const address = httpServer.address();
    if (address == null || typeof address === "string") throw new Error("The server has no port");
    server.url = `http://localhost:${address.port}`;
    server.otherUrl = `http://127.0.0.1:${address.port}`;
  });
  beforeEach(() => {
    server.requests = [];
    server.intercept = () => null;
    server.hold = Promise.resolve();
    server.meeting = { status: "transcribing", title: "Porada týmu", hasNotes: false };
  });
  afterAll(() => void httpServer.close());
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

/**
 * Lets the extension talk to servers on this computer, as if people had allowed it when the
 * browser asked. Nothing can click that question here, but the browser remembers what an earlier
 * version of the extension was allowed: this one, which is nothing but its permissions.
 */
export async function allowLocalServers(context: BrowserContext): Promise<void> {
  const path = await mkdtemp(join(tmpdir(), "tlaf-permissions-"));
  onTestFinished(() => rm(path, { recursive: true, force: true }));
  const permissions = { host_permissions: [SERVER_PATTERN, "http://127.0.0.1/*"] };
  const manifest = { manifest_version: 3, name: "Tl;Af", version: "0.0.1", key, ...permissions };
  await writeFile(join(path, "manifest.json"), JSON.stringify(manifest));
  const session = await context.browser()?.newBrowserCDPSession();
  await session?.send("Extensions.loadUnpacked", { path });
}

type BrowserSettings = {
  updateExtensionConfiguration: (change: {
    extensionId: string;
    hostAccess: string;
  }) => Promise<void>;
  addHostPermission: (extensionId: string, pattern: string) => Promise<void>;
};

/** Takes the access to all sites back in the browser's settings, and allows only the given ones. */
export async function allowOnly(context: BrowserContext, ...patterns: string[]): Promise<void> {
  const page = await context.newPage();
  await page.goto("chrome://extensions");
  await page.evaluate(
    async ([extensionId, allowed]) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Not in the public types.
      const browser = (chrome as unknown as { developerPrivate: BrowserSettings }).developerPrivate;
      await browser.updateExtensionConfiguration({ extensionId, hostAccess: "ON_CLICK" });
      for (const pattern of allowed) await browser.addHostPermission(extensionId, pattern);
    },
    [id, patterns] as const,
  );
  await page.close();
}

/** Connects the extension the way people do who come from the web app. */
export async function connect(context: BrowserContext, address = server.url): Promise<Page> {
  const page = await context.newPage();
  await page.goto(connectionUrl(address));
  await page.getByRole("button", { name: "Připojit", exact: true }).click();
  await page.getByText("Rozšíření je připojené").waitFor();
  return page;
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

/** A browser with the extension, connected and signed in. */
export async function openBrowser(options: BrowserOptions = {}): Promise<BrowserContext> {
  const context = await openBareBrowser(options);
  await allowLocalServers(context);
  await installExtension(context);
  const page = await connect(context);
  await page.close();
  server.requests = [];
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

/** What browsers do to a background that has nothing to do, or takes too much memory. */
export async function stopBackground(context: BrowserContext, page: Page) {
  const worker = await background(context);
  // Its memory is what tells the restarted one from the first.
  await worker.evaluate(() => Object.assign(globalThis, { isFirst: true }));
  const session = await context.newCDPSession(page);
  await session.send("ServiceWorker.enable");
  await session.send("ServiceWorker.stopAllWorkers");
  await eventually(async () =>
    expect(await worker.evaluate(() => "isFirst" in globalThis)).toBe(false),
  );
}

/** Lets an alarm of the background go off now. */
export async function ring(context: BrowserContext, alarm: "retry-uploads" | "check-notes") {
  const worker = await background(context);
  const name = alarm === "retry-uploads" ? `${alarm}:${server.url}` : alarm;
  await worker.evaluate((alarmName) => chrome.alarms.create(alarmName, { when: Date.now() }), name);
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
