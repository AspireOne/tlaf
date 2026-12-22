import { expect, test } from "vitest";

import { readMeetCode, readMeetingTitle } from "./meeting-info.ts";

test("only the address of a call has a code", () => {
  expect(readMeetCode({ pathname: "/abc-defg-hij" })).toBe("abc-defg-hij");
  expect(readMeetCode({ pathname: "/landing" })).toBeNull();
  expect(readMeetCode({ pathname: "/abc-defg-hij/extra" })).toBeNull();
});

test.each([
  ["Meet – Porada týmu", "Porada týmu"],
  ["Meet - Q4: plán – návrh", "Q4: plán – návrh"],
  ["Meet – abc-defg-hij", null],
  ["Google Meet", null],
])("the title %j names the meeting %j", (tabTitle, name) => {
  expect(readMeetingTitle(tabTitle, "abc-defg-hij")).toBe(name);
});
