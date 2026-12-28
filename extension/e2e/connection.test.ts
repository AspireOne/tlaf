import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import {
  allowLocalServers,
  allowOnly,
  background,
  connect,
  connectionUrl,
  COOKIE,
  eventually,
  finished,
  installExtension,
  MEET_PATTERN,
  openBareBrowser,
  openBrowser,
  openCall,
  recordCall,
  refusal,
  ring,
  sent,
  server,
  SERVER_PATTERN,
  takeOf,
  unbroken,
  uploads,
  useServer,
} from "./harness.ts";

import type { BrowserContext, Page } from "playwright";

useServer();

const readVersion = (app: Page) =>
  app.evaluate(() => document.documentElement.dataset["tlafExtension"]);

const readServer = async (context: BrowserContext) =>
  (await background(context)).evaluate(
    async () => (await chrome.storage.local.get("server"))["server"],
  );

const readToolbar = async (context: BrowserContext) =>
  (await background(context)).evaluate(async () => ({
    badge: await chrome.action.getBadgeText({}),
    title: await chrome.action.getTitle({}),
  }));

const isAllowed = async (context: BrowserContext, pattern: string) =>
  (await background(context)).evaluate(
    (origin) => chrome.permissions.contains({ origins: [origin] }),
    pattern,
  );

/** Returns the extension's page that this opens, or brings back. */
async function clickToolbar(context: BrowserContext): Promise<Page> {
  const worker = await background(context);
  await worker.evaluate(async () => {
    // Only the browser can click the button; this is what it does then.
    type Clicked = { onClicked: { dispatch: (tab: chrome.tabs.Tab | undefined) => void } };
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    (chrome.action as unknown as Clicked).onClicked.dispatch(tab);
  });
  const isOwnPage = (page: Page) => page.url().includes(settings.extension.connectionPage);
  await eventually(() => expect(context.pages().some((page) => isOwnPage(page))).toBe(true));
  const page = context.pages().find((candidate) => isOwnPage(candidate));
  if (page == null) throw new Error("The page is open");
  return page;
}

test("from the web app, one confirmation connects the extension and leads back", async () => {
  const context = await openBareBrowser();
  await allowLocalServers(context);
  await installExtension(context);
  const app = await context.newPage();
  await app.goto(server.url);
  expect(await readVersion(app)).toBeUndefined();

  await app.getByRole("link", { name: "Připojit rozšíření" }).click();
  await app.getByText(server.url, { exact: true }).waitFor();
  // The page alone changes nothing.
  expect(await readServer(context)).toBeUndefined();
  await app.getByRole("button", { name: "Připojit", exact: true }).click();
  await app.getByRole("link", { name: "Otevřít Tl;Af" }).click();

  await app.waitForURL(`${server.url}/`);
  await eventually(async () => expect(await readVersion(app)).toBe(settings.extension.version));
  expect(sent(/\/me$/u)[0]?.cookie).toBe(COOKIE);

  // Another program on the same computer: the same host, another port.
  const other = `http://localhost:1`;
  await context.route(`${other}/**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Something else</title>" }),
  );
  await app.goto(other);
  await app.waitForTimeout(300);
  expect(await readVersion(app)).toBeUndefined();
});

test("a new extension opens its page, where an address can be typed; refused access is explained", async () => {
  const context = await openBareBrowser();
  const opened = context.waitForEvent("page");
  await installExtension(context);
  const page = await opened;
  const { bar } = await openCall(context);
  await bar.waitFor("není připojené k serveru");
  expect(await readToolbar(context)).toMatchObject({ badge: "!" });

  await page.getByLabel("Adresa serveru").fill("ftp://server");
  await page.keyboard.press("Enter");
  await page.getByRole("alert").getByText("Tohle není adresa serveru").waitFor();
  await page.getByLabel("Adresa serveru").fill(`${new URL(server.url).host}/meetings`);
  await page.keyboard.press("Enter");
  await page.getByText(server.url, { exact: true }).waitFor();
  // People say no to the browser.
  await page.evaluate(() => {
    chrome.permissions.request = () => Promise.resolve(false);
  });
  await page.keyboard.press("Enter");
  await page.getByRole("alert").getByText("Prohlížeč přístup k serveru nepovolil").waitFor();
  expect(await readServer(context)).toBeUndefined();
});

test("an address without Tl;Af is refused, and the access to it is given back", async () => {
  const context = await openBareBrowser();
  const answers = [
    [{ status: 200, html: "<h1>Router</h1>" }, "něco jiného než Tl;Af"],
    [{ status: 200, json: { status: "ok" } }, "něco jiného než Tl;Af"],
    [{ status: 502 }, "Server neodpovídá"],
    // Leads to a real one, but not to the one people have confirmed.
    [{ status: 307, location: server.otherUrl }, "Server neodpovídá"],
  ] as const;
  for (const [answer, words] of answers) {
    server.intercept = (_path, origin) => (origin === server.url ? answer : null);
    await allowLocalServers(context);
    await installExtension(context);
    const page = await context.newPage();
    await page.goto(connectionUrl(server.url));
    await page.getByRole("button", { name: "Připojit", exact: true }).click();
    await page.getByRole("alert").getByText(words).waitFor();
  }
  expect(await readServer(context)).toBeUndefined();
  expect(await isAllowed(context, SERVER_PATTERN)).toBe(false);
});

test("an unencrypted connection to another computer needs an informed yes", async () => {
  const context = await openBrowser();
  const page = await context.newPage();
  await page.goto(connectionUrl("http://192.168.1.5:3300"));
  await page.getByText("není šifrované").waitFor();
  await page.getByText(server.url).waitFor();
  expect(await page.getByRole("button").allTextContents()).toEqual([
    "Připojit bez šifrování",
    "Zadat jinou adresu",
    "Zrušit",
  ]);
  await page.getByRole("button", { name: "Zadat jinou adresu" }).click();
  await page.getByRole("button", { name: "Zrušit" }).click();
  await page.getByText("Rozšíření je připojené").waitFor();
  expect(await readServer(context)).toBe(server.url);
});

test("no website can put the page that connects into a frame", async () => {
  const context = await openBrowser();
  const app = await context.newPage();
  await app.goto(server.url);
  await app.evaluate((url) => {
    const frame = document.createElement("iframe");
    frame.src = url;
    document.body.append(frame);
  }, connectionUrl(server.otherUrl));
  await app.waitForTimeout(500);
  expect(app.frames().map((frame) => frame.url())).not.toContain(connectionUrl(server.otherUrl));
});

test("a recording stays with its server when the extension moves to another one", async () => {
  const context = await openBrowser();
  const { bar, meet } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  // The first server goes down in the middle, and people move on to the next.
  server.intercept = (_path, origin) => (origin === server.url ? { status: 502 } : null);
  await connect(context, server.otherUrl);
  await bar.waitFor("Server neodpovídá. Nahrávám dál");
  await meet.close();

  // It does not hold up what is recorded on the new one.
  const next = await recordCall(context, "https://meet.google.com/xyz-uvwx-rst");
  await next.meet.waitForTimeout(6000);
  await next.meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(finished()[0]?.url.origin).toBe(server.otherUrl);

  const page = await clickToolbar(context);
  await page.getByText("Nahrávky pro jiný server").waitFor();
  await page.getByText(server.url, { exact: true }).waitFor();
  expect(await isAllowed(context, SERVER_PATTERN)).toBe(true);

  server.intercept = () => null;
  await eventually(() => expect(finished()).toHaveLength(2));
  const isOld = ({ url }: { url: URL }) => url.pathname.startsWith(`/api/takes/${takeOf(0)}/`);
  const old = server.requests.filter((request) => isOld(request));
  expect(new Set(old.map(({ url }) => url.origin))).toEqual(new Set([server.url]));
  const paths = uploads()
    .filter((upload) => isOld(upload))
    .map(({ url }) => url.pathname);
  expect(paths).toEqual(unbroken().slice(0, paths.length));
  expect(paths.length).toBeGreaterThanOrEqual(2);
  await page.getByText("Nahrávky pro jiný server").waitFor({ state: "detached" });

  // Each server is asked for the notes of its own meeting, and then no longer needed.
  Object.assign(server.meeting, { status: "ready", hasNotes: true });
  await ring(context, "check-notes");
  const worker = await background(context);
  await eventually(async () =>
    expect(Object.keys(await worker.evaluate(() => chrome.notifications.getAll())).sort()).toEqual([
      `${server.otherUrl}/meetings/m2`,
      `${server.url}/meetings/m1`,
    ]),
  );
  await eventually(async () => expect(await isAllowed(context, SERVER_PATTERN)).toBe(false));
});

test("what waits for a server that is gone can be given up", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  server.intercept = (_path, origin) => (origin === server.url ? { status: 502 } : null);
  await meet.close();
  const page = await connect(context, server.otherUrl);
  await page.getByRole("button", { name: "Zahodit" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Zahodit" }).click();
  await page.getByText("Nahrávky pro jiný server").waitFor({ state: "detached" });
  await eventually(async () =>
    expect(await readToolbar(context)).toEqual({ badge: "", title: "Otevřít Tl;Af" }),
  );
  expect(await isAllowed(context, SERVER_PATTERN)).toBe(false);
});

test("access withdrawn in the browser's settings is pointed out, and nothing is lost", async () => {
  const context = await openBrowser();
  const { bar, meet } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await allowOnly(context, MEET_PATTERN);
  await bar.waitFor("Rozšíření ztratilo přístup k serveru");
  await bar.waitFor("Povolit");
  const page = await clickToolbar(context);
  await page.getByRole("button", { name: "Povolit přístup" }).waitFor();

  await allowOnly(context, MEET_PATTERN, SERVER_PATTERN);
  await eventually(async () => expect((await bar.read()).text).not.toContain("ztratilo"));
  await page.getByRole("link", { name: "Otevřít Tl;Af" }).waitFor();
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
});

test("signed out, down or disconnected, the page and the web app say so", async () => {
  const context = await openBrowser();
  const app = await context.newPage();
  await app.goto(server.url);
  await eventually(async () => expect(await readVersion(app)).toBe(settings.extension.version));
  server.intercept = () => refusal(401, "signed_out");
  const page = await context.newPage();
  await page.goto(connectionUrl(server.url));
  await page.getByRole("link", { name: "Přihlásit se" }).waitFor();
  server.intercept = () => ({ status: 502 });
  await page.reload();
  await page.getByRole("status").getByText("Server teď neodpovídá").waitFor();

  await page.getByRole("button", { name: "Odpojit" }).click();
  await page.getByLabel("Adresa serveru").waitFor();
  await eventually(async () => expect(await readVersion(app)).toBeUndefined());
  expect(await isAllowed(context, SERVER_PATTERN)).toBe(false);
});

test("a click in the toolbar on the web app of another server offers to connect to it", async () => {
  const context = await openBrowser();
  const app = await context.newPage();
  await app.goto(server.otherUrl);
  await app.bringToFront();
  const page = await clickToolbar(context);
  await page.getByText("Nahradí server").waitFor();
  expect(page.url()).toBe(connectionUrl(server.otherUrl));
});
