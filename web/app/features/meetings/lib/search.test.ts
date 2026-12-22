import { expect, test } from "vitest";

import { markMatches } from "./search";

const show = (quote: string, search: string) =>
  markMatches(quote, search)
    .map(({ text, isMatch }) => (isMatch ? `[${text}]` : text))
    .join("");

test("marks every searched word where it stands, whatever its accents", () => {
  expect(show("Pošlu fakturu v pátek, fakturu!", "patek FAKTUR")).toBe(
    "Pošlu [faktur]u v [pátek], [faktur]u!",
  );
});

test("a long quote starts with a whole word shortly before the match", () => {
  const quote = `${"dlouhý úvod ".repeat(20)}a pak faktura`;
  const shown = show(quote, "faktura");
  expect(shown).toMatch(/^… (?:dlouhý|úvod) .*a pak \[faktura\]$/u);
  expect(shown.length).toBeLessThan(80);
});
