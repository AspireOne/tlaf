import { expect, test } from "vitest";

import { summaryToMarkdown } from "./summary-text";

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

## Úkoly

- [x] Poslat návrh (Anna)
- [ ] Zavolat klientovi

## Termín

- Rozhodnuto: pátek. (1:05)
`);
});
