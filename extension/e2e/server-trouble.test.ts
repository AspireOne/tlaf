import { expect, test } from "vitest";

import {
  background,
  eventually,
  finished,
  openBrowser,
  openCall,
  recordCall,
  refusal,
  ring,
  sent,
  server,
  unbroken,
  uploads,
  useServer,
} from "./harness.ts";

import type { BrowserContext } from "playwright";

useServer();

const paths = () => uploads().map(({ url }) => url.pathname);
const isUpload = (path: string) => path.includes("/takes/");

const readBadge = async (context: BrowserContext) =>
  (await background(context)).evaluate(() => chrome.action.getBadgeText({}));

test("while the server is down or a proxy answers for it, audio waits, then arrives whole", async () => {
  const context = await openBrowser();
  const { meet, bar } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  expect(await readBadge(context)).toBe("REC");

  server.intercept = () => ({ status: 502 });
  await bar.waitFor("Server neodpovídá. Nahrávám dál");
  // Something on the way says yes to everything. It must not pass for a stored upload.
  server.intercept = () => ({ status: 200, html: "" });
  await meet.waitForTimeout(4000);
  await meet.evaluate("hangUp()");
  await bar.waitFor("odešle se sama");
  await eventually(async () => expect(await readBadge(context)).toBe("!"));

  server.intercept = () => null;
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(uploads().length).toBeGreaterThanOrEqual(3);
  expect(paths()).toEqual(unbroken());
  await bar.waitFor("Připravuji přepis");
  await eventually(async () => expect(await readBadge(context)).toBe(""));
});

test("signed out before and during the recording, people are told, and signing in is enough", async () => {
  const context = await openBrowser();
  const { meet, bar } = await openCall(context);
  server.intercept = () => refusal(401, "signed_out");
  await bar.press("Nahrávat");
  await bar.waitFor("Nejdřív se přihlaste");
  const signIn = context.waitForEvent("page");
  await bar.press("Přihlásit");
  expect((await signIn).url()).toBe(`${server.url}/`);

  server.intercept = () => null;
  await bar.press("Zkusit znovu");
  await bar.waitFor("Ukončit nahrávání");
  server.intercept = () => refusal(401, "signed_out");
  await bar.waitFor("Odhlásili jste se");
  server.intercept = () => null;
  await eventually(async () => expect((await bar.read()).text).not.toContain("Odhlásili"));

  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(paths()).toEqual(unbroken());
});

test("signed out with the tab closed, a notification says once that the recording waits", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  server.intercept = () => refusal(401, "signed_out");
  await meet.close();
  const worker = await background(context);
  const shown = () => worker.evaluate(() => chrome.notifications.getAll());
  await eventually(async () => expect(Object.keys(await shown())).toEqual([`${server.url}/`]));

  await worker.evaluate((url) => chrome.notifications.clear(`${url}/`), server.url);
  let attempts = 0;
  server.intercept = () => {
    attempts++;
    return refusal(401, "signed_out");
  };
  await ring(context, "retry-uploads");
  await eventually(() => expect(attempts).toBeGreaterThan(0));
  await meet.context().pages()[0]?.waitForTimeout(500);
  expect(await shown()).toEqual({});
});

test("a start that is refused says why and can be tried again", async () => {
  const { bar } = await openCall(await openBrowser());
  await bar.waitFor("Nahrávat");
  const reasons = [
    [refusal(409, "already_recording"), "nahrává někdo jiný"],
    [{ status: 200, html: "<h1>Welcome to our Wi-Fi</h1>" }, "neodpovídá"],
    [refusal(500, "internal"), "nepodařilo spustit"],
  ] as const;
  for (const [answer, words] of reasons) {
    server.intercept = () => answer;
    const { names } = await bar.read();
    await bar.press(names.includes("Nahrávat") ? "Nahrávat" : "Zkusit znovu");
    await bar.waitFor(words);
  }
  expect(sent(/\/recordings$/u)).toEqual([]);
  server.intercept = () => null;
  await bar.press("Zkusit znovu");
  await bar.waitFor("Ukončit nahrávání");
});

test("audio waits for the account that recorded it, and then arrives in order", async () => {
  const context = await openBrowser();
  const { meet, bar } = await recordCall(context);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));

  server.intercept = (path) => (isUpload(path) ? refusal(403, "forbidden") : null);
  await bar.waitFor("na účet, který ji pořídil");
  await meet.close();
  await eventually(async () => expect(await readBadge(context)).toBe("!"));
  expect(finished()).toEqual([]);

  // The owner signs in just after the first piece was refused.
  let refusalsLeft = 1;
  server.intercept = () => (refusalsLeft-- > 0 ? refusal(403, "forbidden") : null);
  await eventually(async () => {
    await ring(context, "retry-uploads");
    expect(finished()).toHaveLength(1);
  });
  expect(paths()).toEqual(unbroken());
});
