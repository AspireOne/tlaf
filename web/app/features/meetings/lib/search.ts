/** Text the way search compares it: without case and Czech accents, "schuzka" finds "Schůzka". */
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();

const toWords = (search: string) => normalize(search).split(/\s+/u).filter(Boolean);

/** Whether the text has every word of the search. */
export function matches(text: string, search: string): boolean {
  const normalized = normalize(text);
  return toWords(search).every((word) => normalized.includes(word));
}

/** How much of a long quote shows before its first match. */
const LEAD_CHARACTERS = 60;

export type QuotePart = { text: string; isMatch: boolean };

/** Cuts a quote into parts to mark the searched words, starting shortly before the first one. */
export function markMatches(quote: string, search: string): QuotePart[] {
  // One character each, accents included, so positions in the normalized text fit the quote.
  const characters = Array.from(quote.normalize("NFC"));
  const isMatch = characters.map(() => false);
  const normalized = characters
    .map((character) => normalize(character).slice(0, 1) || " ")
    .join("");
  for (const word of toWords(search)) {
    for (let at = normalized.indexOf(word); at >= 0; at = normalized.indexOf(word, at + 1)) {
      isMatch.fill(true, at, at + word.length);
    }
  }
  const start = quoteStart(characters, isMatch.indexOf(true));
  const parts: QuotePart[] = start > 0 ? [{ text: "… ", isMatch: false }] : [];
  for (let i = start; i < characters.length; i++) {
    const last = parts.at(-1);
    const character = characters[i] ?? "";
    if (last != null && last.isMatch === isMatch[i]) last.text += character;
    else parts.push({ text: character, isMatch: isMatch[i] ?? false });
  }
  return parts;
}

/** The beginning of a word a little before the first match. */
function quoteStart(characters: readonly string[], firstMatch: number): number {
  if (firstMatch <= LEAD_CHARACTERS) return 0;
  return characters.indexOf(" ", firstMatch - LEAD_CHARACTERS) + 1;
}
