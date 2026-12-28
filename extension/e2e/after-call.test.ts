import { expect, test } from "vitest";

import {
  background,
  eventually,
  finished,
  openBrowser,
  recordCall,
  refusal,
  ring,
  sent,
  server,
  starts,
  stopBackground,
  useServer,
} from "./harness.ts";

import type { BrowserContext } from "playwright";

useServer();

const questions = () => sent(/\/api\/meetings\//u);

const meetingUrl = () => `${server.url}/meetings/m1`;
const readNotifications = async (context: BrowserContext) =>
  Object.keys(await (await background(context)).evaluate(() => chrome.notifications.getAll()));

test("after the call the bar follows the notes, and a notification opens them", async () => {
  const context = await openBrowser();
  const { meet, bar } = await recordCall(context);
  await meet.waitForTimeout(1500);
  await bar.press("Ukončit nahrávání");
  await bar.press("Ukončit");
  await bar.waitFor("Připravuji přepis");

  server.meeting.status = "summarizing";
  await ring(context, "check-notes");
  await bar.waitFor("Píšu zápis");
  expect(await readNotifications(context)).toEqual([]);

  Object.assign(server.meeting, { status: "ready", hasNotes: true });
  await ring(context, "check-notes");
  await bar.waitFor("Zápis je hotový");
  await eventually(async () => expect(await readNotifications(context)).toEqual([meetingUrl()]));

  const opened = context.waitForEvent("page");
  await (
    await background(context)
  ).evaluate((url) => {
    // Only the browser can click a notification; this is what it does then.
    const { onClicked } = chrome.notifications as unknown as {
      onClicked: { dispatch: (id: string) => void };
    };
    onClicked.dispatch(url);
  }, meetingUrl());
  expect((await opened).url()).toBe(meetingUrl());
});

test("a recording too short to keep is given up, and the real one can start right away", async () => {
  const context = await openBrowser();
  const { bar } = await recordCall(context);
  server.intercept = (path) =>
    path.endsWith("/finish") ? { status: 200, json: { discarded: true } } : null;
  await bar.press("Ukončit nahrávání");
  await bar.press("Ukončit");
  await bar.waitFor("proto se neuložila");
  await ring(context, "check-notes");
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  expect(questions()).toEqual([]);
});

test("with the tab closed, the notes are only asked for once all audio has arrived", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  server.intercept = (path) => (path.includes("/takes/") ? { status: 502 } : null);
  Object.assign(server.meeting, { status: "failed" });
  await meet.close();
  await ring(context, "check-notes");
  await context.pages()[0]?.waitForTimeout(1000);
  // The server gives up waiting after a while and makes notes of what it has.
  expect(questions()).toEqual([]);

  server.intercept = () => null;
  await eventually(() => expect(finished()).toHaveLength(1));
  await ring(context, "check-notes");
  await eventually(async () => expect(await readNotifications(context)).toEqual([meetingUrl()]));

  // Nothing is left to ask about.
  const asked = questions().length;
  await ring(context, "check-notes");
  await context.pages()[0]?.waitForTimeout(500);
  expect(questions()).toHaveLength(asked);
});

test("a recording left behind by a crash is ended when the browser starts again", async () => {
  const context = await openBrowser();
  const page = await context.newPage();
  await page.goto(server.url);
  // What a crash leaves of a recording that began without the server: its start waits, and nobody
  // said that it ended. The browser itself forgets the session.
  await (
    await background(context)
  ).evaluate(async (url) => {
    const take = { server: url, takeId: 7 };
    const left = { take, meetingId: null, endedAt: null, stage: "transcribing" };
    const call = { meetCode: "abc-defg-hij", title: null, startedAt: Date.now(), userId: 1 };
    await chrome.storage.local.set({ "take:7": left });
    await chrome.storage.session.clear();
    const opening = indexedDB.open("tlaf");
    await new Promise((resolve) => opening.addEventListener("success", resolve));
    const transaction = opening.result.transaction("uploads", "readwrite");
    transaction.objectStore("uploads").add({ type: "start", ...take, ...call });
    await new Promise((resolve) => transaction.addEventListener("complete", resolve));
    opening.result.close();
    // Wakes the next background, as an alarm from before the crash does.
    await chrome.alarms.create(`retry-uploads:${url}`, { when: Date.now() + 3000 });
  }, server.url);
  await stopBackground(context, page);

  await eventually(() => expect(finished()).toHaveLength(1));
  expect(starts()).toMatchObject([{ late: { isOver: true } }]);

  // Its notes are waited for like any others.
  Object.assign(server.meeting, { status: "ready", hasNotes: true });
  await ring(context, "check-notes");
  await eventually(async () => expect(await readNotifications(context)).toEqual([meetingUrl()]));
  const worker = await background(context);
  await eventually(async () =>
    expect(await worker.evaluate(() => chrome.storage.local.get(null))).not.toHaveProperty([
      "take:7",
    ]),
  );
});

test("while another account is signed in, the notes are still waited for", async () => {
  const context = await openBrowser();
  const { meet } = await recordCall(context);
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  let refused = 0;
  server.intercept = (path) => {
    if (!path.includes("/meetings/")) return null;
    refused++;
    return refusal(404, "not_found");
  };
  await ring(context, "check-notes");
  await eventually(() => expect(refused).toBeGreaterThan(0));

  server.intercept = () => null;
  Object.assign(server.meeting, { status: "ready", hasNotes: true });
  await ring(context, "check-notes");

  await eventually(async () => expect(await readNotifications(context)).toEqual([meetingUrl()]));
});
