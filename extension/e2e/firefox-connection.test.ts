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
  isUpdated,
  MEET_URL,
  offerUpdate,
  openConnectedFirefox,
  openFirefox,
  openTab,
  press,
  recordCall,
  stopBackground,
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

test("an update waits until no call and no page of ours is open, even if the background stops", async () => {
  const browser = await openConnectedFirefox();
  const { driver } = browser;
  await recordCall(browser);
  expect(await offerUpdate(browser)).toBe(true);
  await driver.sleep(1000);
  await stopBackground(browser);
  expect(await isUpdated(browser)).toBe(false);

  // Only the alarm knows about it now. On our own page, it can be made to go off right away.
  await driver.close();
  await switchToTab(browser, settings.extension.connectionPage);
  const alarm = "install-update";
  const ringNow = `chrome.alarms.get("${alarm}").then((waiting) => {
    if (waiting != null) return chrome.alarms.create("${alarm}", { when: Date.now() }).then(() => true);
  }).then(arguments[0])`;
  expect(await driver.executeAsyncScript(ringNow)).toBe(true);
  await driver.sleep(2000);
  expect(await isUpdated(browser)).toBe(false);

  for (const handle of await driver.getAllWindowHandles()) {
    await driver.switchTo().window(handle);
    const url = await driver.getCurrentUrl();
    if (url.includes(settings.extension.connectionPage)) await driver.close();
  }
  await expect.poll(() => isUpdated(browser), { timeout: 70_000, interval: 1000 }).toBe(true);
}, 120_000);
