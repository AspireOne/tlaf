import type { components } from "@generated/api/schema";

export type TranscriptBlock = components["schemas"]["TranscriptBlock"];

const UNKNOWN_SPEAKER = "Neznámý mluvčí";

const SPEAKER_COLORS = 6;
const UNKNOWN_COLOR = "var(--speaker-unknown)";

export type Speaker = { name: string; color: string; share: number };

export const speakerName = (speaker: string | null) => speaker ?? UNKNOWN_SPEAKER;

/**
 * Everybody who spoke, in order of appearance, with their color and share of the speech. Colors
 * repeat after the sixth speaker; the name always stands next to them.
 */
export function listSpeakers(transcript: readonly TranscriptBlock[]): Map<string, Speaker> {
  const spokenMs = new Map<string, number>();
  for (const { speaker, startMs, endMs } of transcript) {
    const name = speakerName(speaker);
    spokenMs.set(name, (spokenMs.get(name) ?? 0) + endMs - startMs);
  }
  const totalMs = [...spokenMs.values()].reduce((sum, ms) => sum + ms, 0);
  const speakers = new Map<string, Speaker>();
  let known = 0;
  for (const [name, ms] of spokenMs) {
    const color =
      name === UNKNOWN_SPEAKER ? UNKNOWN_COLOR : `var(--speaker-${(known++ % SPEAKER_COLORS) + 1})`;
    speakers.set(name, { name, color, share: totalMs === 0 ? 0 : ms / totalMs });
  }
  return speakers;
}
