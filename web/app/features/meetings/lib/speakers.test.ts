import { expect, test } from "vitest";

import { listSpeakers } from "./speakers";

const says = (speaker: string | null, startMs: number, endMs: number) => ({
  ...{ speaker, startMs, endMs, text: "", wordStartsMs: null },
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

const colorsOf = (names: (string | null)[]) =>
  listSpeakers(names.map((name, index) => says(name, index, index + 1)));

test("people in one meeting differ in color, whoever speaks first", () => {
  const names = ["Anna", "Boris", "Cyril", "Dana", "Emil", "František", "Gita", "Hana"];
  const speakers = colorsOf(names);
  const reversed = colorsOf(names.toReversed());

  expect(new Set([...speakers.values()].map(({ color }) => color)).size).toBe(names.length);
  for (const name of names) expect(reversed.get(name)?.color).toBe(speakers.get(name)?.color);
});

test("an unknown speaker takes no color away from the named ones", () => {
  const speakers = colorsOf([null, "Anna"]);

  expect(speakers.get("Neznámý mluvčí")?.color).toBe("var(--speaker-unknown)");
  expect(speakers.get("Anna")?.color).toBe(colorsOf(["Anna"]).get("Anna")?.color);
});
