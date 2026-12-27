import { expect, test } from "vitest";

import { finished, MEET_URL, openBrowser, openCall, recordCall, useServer } from "./harness.ts";

useServer();

test("one accidental click, or a double click, does not end a recording", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await bar.press("Ukončit nahrávání", { clickCount: 2 });
  await meet.waitForTimeout(300);
  // Whoever clicks on, clicks where the stop button was.
  await bar.press("Ukončit nahrávání");
  await meet.waitForTimeout(600);
  await meet.mouse.down();
  await meet.mouse.up();
  await bar.waitFor("Ukončit nahrávání");
  expect(finished()).toEqual([]);

  await bar.press("Ukončit nahrávání");
  await bar.press("Ukončit");
  await bar.waitFor("Připravuji přepis");
  // The call goes on, and so can its recording.
  await bar.press("Zavřít");
  await bar.waitFor("Pokračovat v nahrávání");
});

test("once the call is over, one click ends the recording, even if the bar was just asking", async () => {
  const { meet, bar } = await recordCall(await openBrowser());
  await bar.press("Ukončit nahrávání");
  await bar.waitFor("Nahrávat dál");
  await meet.evaluate("hangUp()");
  await bar.waitFor("Hovor skončil");
  await bar.press("Ukončit nahrávání");
  await expect.poll(() => finished(), { timeout: 2000 }).toHaveLength(1);
});

test("the keyboard alone records, stays on the bar, and ends", async () => {
  const { meet, bar } = await openCall(await openBrowser());
  await bar.waitFor("Nahrávat");
  const focusOn = async (name: string) => {
    for (let i = 0; i < 5 && (await bar.read()).focused !== name; i++) {
      await meet.keyboard.press("Tab");
    }
    expect((await bar.read()).focused).toBe(name);
  };
  await focusOn("Nahrávat");
  await meet.keyboard.press("Enter");
  await bar.waitFor("Ukončit nahrávání");
  await focusOn("Ukončit nahrávání");
  await meet.keyboard.press("Enter");
  // The answer that changes nothing is the one Enter gives first.
  expect((await bar.read()).focused).toBe("Nahrávat dál");
  await meet.keyboard.press("Escape");
  expect((await bar.read()).focused).toBe("Ukončit nahrávání");
  await meet.keyboard.press("Enter");
  await focusOn("Ukončit");
  await meet.keyboard.press("Enter");
  await bar.waitFor("Připravuji přepis");
});

test("the bar stays where people drag it and tucked as they left it, in the next call too", async () => {
  const context = await openBrowser();
  const { meet, bar } = await openCall(context);
  const { width = 0 } = meet.viewportSize() ?? {};
  const place = async (page = meet) => {
    const box = await page.locator("tlaf-widget").boundingBox();
    if (box == null) throw new Error("The bar is not visible");
    return box;
  };
  await bar.waitFor("Sbalit lištu");
  const [x, y] = await bar.centerOf("Sbalit lištu Tl;Af");
  await meet.mouse.move(x, y);
  await meet.mouse.down();
  await meet.mouse.move(width - 200, 200, { steps: 5 });
  await meet.mouse.up();
  const moved = await place();
  expect(moved.x + moved.width).toBeGreaterThan(width - 30);
  expect(moved.y).toBeLessThan(30);
  // Dragging it by its handle is not a click on the handle.
  await bar.waitFor("Nahrávat");

  await bar.press("Sbalit lištu Tl;Af");
  expect((await bar.read()).names).toEqual(["Rozbalit lištu Tl;Af"]);

  const next = await openCall(context, MEET_URL.replace("abc", "xyz"));
  await next.bar.waitFor("Rozbalit lištu");
  expect((await place(next.meet)).y).toBeLessThan(30);
  await next.bar.press("Rozbalit lištu Tl;Af");
  await next.bar.waitFor("Nahrávat");
});

test("with animations, the bar goes with the call and comes back with the next one", async () => {
  const { meet, bar } = await openCall(await openBrowser({ reducedMotion: "no-preference" }));
  await bar.waitFor("Nahrávat");
  await meet.evaluate("hangUp()");
  await expect.poll(() => bar.isVisible(), { timeout: 15_000 }).toBe(false);
  await meet.evaluate("join()");
  await expect.poll(() => bar.isVisible(), { timeout: 15_000 }).toBe(true);
  await bar.press("Nahrávat");
  await bar.waitFor("Ukončit nahrávání");
});
