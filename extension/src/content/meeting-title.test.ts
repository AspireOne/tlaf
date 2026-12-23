import { expect, test } from "vitest";

import { readMeetingTitle } from "./meeting-title.ts";

test.each([
  ["Meet – Porada týmu", "Porada týmu"],
  ["Meet - Q4: plán – návrh", "Q4: plán – návrh"],
  ["Meet – abc-defg-hij", null],
  ["Google Meet", null],
])("the title %j names the meeting %j", (tabTitle, name) => {
  expect(readMeetingTitle(tabTitle, "abc-defg-hij")).toBe(name);
});

test("an endless title does not keep the call from being recorded", () => {
  const title = readMeetingTitle(`Meet – ${"a".repeat(300)}`, "abc-defg-hij");
  expect(title).toHaveLength(200);
});
