import { expect, test } from "vitest";

import { toWeeks } from "./weeks";

const HOUR = 3_600_000;
const at = (year: number, month: number, day: number, hour: number) =>
  new Date(year, month - 1, day, hour).toISOString();

test("a week runs from Monday to Sunday, also across the change to summer time", () => {
  // The clocks change on Sunday 29 March 2026.
  const now = new Date(2026, 3, 1, 12);
  const meetings = [
    { startedAt: at(2026, 3, 22, 23), durationMs: HOUR }, // Sunday, two weeks back
    { startedAt: at(2026, 3, 23, 0), durationMs: HOUR }, // Monday
    { startedAt: at(2026, 3, 29, 23), durationMs: HOUR }, // Sunday
    { startedAt: at(2026, 3, 30, 0), durationMs: HOUR }, // Monday of this week
    { startedAt: at(2026, 1, 1, 9), durationMs: HOUR }, // long ago
  ];

  const weeks = toWeeks(meetings, 3, now);

  expect(weeks.map(({ count }) => count)).toEqual([1, 2, 1]);
  expect(weeks.map(({ monday }) => monday.getDate())).toEqual([16, 23, 30]);
  expect(weeks[1]?.durationMs).toBe(2 * HOUR);
});
