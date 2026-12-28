import { settings } from "@tlaf/settings";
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
  server,
  starts,
  stopBackground,
  takeOf,
  unbroken,
  uploads,
  USER,
  useServer,
} from "./harness.ts";

useServer();

const paths = () => uploads().map(({ url }) => url.pathname);
/** What the server was sent for the recordings, without repeating the kind that repeats. */
const order = () =>
  server.requests
    .map(({ url }) => /(?<kind>recordings|audio|activity|finish)(?:\/\d+)?$/u.exec(url.pathname))
    .flatMap((match) => match?.groups?.["kind"] ?? [])
    .map((kind) => (kind === "activity" ? "audio" : kind))
    .filter((kind, index, kinds) => kind !== kinds[index - 1]);

test("a call begun while the server is down is recorded, and arrives whole once it is back", async () => {
  const context = await openBrowser();
  // Also what a hotel's sign-in page does to every address.
  server.intercept = () => ({ status: 200, html: "<h1>Welcome to our Wi-Fi</h1>" });
  const { meet, bar } = await recordCall(context);
  await bar.waitFor("Server neodpovídá. Nahrávám dál, zvuk se ukládá v prohlížeči");
  await meet.waitForTimeout(6000);
  expect((await bar.read()).text).toContain("Server neodpovídá");
  // A proxy may answer with JSON, which must not pass for the server taking the start.
  let asked = 0;
  server.intercept = (path) => {
    if (path === "/api/recordings") asked++;
    return { status: 200, json: { status: "starting" } };
  };
  await eventually(() => expect(asked).toBeGreaterThan(0));

  server.intercept = () => null;
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  await eventually(async () => expect((await bar.read()).text).not.toContain("neodpovídá"));
  const [start] = starts();
  expect(start).toMatchObject({ meetCode: "abc-defg-hij", late: { isOver: false, userId: 1 } });
  expect(start?.late?.ageMs).toBeGreaterThan(6000);

  await bar.press("Ukončit nahrávání");
  await bar.press("Ukončit");
  await bar.waitFor("Připravuji přepis");
  const opened = context.waitForEvent("page");
  await bar.press("Otevřít");
  expect((await opened).url()).toBe(`${server.url}/meetings/m1`);
  expect(order()).toEqual(["recordings", "audio", "finish"]);
  expect(paths()).toEqual(unbroken());
});

test("it survives a reload, a closed tab and a stopped background, for the account that made it", async () => {
  const context = await openBrowser();
  server.intercept = () => ({ status: 502 });
  const { meet, bar } = await recordCall(context);
  await meet.waitForTimeout(2000);
  await meet.reload();
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
  await meet.waitForTimeout(2000);
  await stopBackground(context, meet);
  await meet.close();

  // Somebody else is signed in when the server is back.
  let refused = 0;
  server.intercept = () => {
    refused++;
    return refusal(403, "forbidden");
  };
  await ring(context, "retry-uploads");
  await eventually(() => expect(refused).toBeGreaterThan(0));
  // It waits for longer than people wait for notes.
  await (
    await background(context)
  ).evaluate(
    async (waitedMs) => {
      const stored = await chrome.storage.local.get<Record<string, { endedAt?: number }>>(null);
      for (const [key, value] of Object.entries(stored)) {
        if (value.endedAt == null) continue;
        await chrome.storage.local.set({ [key]: { ...value, endedAt: value.endedAt - waitedMs } });
      }
    },
    (settings.extension.awaitNotesDays + 1) * 86_400_000,
  );
  await ring(context, "check-notes");
  await context.pages()[0]?.waitForTimeout(1000);
  server.intercept = () => null;
  await eventually(async () => {
    await ring(context, "retry-uploads");
    expect(finished()).toHaveLength(2);
  });

  expect(order()).toEqual(["recordings", "audio", "finish", "recordings", "audio", "finish"]);
  expect(starts()).toMatchObject([
    { late: { isOver: true, userId: 1 } },
    { late: { isOver: true, userId: 1 } },
  ]);
  expect(finished().map(({ url }) => url.pathname)).toEqual(
    [0, 1].map((index) => `/api/takes/${takeOf(index)}/finish`),
  );
  Object.assign(server.meeting, { status: "ready", hasNotes: true });
  await ring(context, "check-notes");
  const worker = await background(context);
  await eventually(async () =>
    expect(Object.keys(await worker.evaluate(() => chrome.notifications.getAll()))).toContain(
      `${server.url}/meetings/m2`,
    ),
  );
});

test("without the server, only a known account records, and the web app says whose it is", async () => {
  const context = await openBrowser();
  const { bar } = await openCall(context);
  const app = await context.newPage();
  await app.goto(server.url);
  const readAccount = async () =>
    (await background(context)).evaluate(async () => {
      const { account } = await chrome.storage.local.get<{ account?: { userId: number } }>();
      return account?.userId;
    });

  await eventually(async () => expect(await readAccount()).toBe(1));
  // Somebody signs out or in, and the server is gone before it can say who it is now.
  server.intercept = () => ({ status: 502 });
  await app.evaluate(() => new BroadcastChannel("account").postMessage(null));
  await eventually(async () => expect(await readAccount()).toBeUndefined());
  await bar.press("Nahrávat");
  await bar.waitFor("neví, komu by nahrávka patřila");

  // Somebody else signs in, which ends with a page of the app.
  server.intercept = (path) =>
    path === "/api/me" ? { status: 200, json: { ...USER, id: 2 } } : null;
  await app.reload();
  await eventually(async () => expect(await readAccount()).toBe(2));
  // A session that ran out is noticed by whatever asks first.
  server.intercept = (path) => (path === "/api/recordings" ? refusal(401, "signed_out") : null);
  await bar.press("Zkusit znovu");
  await bar.waitFor("Nejdřív se přihlaste");
  expect(await readAccount()).toBeUndefined();

  server.intercept = (path) =>
    path === "/api/me" ? { status: 200, json: { ...USER, id: 2 } } : null;
  await app.reload();
  await eventually(async () => expect(await readAccount()).toBe(2));
  server.intercept = () => ({ status: 502 });
  await bar.press("Zkusit znovu");
  await bar.waitFor("Ukončit nahrávání");
  server.intercept = () => null;
  await eventually(() => expect(starts()).toMatchObject([{ late: { userId: 2 } }]));
});

test("a server that hangs delays the start only a little, and hears of one recording", async () => {
  const { meet, bar } = await openCall(await openBrowser());
  let release = () => {};
  server.hold = new Promise((resolve) => (release = resolve));
  await bar.press("Nahrávat");
  const pressedAt = Date.now();
  await bar.waitFor("Ukončit nahrávání");
  expect(Date.now() - pressedAt).toBeLessThan((settings.recording.startAnswerSeconds + 2) * 1000);
  await bar.waitFor("Server neodpovídá");
  await meet.waitForTimeout(4000);
  // It takes up everything it was ever asked, also what nobody waits for anymore.
  release();
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));

  // What waited with the server says that the recording has just begun. The last one knows better.
  expect(starts().at(-1)?.late?.ageMs).toBeGreaterThan(3000);
  expect(new Set(starts().map(({ takeId }) => takeId)).size).toBe(1);
  expect(paths()).toEqual(unbroken());
});
