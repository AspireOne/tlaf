import { expect, test } from "vitest";

import { formatDay, formatDuration, formatTimestamp, greeting } from "./format";

const NOW = new Date(2026, 0, 2, 9);
const day = (year: number, month: number, date: number) =>
  formatDay(new Date(year, month - 1, date, 23, 30).toISOString(), NOW);

test("names recent days, and gives the year only when it is another one", () => {
  expect(day(2026, 1, 2)).toBe("dnes");
  expect(day(2026, 1, 1)).toBe("včera");
  expect(day(2025, 12, 31)).toBe("31. prosince 2025");
  expect(formatDay(new Date(2026, 4, 11).toISOString(), new Date(2026, 5, 1))).toBe(
    "pondělí 11. května",
  );
});

test.each([
  ["Matěj Pešl", "Dobré ráno, Matěji"],
  ["Jana Nováková", "Dobré ráno, Jano"],
  ["Lucie", "Dobré ráno, Lucie"],
  ["Ing. arch. Jan Novák", "Dobré ráno, Jane"],
])("greets %s by first name", (name, text) => expect(greeting(name, NOW)).toBe(text));

test.each([
  [0, "0:00"],
  [247_900, "4:07"],
  [3_753_000, "1:02:33"],
])("position %d reads %s", (ms, text) => expect(formatTimestamp(ms)).toBe(text));

test.each([
  [20_000, "pod minutu"],
  [59.6 * 60_000, "1 h"],
  [65 * 60_000, "1 h 5 min"],
])("duration %d reads %s", (ms, text) => expect(formatDuration(ms)).toBe(text));
