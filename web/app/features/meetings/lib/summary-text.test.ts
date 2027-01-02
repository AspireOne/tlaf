import { expect, test } from "vitest";

import { summaryToMarkdown, transcriptToText } from "./summary-text";

test("copies the whole summary as Markdown", () => {
  const markdown = summaryToMarkdown("Porada", {
    overview: "Domluvili jsme termín.",
    actionItems: [
      { id: 1, text: "Poslat návrh", assignee: "Anna", atMs: 0, done: true },
      { id: 2, text: "Zavolat klientovi", assignee: null, atMs: 0, done: false },
    ],
    topics: [{ heading: "Termín", points: [{ text: "Rozhodnuto: pátek.", atMs: 65_000 }] }],
  });

  expect(markdown).toBe(`# Porada

Domluvili jsme termín.

## Akční body

- [x] Poslat návrh (Anna)
- [ ] Zavolat klientovi

## 1. Termín

- Rozhodnuto: pátek. (1:05)
`);
});

test("saves the transcript with times and names, unknown speakers too", () => {
  const text = transcriptToText("Porada", [
    { speaker: "Anna", startMs: 0, endMs: 1000, text: "Kdy to pošleme?", wordStartsMs: null },
    { speaker: null, startMs: 65_000, endMs: 66_000, text: "V pátek.", wordStartsMs: null },
  ]);

  expect(text).toBe("Porada\n\n[0:00] Anna: Kdy to pošleme?\n\n[1:05] Neznámý mluvčí: V pátek.\n");
});
