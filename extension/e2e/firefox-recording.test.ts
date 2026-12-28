// What Firefox does its own way. The logic that browsers share is tested in Chromium.
import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import {
  COOKIE,
  eventually,
  finished,
  sent,
  server,
  starts,
  takeOf,
  unbroken,
  uploads,
  useServer,
} from "./fake-server.ts";
import { openConnectedFirefox, recordCall, stopBackground } from "./firefox-harness.ts";

useServer();

const paths = () => uploads().map(({ url }) => url.pathname);

test("records what the call plays and who lit up, and ends when the tab closes", async () => {
  const browser = await openConnectedFirefox();
  await recordCall(browser);
  await browser.driver.executeScript("switchMicrophone(1000)");
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(3));
  await browser.driver.close();
  await eventually(() => expect(finished()).toHaveLength(1));

  expect(sent(/\/recordings$/u)[0]?.cookie).toBe(COOKIE);
  expect(starts()).toEqual([
    { takeId: takeOf(0), meetCode: "abc-defg-hij", title: "Porada týmu", late: null },
  ]);
  expect(paths()).toEqual(unbroken());
  expect(wavesPerSecond("remote-0")).toBeCloseTo(220, -1);
  expect(wavesPerSecond("mic") / 1000).toBeCloseTo(1, 1);
  const activity = sent(/\/activity$/u)
    .map(({ body }) => String(body))
    .join();
  expect(activity).toContain("Anna Nová");
  expect(activity).toContain("Boris Malý");
});

test("closing the tab loses nothing, not even of a recording shorter than one upload", async () => {
  const browser = await openConnectedFirefox();
  await recordCall(browser);
  await browser.driver.sleep(3000);
  expect(uploads()).toEqual([]);
  await browser.driver.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(recordedMs()).toBeGreaterThan(2500);
});

test("a closing tab that cuts off the handing over of audio loses nothing", async () => {
  // Firefox cancels whatever script runs at that moment. To the page, it looks like this.
  const cutOffOnce =
    "if (!window.wasCutOff) { window.wasCutOff = true; throw new Error('Cut off'); }";
  const browser = await openConnectedFirefox((path, code) =>
    path === "content.js"
      ? code.replace(/function samplesToBase64\(samples\) \{/u, (start) => start + cutOffOnce)
      : code,
  );
  await recordCall(browser);
  await browser.driver.executeScript("switchMicrophone(1000)");
  await browser.driver.sleep(3000);
  await browser.driver.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(paths()).toEqual(unbroken());
  expect(recordedMs()).toBeGreaterThan(2500);
  expect(piecesOf("mic")).toHaveLength(1);
});

test("the browser stopping the background during a recording loses nothing", async () => {
  const browser = await openConnectedFirefox();
  await recordCall(browser);
  await eventually(() => expect(uploads().length).toBeGreaterThanOrEqual(1));
  // Once while the server is up, and once while everything has to wait on the disk.
  expect(await stopBackground(browser)).toBe("stopped");
  await browser.driver.sleep(3000);
  server.intercept = () => ({ status: 502 });
  await browser.driver.sleep(6000);
  await stopBackground(browser);
  server.intercept = () => null;
  await browser.driver.sleep(3000);
  expect(finished()).toEqual([]);
  await browser.driver.close();
  await eventually(() => expect(finished()).toHaveLength(1));
  expect(starts()).toHaveLength(1);
  expect(paths()).toEqual(unbroken());
  expect(recordedMs()).toBeGreaterThan(12_000);
});

test("a recording made without the server arrives whole, with the tab long closed", async () => {
  const browser = await openConnectedFirefox();
  server.intercept = () => ({ status: 502 });
  const { bar } = await recordCall(browser);
  await bar.waitFor("Server neodpovídá. Nahrávám dál");
  await browser.driver.sleep(4000);
  await browser.driver.close();
  await browser.driver.switchTo().window((await browser.driver.getAllWindowHandles())[0] ?? "");
  await browser.driver.sleep(1000);
  await stopBackground(browser);
  server.intercept = () => null;
  // The alarm wakes the background up.
  await expect.poll(() => finished().length, { timeout: 45_000 }).toBe(1);
  expect(starts()).toMatchObject([{ late: { isOver: true, userId: 1 } }]);
  expect(paths()).toEqual(unbroken());
  expect(recordedMs()).toBeGreaterThan(3500);
}, 90_000);

const piecesOf = (channel: string) =>
  uploads().filter(({ url }) => url.searchParams.get("channel") === channel);

/** How much was recorded of the voice that never pauses. Fails when a part is missing or double. */
function recordedMs(): number {
  let endMs = Number(piecesOf("remote-0")[0]?.url.searchParams.get("startMs"));
  for (const { url, body } of piecesOf("remote-0")) {
    expect(Math.abs(Number(url.searchParams.get("startMs")) - endMs)).toBeLessThanOrEqual(1);
    endMs = Number(url.searchParams.get("startMs")) + body.length / 32;
  }
  return endMs;
}

/** Counted by how often the sound crosses zero. */
function wavesPerSecond(channel: string): number {
  const pcm = Buffer.concat(piecesOf(channel).map(({ body }) => body));
  const samples = new Int16Array(new Uint8Array(pcm).buffer);
  const crossings = samples.filter((sample, i) => sample >= 0 !== (samples[i - 1] ?? 0) >= 0);
  return crossings.length / 2 / (samples.length / settings.recording.sampleRate);
}
