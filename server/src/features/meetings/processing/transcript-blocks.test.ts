import { expect, test } from "vitest";

import { toBlocks } from "./transcript-blocks.ts";

const segment = (speaker: string | null, startMs: number, endMs: number, text: string) => ({
  ...{ speaker, startMs, endMs, text, wordStartsMs: null },
});

test("joins what one person says and starts anew when somebody else speaks", () => {
  expect(
    toBlocks([
      segment("Anna", 0, 2000, "Dobrý den."),
      segment("Anna", 2500, 5000, "Začneme."),
      segment("Boris", 5200, 6000, "Ano."),
    ]),
  ).toEqual([
    segment("Anna", 0, 5000, "Dobrý den. Začneme."),
    segment("Boris", 5200, 6000, "Ano."),
  ]);
});

test("a long silence and a long monologue start a new block, so timestamps stay close", () => {
  const blocks = toBlocks([
    segment("Anna", 0, 25_000, "První část."),
    segment("Anna", 25_500, 50_000, "Druhá část."),
    segment("Anna", 60_000, 62_000, "Po odmlce."),
  ]);

  expect(blocks.map(({ startMs }) => startMs)).toEqual([0, 25_500, 60_000]);
});

test("the times of words stay with them, and one unknown makes them useless", () => {
  const first = { ...segment("Anna", 0, 2000, "Dobrý den."), wordStartsMs: [0, 500] };
  const second = { ...segment("Anna", 2500, 5000, "Začneme."), wordStartsMs: [2600] };

  expect(toBlocks([first, second])[0]?.wordStartsMs).toEqual([0, 500, 2600]);
  expect(toBlocks([first, { ...second, wordStartsMs: null }])[0]?.wordStartsMs).toBeNull();
});
