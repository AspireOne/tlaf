// Runs the extension in the Firefox that people have, where Playwright cannot install one.
// Selenium downloads the browser and its driver when they are missing.
import { glob, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { zipSync } from "fflate";
import { Builder, By, until } from "selenium-webdriver";
import firefox, { type Driver } from "selenium-webdriver/firefox.js";
import { inject, onTestFinished, vi } from "vitest";

import { server } from "./fake-server.ts";

const { firefoxId, connectionPage } = settings.extension;
const extensionDir = inject("firefoxExtensionDir");
const MEET_HOST = "meet.google.com";
export const MEET_URL = `https://${MEET_HOST}/abc-defg-hij`;
/** Firefox makes up a random one for every installation. */
const ADDRESS = "11111111-2222-4333-8444-555555555555";
const WAIT_MS = 15_000;

/** The part of Selenium's BiDi connection that its types leave out. */
type Bidi = {
  on: (event: string, listener: (event: never) => void) => void;
  send: (command: { method: string; params: object }) => Promise<Reply>;
};
type Reply = { type: string; message?: string; result?: { result?: RemoteNode | RemoteText } };
type RemoteNode = {
  sharedId?: string;
  value?: {
    localName?: string;
    attributes?: Record<string, string>;
    children?: RemoteNode[];
    shadowRoot?: RemoteNode | null;
  };
};
type RemoteText = { value?: string };

export type Browser = Awaited<ReturnType<typeof openFirefox>>;

/** A Firefox without the extension, signed in. */
export async function openFirefox() {
  const options = new firefox.Options();
  options.addArguments("-headless", "--width=1200", "--height=900");
  options.setPreference("extensions.webextensions.uuids", JSON.stringify({ [firefoxId]: ADDRESS }));
  // As if people had clicked in Meet before, to join the call.
  options.setPreference("media.autoplay.default", 0);
  options.setPreference("media.autoplay.blocking_policy", 0);
  // Keeps the call out of the speakers of whoever runs the tests. The page still hears it.
  options.setPreference("media.volume_scale", "0");
  options.enableBidi();
  options.setBrowserVersion("stable");
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- What it builds for Firefox.
  const driver = (await new Builder()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    // Lets the tests click what belongs to the browser itself.
    .setFirefoxService(new firefox.ServiceBuilder().addArguments("--allow-system-access"))
    .build()) as Driver;
  onTestFinished(() => driver.quit());
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- See the type.
  const bidi = (await driver.getBidi()) as unknown as Bidi;
  const send = async (method: string, params: object) => {
    const reply = await bidi.send({ method, params });
    if (reply.type === "error") throw new Error(`${method}: ${reply.message ?? "no reason given"}`);
    return reply.result;
  };
  await serveMeet(bidi, send);
  await driver.get(server.url);

  /** Runs code of the browser itself, with everything it may do. */
  async function runInBrowser<Result>(script: string, ...args: unknown[]): Promise<Result> {
    await driver.setContext(firefox.Context.CHROME);
    try {
      return await driver.executeAsyncScript<Result>(
        `const done = arguments[arguments.length - 1];
         const [input] = arguments;
         (async () => { ${script} })().then(done, (error) => done("Failed: " + error));`,
        ...args,
      );
    } finally {
      await driver.setContext(firefox.Context.CONTENT);
    }
  }

  return { driver, send, runInBrowser };
}

/** Answers for Meet, which the browser must not really ask. */
async function serveMeet(
  bidi: Bidi,
  send: (method: string, params: object) => Promise<unknown>,
): Promise<void> {
  const page = await readFile(join(import.meta.dirname, "fake-meet.html"), "utf8");
  await send("session.subscribe", { events: ["network.beforeRequestSent"] });
  await send("network.addIntercept", {
    phases: ["beforeRequestSent"],
    urlPatterns: [{ type: "pattern", hostname: MEET_HOST }],
  });
  bidi.on(
    "network.beforeRequestSent",
    ({ isBlocked, request }: { isBlocked: boolean; request: { request: string } }) => {
      if (!isBlocked) return;
      void send("network.provideResponse", {
        request: request.request,
        statusCode: 200,
        headers: [{ name: "content-type", value: { type: "string", value: "text/html" } }],
        body: { type: "string", value: page },
      });
    },
  );
}

/** Changes a file of the extension. */
type Change = (path: string, code: string) => string;

/** Installs the extension for the first time, which opens its page, and stays in the same tab. */
export async function installExtension(browser: Browser, change?: Change): Promise<void> {
  const tab = await browser.driver.getWindowHandle();
  await updateExtension(browser, change);
  await switchToTab(browser, connectionPage);
  await browser.driver.switchTo().window(tab);
}

/** Puts a new version in the place of the old one. */
export async function updateExtension(
  { driver }: Browser,
  change: Change = (_path, code) => code,
): Promise<void> {
  const files: Record<string, Uint8Array> = {};
  for await (const path of glob("**/*.*", { cwd: extensionDir })) {
    const content = await readFile(join(extensionDir, path));
    files[path] = /\.(?:js|json)$/u.test(path)
      ? Buffer.from(change(path, content.toString()))
      : content;
  }
  const archive = `${extensionDir}-${process.hrtime.bigint()}.zip`;
  await writeFile(archive, zipSync(files));
  onTestFinished(async () => rm(archive, { force: true }));
  await driver.installAddon(archive, true);
}

export async function openTab({ driver }: Browser, url: string): Promise<string> {
  await driver.switchTo().newWindow("tab");
  await driver.get(url);
  return driver.getWindowHandle();
}

/** Clicks the extension's button in the toolbar. */
export const clickToolbar = ({ runInBrowser }: Browser) =>
  runInBrowser(
    `const { id } = WebExtensionPolicy.getByID(input);
     const widget = id.toLowerCase().replace(/[^a-z0-9_-]/g, "_") + "-browser-action";
     const node = document.getElementById(widget);
     if (node.closest("#nav-bar") == null) throw new Error("It is not in the toolbar");
     node.querySelector(".unified-extensions-item-action-button, toolbarbutton").click();`,
    firefoxId,
  );

/** What Firefox does to a background that has been idle for half a minute. */
export const stopBackground = ({ runInBrowser }: Browser) =>
  runInBrowser<string>(
    `const { extension } = WebExtensionPolicy.getByID(input);
     await extension.terminateBackground({ ignoreDevToolsAttached: true });
     return extension.backgroundState;`,
    firefoxId,
  );

/** Offers an update as the browser does after downloading it. Whether the extension lets it in is
 * written down, not carried out. False when the browser would not have asked the extension. */
export const offerUpdate = ({ runInBrowser }: Browser) =>
  runInBrowser<boolean>(
    `const { AddonManagerPrivate } = ChromeUtils.importESModule(
       "resource://gre/modules/AddonManager.sys.mjs");
     if (!AddonManagerPrivate.hasUpgradeListener(input)) return false;
     const install = () => Services.prefs.setBoolPref("tlaf.test.updated", true);
     AddonManagerPrivate.getUpgradeListener(input)({ version: "9.8.7", install });
     return true;`,
    firefoxId,
  );

export const isUpdated = ({ runInBrowser }: Browser) =>
  runInBrowser<boolean>(`return Services.prefs.getBoolPref("tlaf.test.updated", false);`);

/** Switches to the tab with the address, which something else has opened. */
export async function switchToTab({ driver }: Browser, address: string): Promise<void> {
  await vi.waitFor(
    async () => {
      const seen: string[] = [];
      for (const handle of await driver.getAllWindowHandles()) {
        await driver.switchTo().window(handle);
        const url = await driver.getCurrentUrl();
        if (url.includes(address)) return;
        seen.push(url);
      }
      throw new Error(`No tab with ${address} in: ${seen.join(", ")}`);
    },
    { timeout: WAIT_MS, interval: 200 },
  );
}

/** Connects the extension the way people do: from the web app, by a click in the toolbar. */
export async function connect(browser: Browser): Promise<void> {
  const { driver } = browser;
  await clickToolbar(browser);
  await switchToTab(browser, "?server=");
  await press(browser, "Připojit");
  await answerPermissionPrompt(browser, "button");
  await driver.wait(until.elementLocated(By.xpath('//h1[contains(., "je připojené")]')), WAIT_MS);
}

export async function press({ driver }: Browser, name: string): Promise<void> {
  const found = until.elementLocated(By.xpath(`//button[normalize-space()="${name}"]`));
  await (await driver.wait(found, WAIT_MS)).click();
}

/** Clicks an answer in the question that the browser itself asks. */
export const answerPermissionPrompt = (
  { runInBrowser }: Browser,
  answer: "button" | "secondaryButton",
) =>
  vi.waitFor(
    async () => {
      const result = await runInBrowser<string | null>(
        `const prompt = document.querySelector("#notification-popup popupnotification");
         if (prompt == null || prompt.closest("panel").state !== "open") return "Failed: no prompt";
         prompt[input].click();`,
        answer,
      );
      if (result != null) throw new Error(result);
    },
    { timeout: WAIT_MS, interval: 200 },
  );

/** A Firefox with the extension, connected and signed in. */
export async function openConnectedFirefox(change?: Change): Promise<Browser> {
  const browser = await openFirefox();
  await installExtension(browser, change);
  await connect(browser);
  server.requests = [];
  return browser;
}

/** A call that is being recorded, in a tab of its own. */
export async function recordCall(browser: Browser) {
  const tab = await openTab(browser, MEET_URL);
  const bar = findBar(browser);
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  return { tab, bar };
}

/** The bar in the current tab. Only this protocol can look into its closed shadow root. */
export function findBar({ driver, send }: Browser) {
  async function run<Result extends RemoteNode | RemoteText>(
    functionDeclaration: string,
    node?: RemoteNode,
  ): Promise<Result> {
    const reply = await send("script.callFunction", {
      functionDeclaration,
      target: { context: await driver.getWindowHandle() },
      awaitPromise: false,
      arguments: node?.sharedId == null ? [] : [{ sharedId: node.sharedId }],
      serializationOptions: { maxDomDepth: null, includeShadowTree: "all" },
    });
    if (reply?.result == null) throw new Error("The page threw an error");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- What the function returns.
    return reply.result as Result;
  }

  const readText = async (functionDeclaration: string, node: RemoteNode) =>
    (await run<RemoteText>(functionDeclaration, node)).value ?? "";

  async function read() {
    const host = await run<RemoteNode>('() => document.querySelector("tlaf-widget:not([hidden])")');
    const nodes: RemoteNode[] = [];
    const collect = (node: RemoteNode) => {
      nodes.push(node);
      for (const child of node.value?.children ?? []) collect(child);
    };
    if (host.value?.shadowRoot != null) collect(host.value.shadowRoot);
    const bar = nodes.find((node) => node.value?.attributes?.["role"] === "group");
    const text = bar == null ? "" : await readText("(node) => node.innerText", bar);
    const buttons = [];
    for (const node of nodes.filter(({ value }) => value?.localName === "button")) {
      const name = await readText("(b) => b.ariaLabel || b.innerText.trim()", node);
      buttons.push({ node, name });
    }
    const names = buttons.map(({ name }) => name);
    /** Everything it says, the labels of its buttons included. */
    return { text: [text.replaceAll(/\s+/gu, " "), ...names].join(" | "), buttons };
  }

  const waitFor = (words: string) =>
    vi.waitFor(
      async () => {
        const { text } = await read();
        if (!text.includes(words)) throw new Error(`Expected "${words}" in the bar, got: ${text}`);
      },
      { timeout: WAIT_MS, interval: 100 },
    );

  return {
    read,
    waitFor,
    async press(name: string): Promise<void> {
      const button = await vi.waitFor(
        async () => {
          const { buttons, text } = await read();
          const found = buttons.find((candidate) => candidate.name === name);
          if (found == null) throw new Error(`No button "${name}" in the bar, only: ${text}`);
          return found;
        },
        { timeout: WAIT_MS, interval: 100 },
      );
      const place = await readText(
        `(node) => {
           const { x, y, width, height } = node.getBoundingClientRect();
           return [x + width / 2, y + height / 2].map(Math.round).join();
         }`,
        button.node,
      );
      const [x = 0, y = 0] = place.split(",").map(Number);
      await driver.actions({ async: true }).move({ x, y, duration: 0 }).click().perform();
    },
  };
}
