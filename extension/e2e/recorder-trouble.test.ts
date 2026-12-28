import { expect, test } from "vitest";

import {
  background,
  eventually,
  finished,
  openBrowser,
  openCall,
  recordCall,
  refusal,
  sent,
  server,
  starts,
  unbroken,
  uploads,
  useServer,
} from "./harness.ts";

useServer();

test("a call that ends while its recording is starting leaves no recording running", async () => {
  const { meet, bar } = await openCall(await openBrowser());
  let release = () => {};
  server.hold = new Promise((resolve) => (release = resolve));
  await bar.press("Nahrávat");
  await bar.waitFor("Spouštím");
  await meet.evaluate("history.pushState(null, '', '/xyz-uvwx-rst')");
  await meet.waitForTimeout(1500);
  release();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect((await bar.read()).names).not.toContain("Ukončit nahrávání");
});

test("a start that breaks in the background says so at once, and can be tried again", async () => {
  const context = await openBrowser();
  const { bar } = await openCall(context);
  const worker = await background(context);
  await worker.evaluate(() => {
    const { local } = chrome.storage;
    const get = local.get.bind(local);
    local.get = () => {
      local.get = get;
      return Promise.reject(new Error("The storage is broken"));
    };
  });
  await bar.press("Nahrávat");
  await bar.waitFor("Nahrávání se nepodařilo spustit");
  await bar.press("Zkusit znovu");
  await bar.waitFor("Ukončit nahrávání");
  expect(sent(/\/recordings$/u)).toHaveLength(1);
});

test("deleting the meeting ends its recording, and says so", async () => {
  const { bar } = await recordCall(await openBrowser());
  server.intercept = (path) => (path.includes("/takes/") ? refusal(404, "not_found") : null);
  await bar.waitFor("smazal");
  expect((await bar.read()).names).not.toContain("Ukončit nahrávání");
});

test("a full disk does not stop uploads, and is only a problem while the server is down", async () => {
  const context = await openBrowser();
  const { meet, bar } = await recordCall(context);
  const worker = await background(context);
  await worker.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException("No space", "QuotaExceededError");
    };
  });
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  expect((await bar.read()).text).not.toContain("disk");

  server.intercept = () => ({ status: 502 });
  await bar.waitFor("disk je plný");
  server.intercept = () => null;
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().map(({ url }) => url.pathname)).toEqual(unbroken());
});

test("after the tab is reloaded, the recording waits for a click to go on", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await meet.reload();
  await eventually(() => expect(finished()).toHaveLength(1));
  await bar.waitFor("Nahrávat");
  expect(sent(/\/recordings$/u)).toHaveLength(1);
});

test("the same call is not recorded from two tabs", async () => {
  const context = await openBrowser();
  await recordCall(context);
  const { bar } = await openCall(context);
  await bar.press("Nahrávat");
  await bar.waitFor("v jiné kartě");
  expect(sent(/\/recordings$/u)).toHaveLength(1);
});

test("the same call is not started from two tabs at once", async () => {
  const context = await openBrowser();
  const [first, second] = [await openCall(context), await openCall(context)];
  let release = () => {};
  server.hold = new Promise((resolve) => (release = resolve));
  await first.meet.bringToFront();
  await first.bar.press("Nahrávat");
  await first.bar.waitFor("Spouštím");
  await second.meet.bringToFront();
  await second.bar.press("Nahrávat");
  await second.bar.waitFor("v jiné kartě");
  release();
  await first.bar.waitFor("Ukončit nahrávání");
  expect(new Set(starts().map(({ takeId }) => takeId)).size).toBe(1);
});

test("people who light up without a sound are pointed out", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await meet.evaluate("silenceOthers()");
  await bar.waitFor("Někdo mluví, ale v nahrávce to není slyšet");
  expect((await bar.read()).names).toContain("Obnovit stránku");
});
