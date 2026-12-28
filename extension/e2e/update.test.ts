import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import {
  allowLocalServers,
  background,
  connect,
  copyExtension,
  eventually,
  finished,
  installExtension,
  openBareBrowser,
  openBrowser,
  openCall,
  recordCall,
  ring,
  sent,
  server,
  stopBackground,
  takeOf,
  unbroken,
  uploads,
  useServer,
} from "./harness.ts";

import type { Page } from "playwright";

useServer();

const readVersion = (app: Page) =>
  app.evaluate(() => document.documentElement.dataset["tlafExtension"]);

test("when the extension is reloaded during a call, its audio survives and recording can go on", async () => {
  const context = await openBrowser();
  const { bar } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await installExtension(context);

  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  expect(finished().map(({ url }) => url.pathname)).toEqual([`/api/takes/${takeOf(0)}/finish`]);
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
  expect(sent(/\/recordings$/u)).toHaveLength(2);
  // The old copy of the script is not taken for a second recorder.
  await bar.press("Ukončit nahrávání");
  await bar.press("Ukončit");
  const worker = await background(context);
  await eventually(async () =>
    expect(await worker.evaluate(() => chrome.action.getBadgeText({}))).toBe(""),
  );
});

test("pages opened before the extension or its update learn about it, and calls ask for a reload", async () => {
  const context = await openBareBrowser();
  const extension = await copyExtension();
  const [, app] = context.pages();
  if (app == null) throw new Error("The app is open");
  const { meet, bar } = await openCall(context);

  await allowLocalServers(context);
  await installExtension(context, extension);
  await connect(context);
  await eventually(async () => expect(await readVersion(app)).toBe(settings.extension.version));
  await bar.waitFor("Nahrávat půjde, až obnovíte stránku");
  await bar.press("Obnovit stránku");
  await bar.waitFor("Sbalit lištu Tl;Af | Nahrávat");

  for (const file of ["manifest.json", "content.js", "page.js", "app.js"]) {
    const code = await readFile(join(extension, file), "utf8");
    await writeFile(join(extension, file), code.replaceAll(settings.extension.version, "9.8.7"));
  }
  await installExtension(context, extension);
  await eventually(async () => expect(await readVersion(app)).toBe("9.8.7"));
  await bar.waitFor("Nahrávat půjde, až obnovíte stránku");
  expect(await meet.locator("tlaf-widget").count()).toBe(1);
});

test("the browser stopping the background during a recording loses nothing", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await stopBackground(context, meet);
  await meet.waitForTimeout(6000);
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
});

test("nothing is lost when the background stops while the disk is full and the server down", async () => {
  const context = await openBrowser();
  const { meet, bar } = await recordCall(context);
  await (
    await background(context)
  ).evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException("No space", "QuotaExceededError");
    };
  });
  server.intercept = () => ({ status: 502 });
  await bar.waitFor("disk je plný");
  await stopBackground(context, meet);
  server.intercept = () => null;
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
});

test("an update waits until the call's tab is closed", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  const worker = await background(context);
  const waiting = () =>
    worker.evaluate(async () => (await chrome.alarms.get("install-update")) != null);
  // Only the store can bring a real one; this is what the browser does then.
  await worker.evaluate(() => {
    chrome.runtime.reload = () => Object.assign(globalThis, { isUpdated: true });
    type Offered = { dispatch: (details: { version: string }) => void };
    (chrome.runtime.onUpdateAvailable as unknown as Offered).dispatch({ version: "9.8.7" });
  });
  const isUpdated = () => worker.evaluate(() => "isUpdated" in globalThis);
  await eventually(async () => expect(await waiting()).toBe(true));
  await ring(context, "install-update");
  await meet.waitForTimeout(1000);
  expect(await isUpdated()).toBe(false);

  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  await ring(context, "install-update");
  await eventually(async () => expect(await isUpdated()).toBe(true));
  expect(await waiting()).toBe(false);
});
