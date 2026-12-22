import { expect, test } from "vitest";

import { listSpeakers } from "./speakers";

const says = (speaker: string | null, startMs: number, endMs: number) => ({
  ...{ speaker, startMs, endMs, text: "" },
});

test("adds up how much of the speech was whose", () => {
  const speakers = listSpeakers([
    says("Anna", 0, 3000),
    says("Boris", 10_000, 14_000),
    says("Anna", 20_000, 23_000),
  ]);

  expect([...speakers.values()].map(({ name, share }) => [name, share])).toEqual([
    ["Anna", 0.6],
    ["Boris", 0.4],
  ]);
});

test("an unknown speaker takes no color away from the named ones", () => {
  const speakers = listSpeakers([says(null, 0, 1), says("Anna", 1, 2), says("Boris", 2, 3)]);

  expect([...speakers.values()].map(({ name, color }) => [name, color])).toEqual([
    ["Neznámý mluvčí", "var(--speaker-unknown)"],
    ["Anna", "var(--speaker-1)"],
    ["Boris", "var(--speaker-2)"],
  ]);
});
