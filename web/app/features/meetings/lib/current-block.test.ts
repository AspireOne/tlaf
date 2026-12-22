import { expect, test } from "vitest";

import { findCurrentBlock } from "./current-block";

const BLOCKS = [{ startMs: 1000 }, { startMs: 5000 }, { startMs: 9000 }];

test.each([
  [0, -1],
  [999, -1],
  [1000, 0],
  [4999, 0],
  [5000, 1],
  [60_000, 2],
])("at %d ms, the block is number %d", (ms, index) => {
  expect(findCurrentBlock(BLOCKS, ms)).toBe(index);
});
