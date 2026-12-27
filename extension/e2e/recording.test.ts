import { expect, test } from "vitest";

import {
  COOKIE,
  eventually,
  finished,
  MEET_URL,
  openBrowser,
  recordCall,
  sent,
  server,
  starts,
  takeOf,
  unbroken,
  uploads,
  useServer,
} from "./harness.ts";

import type { Activity } from "#/shared/messages.ts";

useServer();

const paths = () => uploads().map(({ url }) => url.pathname);
const channelOf = ({ url }: { url: URL }) => url.searchParams.get("channel");

test("records what the call plays and who lit up, and ends when the tab closes", async () => {
  const { meet } = await recordCall(await openBrowser());
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(2));
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));

  expect(sent(/\/recordings$/u)[0]?.cookie).toBe(COOKIE);
  expect(starts()).toEqual([
    { takeId: takeOf(0), meetCode: "abc-defg-hij", title: "Porada týmu", late: null },
  ]);
  // Unbroken sound: pieces follow each other exactly, and the silent microphone is left out.
  expect(new Set(uploads().map((upload) => channelOf(upload)))).toEqual(new Set(["remote-0"]));
  expect(paths()).toEqual(unbroken());
  const [first, second] = uploads();
  if (first == null || second == null) throw new Error("There are two uploads");
  const gapMs =
    Number(second.url.searchParams.get("startMs")) -
    Number(first.url.searchParams.get("startMs")) -
    first.body.length / 32;
  expect(Math.abs(gapMs)).toBeLessThanOrEqual(1);
  expect(crossingsPerSecond(second.body)).toBeCloseTo(440, -1);

  const activity = sent(/\/activity$/u).map(({ body }) => JSON.parse(String(body)) as Activity);
  expect(activity.flatMap(({ participants }) => participants)).toEqual([
    { deviceId: "spaces/x/devices/1", name: "Anna Nová" },
    { deviceId: "spaces/x/devices/2", name: "Boris Malý" },
  ]);
  expect(new Set(activity.flatMap(({ speaking }) => speaking).map((s) => s.deviceId))).toEqual(
    new Set(["spaces/x/devices/1", "spaces/x/devices/2"]),
  );
  expect(finished()).toEqual([server.requests.at(-1)]);
});

test("closing the tab loses nothing, not even of a recording shorter than one upload", async () => {
  const { meet } = await recordCall(await openBrowser());
  await meet.waitForTimeout(3000);
  expect(uploads()).toEqual([]);

  await meet.close({ runBeforeUnload: false });
  await eventually(() => expect(finished()).toHaveLength(1));

  const [only] = uploads();
  if (only == null) throw new Error("The last seconds were lost");
  expect(only.body.length / 32).toBeGreaterThan(2500);
});

test("a call that vanishes is pointed out at once; its recording ends only if it stays away", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await meet.evaluate("hangUp()");
  await bar.waitFor("Hovor skončil");
  await meet.evaluate("join()");
  await expect.poll(async () => (await bar.read()).text).not.toContain("Hovor skončil");
  await bar.waitFor("Ukončit nahrávání");
  expect(finished()).toEqual([]);

  await meet.evaluate("hangUp()");
  await bar.waitFor("5\u00A0s.");
  await bar.waitFor("2\u00A0s.");
  await bar.waitFor("Připravuji přepis");
  expect(finished()).toHaveLength(1);
});

test("closing the tab right after hanging up or stopping loses nothing either", async () => {
  const context = await openBrowser();
  type Call = Awaited<ReturnType<typeof recordCall>>;
  const recordedMs = async (code: string, end: (call: Call) => Promise<void>) => {
    server.requests = [];
    const call = await recordCall(context, MEET_URL.replace("abc", code));
    await call.meet.waitForTimeout(3000);
    await end(call);
    await call.meet.close({ runBeforeUnload: false });
    await eventually(() => expect(finished()).toHaveLength(1));
    return uploads().reduce((sum, { body }) => sum + body.length / 32, 0);
  };
  expect(
    await recordedMs("abc", async ({ meet }) => {
      await meet.evaluate("hangUp()");
    }),
  ).toBeGreaterThan(2500);
  expect(
    await recordedMs("xyz", async ({ bar }) => {
      await bar.press("Ukončit nahrávání");
      await bar.press("Ukončit");
    }),
  ).toBeGreaterThan(2500);
});

test("the first moment of a new output is not lost", async () => {
  const { meet } = await recordCall(await openBrowser());
  // Each is over before a slow search would find it.
  for (let i = 0; i < 4; i++) await meet.evaluate("sayBriefly(400)");
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  const channels = new Set(uploads().map((upload) => channelOf(upload)));
  expect(channels).toEqual(new Set([0, 1, 2, 3, 4].map((index) => `remote-${index}`)));
});

test("a microphone switched or unplugged during the call is followed", async () => {
  const { meet } = await recordCall(await openBrowser());
  await meet.evaluate("switchMicrophone(500)");
  await meet.waitForTimeout(2500);
  await meet.evaluate("switchMicrophone(null)");
  await meet.waitForTimeout(1500);
  await meet.evaluate("switchMicrophone(1000)");
  await meet.waitForTimeout(2500);
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(1));

  // Without the click that the unplugging makes.
  const isSpeech = ({ body }: { body: Buffer }) => body.length / 32 > 1500;
  const microphone = uploads().filter((u) => channelOf(u) === "mic" && isSpeech(u));
  expect(microphone.map(({ body }) => Math.round(crossingsPerSecond(body) / 1000))).toEqual([1, 2]);
});

test("another call in the same tab is another meeting", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await meet.evaluate("history.pushState(null, '', '/xyz-uvwx-rst')");
  // The first recording ends by itself, and the next waits for a click, as every call does.
  await eventually(() =>
    expect(finished().map(({ url }) => url.pathname)).toEqual([`/api/takes/${takeOf(0)}/finish`]),
  );
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");

  expect(starts()).toMatchObject([{ meetCode: "abc-defg-hij" }, { meetCode: "xyz-uvwx-rst" }]);
  await meet.close();
  await eventually(() => expect(finished()).toHaveLength(2));
});

/** How often the sound crosses zero: twice per wave. */
function crossingsPerSecond(pcm: Buffer): number {
  const samples = new Int16Array(new Uint8Array(pcm).buffer);
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i] ?? 0) >= 0 !== (samples[i - 1] ?? 0) >= 0) crossings++;
  }
  return crossings / (samples.length / 16_000);
}
