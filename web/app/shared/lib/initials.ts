/** "Matěj Pešl" → "MP". A device or a one-word name gives one letter. */
export function initials(name: string): string {
  const words = name.split(/\s+/u).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words.at(-1)] : words;
  return picked.map((word) => (word ?? "").slice(0, 1).toUpperCase()).join("");
}
