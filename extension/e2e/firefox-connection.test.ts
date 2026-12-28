// What Firefox does its own way. The logic that browsers share is tested in Chromium.
import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import {
  eventually,
  finished,
  sent,
  server,
  starts,
  unbroken,
  uploads,
  useServer,
} from "./fake-server.ts";
import {
  answerPermissionPrompt,
  clickToolbar,
  connect,
  findBar,
  installExtension,
  MEET_URL,
  openConnectedFirefox,
  openFirefox,
  openTab,
  press,
  recordCall,
  switchToTab,
  updateExtension,
  type Browser,
} from "./firefox-harness.ts";

useServer();

const paths = () => uploads().map(({ url }) => url.pathname);
const readVersion = ({ driver }: Browser) =>
  driver.executeScript<string | null>(
    "return document.documentElement.getAttribute('data-tlaf-extension')",
  );

test("a click in the toolbar connects the web app's server, once the browser is allowed to", async () => {
  const browser = await openFirefox();
  const { driver } = browser;
  const app = await driver.getWindowHandle();
  await installExtension(browser);
  await clickToolbar(browser);
  await switchToTab(browser, `?server=${encodeURIComponent(server.url)}`);
  await press(browser, "Připojit");
  await answerPermissionPrompt(browser, "secondaryButton");
  await eventually(async () =>
    expect(await driver.executeScript("return document.body.innerText")).toContain(
      "Prohlížeč přístup k serveru nepovolil",
    ),
  );
  await press(browser, "Připojit");
  await answerPermissionPrompt(browser, "button");

  await driver.switchTo().window(app);
  await eventually(async () => expect(await readVersion(browser)).toBe(settings.extension.version));
});

test("an update during a call ends its recording, and after a reload the next one works", async () => {
  const browser = await openConnectedFirefox();
  const { driver } = browser;
  const { tab, bar } = await recordCall(browser);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await updateExtension(browser, (_path, code) =>
    code.replaceAll(settings.extension.version, "9.8.7"),
  );
  await driver.switchTo().window(tab);
  await bar.waitFor("Nahrávat půjde, až obnovíte stránku");
  expect(await driver.executeScript("return document.querySelectorAll('tlaf-widget').length")).toBe(
    1,
  );
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(paths()).toEqual(unbroken());

  await bar.press("Obnovit stránku");
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  expect(starts()).toHaveLength(2);
});

test("a reload of the same version during a call lets people record again right away", async () => {
  const browser = await openConnectedFirefox();
  const { tab, bar } = await recordCall(browser);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await updateExtension(browser);
  await browser.driver.switchTo().window(tab);
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(starts()).toHaveLength(2);
});

test("the web app opened before the extension learns about it, and tells it who signs in", async () => {
  const browser = await openFirefox();
  const { driver } = browser;
  const app = await driver.getWindowHandle();
  const meet = await openTab(browser, MEET_URL);
  await driver.switchTo().window(app);
  await installExtension(browser);
  await connect(browser);
  await driver.switchTo().window(app);
  await eventually(async () => expect(await readVersion(browser)).toBe(settings.extension.version));
  server.requests = [];
  await driver.executeScript("new BroadcastChannel('account').postMessage(null)");
  await eventually(() => expect(sent(/\/me$/u).length).toBeGreaterThan(0));

  await driver.switchTo().window(meet);
  await findBar(browser).waitFor("Nahrávat půjde, až obnovíte stránku");
});
