import type { components } from "@generated/api/schema";

export type TranscriptBlock = components["schemas"]["TranscriptBlock"];

const UNKNOWN_SPEAKER = "Neznámý mluvčí";

/** As many as there are in app.css. */
const SPEAKER_COLORS = 8;
const UNKNOWN_COLOR = "var(--speaker-unknown)";

export type Speaker = { name: string; color: string; share: number };

export const speakerName = (speaker: string | null) => speaker ?? UNKNOWN_SPEAKER;

/**
 * For the name of somebody with this color. The colors are made for dots and bars: some are too
 * pale for text on white, so names are darker, and lighter in dark mode.
 */
export const speakerTextColor = (color: string | undefined) =>
  color == null ? undefined : `color-mix(in oklab, ${color} 80%, var(--foreground))`;

/**
 * The color of everybody in one meeting. People keep theirs from meeting to meeting, unless two in
 * the same one would share it. Once all are taken, they
 * repeat; the name always stands next to them.
 */
function colorSpeakers(names: Iterable<string>): Map<string, string> {
  const colors = new Map<string, string>();
  const taken = new Set<number>();
  for (const name of [...new Set(names)].toSorted((a, b) => a.localeCompare(b, "cs"))) {
    if (name === UNKNOWN_SPEAKER) continue;
    let slot = preferredColor(name);
    while (taken.size < SPEAKER_COLORS && taken.has(slot)) slot = (slot + 1) % SPEAKER_COLORS;
    taken.add(slot);
    colors.set(name, `var(--speaker-${slot + 1})`);
  }
  return colors;
}

const preferredColor = (name: string) =>
  Array.from(name).reduce(
    (hash, letter) => (hash * 31 + (letter.codePointAt(0) ?? 0)) % 65_521,
    0,
  ) % SPEAKER_COLORS;

/** Everybody who spoke, in order of appearance, with their color and share of the speech. */
export function listSpeakers(transcript: readonly TranscriptBlock[]): Map<string, Speaker> {
  const spokenMs = new Map<string, number>();
  for (const { speaker, startMs, endMs } of transcript) {
    const name = speakerName(speaker);
    spokenMs.set(name, (spokenMs.get(name) ?? 0) + endMs - startMs);
  }
  const totalMs = [...spokenMs.values()].reduce((sum, ms) => sum + ms, 0);
  const colors = colorSpeakers(spokenMs.keys());
  return new Map(
    [...spokenMs].map(([name, ms]) => [
      name,
      { name, color: colors.get(name) ?? UNKNOWN_COLOR, share: totalMs === 0 ? 0 : ms / totalMs },
    ]),
  );
}
