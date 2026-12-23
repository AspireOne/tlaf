import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import {
  background,
  copyExtension,
  eventually,
  finished,
  installExtension,
  openBareBrowser,
  openBrowser,
  openCall,
  recordCall,
  sent,
  server,
  unbroken,
  uploads,
  useExtension,
} from "./harness.ts";

import type { Page } from "playwright";

useExtension();

const readVersion = (app: Page) =>
  app.evaluate(() => document.documentElement.dataset["tlafExtension"]);

test("when the extension is reloaded during a call, its audio survives and recording can go on", async () => {
  const context = await openBrowser();
  const { bar } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await installExtension(context);

  await bar.press("Pokračovat v nahrávání");
  await bar.waitFor("Ukončit nahrávání");
  expect(finished().map(({ url }) => url.pathname)).toEqual(["/api/takes/7/finish"]);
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

  await installExtension(context, extension);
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

test("only the app's own pages learn that the extension is there", async () => {
  const context = await openBrowser();
  const other = await context.newPage();
  // Another program on the same computer: the same host, another port.
  const url = new URL(server.url);
  url.port = "1234";
  await context.route(`${url.origin}/**`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Something else</title>" }),
  );
  await other.goto(url.href);
  expect(await other.evaluate(() => "tlafExtension" in document.documentElement.dataset)).toBe(
    false,
  );
});

test("the browser stopping the background during a recording loses nothing", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  const worker = await background(context);
  // Its memory is what tells the restarted one from the first.
  await worker.evaluate(() => Object.assign(globalThis, { isFirst: true }));
  const session = await context.newCDPSession(meet);
  await session.send("ServiceWorker.enable");
  await session.send("ServiceWorker.stopAllWorkers");
  await eventually(async () =>
    expect(await worker.evaluate(() => "isFirst" in globalThis)).toBe(false),
  );
  await meet.waitForTimeout(6000);
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
});

/** The background of version 1.0, as far as its saved uploads go. */
const FIRST_BACKGROUND = `
  const opening = indexedDB.open("tlaf", 1);
  opening.onupgradeneeded = () => {
    const uploads = opening.result.createObjectStore("uploads", { autoIncrement: true });
    uploads.add({ type: "finish", takeId: 3 });
  };
  opening.onsuccess = () => { opening.result.close(); globalThis.isSaved = true; };
`;

test("uploads that waited in the first version of the extension are sent after its update", async () => {
  const extension = await copyExtension();
  const current = await readFile(join(extension, "background.js"));
  await writeFile(join(extension, "background.js"), FIRST_BACKGROUND);
  const context = await openBareBrowser();
  await installExtension(context, extension);
  const worker = await background(context);
  await eventually(async () =>
    expect(await worker.evaluate(() => "isSaved" in globalThis)).toBe(true),
  );

  await writeFile(join(extension, "background.js"), current);
  await installExtension(context, extension);
  await eventually(() => expect(sent(/\/takes\/3\/finish$/u)).toHaveLength(1));
});
