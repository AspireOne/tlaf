import { expect, test } from "vitest";

import { readMeetCode } from "./meet-code.ts";

test("only the address of a call has a code", () => {
  expect(readMeetCode({ pathname: "/abc-defg-hij" })).toBe("abc-defg-hij");
  expect(readMeetCode({ pathname: "/landing" })).toBeNull();
  expect(readMeetCode({ pathname: "/abc-defg-hij/extra" })).toBeNull();
});
