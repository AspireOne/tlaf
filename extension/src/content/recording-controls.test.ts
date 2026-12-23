import { expect, test } from "vitest";

import { formatElapsed } from "./recording-controls.ts";

test.each([
  [0, "0:00"],
  [61_500, "1:01"],
  [3_599_999, "59:59"],
  [3_600_000, "1:00:00"],
])("%d ms of recording reads %s", (ms, text) => {
  expect(formatElapsed(ms)).toBe(text);
});
