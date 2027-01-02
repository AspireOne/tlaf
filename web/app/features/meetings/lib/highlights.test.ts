import { expect, test } from "vitest";

import { findNearest } from "./highlights";

// In the order of the notes, not of the recording.
const MOMENTS = [{ atMs: 9000 }, { atMs: 1000 }, { atMs: 5000 }];

test.each([
  [1400, 1000],
  [3100, 5000],
  [7000, 9000],
  [11_000, 9000],
  [11_001, undefined],
])("near %d ms, the closest moment is %s", (ms, atMs) => {
  expect(findNearest(MOMENTS, ms, 2000)?.atMs).toBe(atMs);
});
