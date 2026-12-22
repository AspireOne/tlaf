import { settings } from "@tlaf/settings";

const {
  indicatorOnDelayMs,
  indicatorOffDelayMs,
  indicatorGapMs,
  surroundingsMs,
  minSimilarity,
  minOwnOverlap,
} = settings.attribution;

export const MIC_CHANNEL = "mic";

type Span = { startMs: number; endMs: number };
export type SpeakingSpan = Span & { deviceId: string };
export type SpokenSegment = Span & { id: number; channel: string };

/**
 * Names the device behind every segment. Meet mixes remote people into a few audio channels and
 * reuses them, so a channel is not a person. What ties them together is time: a participant's
 * tile lights up while their voice sounds.
 *
 * The clearest matches are settled first, because they rule the same participant out for whoever
 * speaks at that moment on another channel. That is what tells people apart who talk over each
 * other.
 *
 * Returns the device per segment ID. Segments nobody matches are left out.
 */
export function attributeSpeakers(
  segments: readonly SpokenSegment[],
  spans: readonly SpeakingSpan[],
): Map<number, string> {
  const indicators = joinSpans(spans);
  const ownDevice = findOwnDevice(segments, indicators);
  const remote = segments
    .filter(({ channel }) => channel !== MIC_CHANNEL)
    .toSorted((a, b) => a.startMs - b.startMs);

  const matches = remote.flatMap((segment) =>
    [...indicators]
      .filter(([deviceId]) => deviceId !== ownDevice)
      .map(([deviceId, lit]) => ({ segment, deviceId, score: similarity(segment, lit) }))
      .filter(({ score }) => score >= minSimilarity),
  );
  const speakers = new Map<SpokenSegment, string>();
  const isElsewhere = (segment: SpokenSegment, deviceId: string) =>
    [...speakers].some(
      ([other, speaker]) =>
        speaker === deviceId &&
        other.channel !== segment.channel &&
        overlapMs(other, segment) > Math.min(durationMs(other), durationMs(segment)) / 2,
    );
  for (const { segment, deviceId } of matches.toSorted((a, b) => b.score - a.score)) {
    if (speakers.has(segment) || isElsewhere(segment, deviceId)) continue;
    speakers.set(segment, deviceId);
  }

  // Nobody lit up (a hidden tile, a short "yes"): most likely the channel's last speaker.
  const lastOnChannel = new Map<string, string>();
  for (const segment of remote) {
    const previous = lastOnChannel.get(segment.channel);
    if (!speakers.has(segment) && previous != null && !isElsewhere(segment, previous)) {
      speakers.set(segment, previous);
    }
    const speaker = speakers.get(segment);
    if (speaker != null) lastOnChannel.set(segment.channel, speaker);
  }

  const own = segments
    .filter(({ channel }) => channel === MIC_CHANNEL && ownDevice != null)
    .map(({ id }): [number, string] => [id, ownDevice ?? ""]);
  const others = [...speakers].map(([{ id }, deviceId]): [number, string] => [id, deviceId]);
  return new Map([...own, ...others]);
}

/**
 * How well the indicator's lit times match the segment, from 0 to 1: the time both last,
 * divided by the time either does. Being lit just before or after counts against a match; what
 * happens further away does not, because one light can last for many segments.
 */
function similarity(segment: Span, lit: readonly Span[]): number {
  const surroundings = {
    startMs: segment.startMs - surroundingsMs,
    endMs: segment.endMs + surroundingsMs,
  };
  const shared = lit.reduce((sum, span) => sum + overlapMs(span, segment), 0);
  const litNearby = lit.reduce((sum, span) => sum + overlapMs(span, surroundings), 0);
  return shared / (durationMs(segment) + litNearby - shared);
}

const durationMs = (span: Span) => span.endMs - span.startMs;
const overlapMs = (a: Span, b: Span) =>
  Math.max(0, Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs));

function litShare(segment: Span, lit: readonly Span[]): number {
  const total = durationMs(segment);
  return total === 0 ? 0 : lit.reduce((sum, span) => sum + overlapMs(span, segment), 0) / total;
}

/** Each device's lit times, moved back by Meet's delays, with short flickers joined. */
function joinSpans(spans: readonly SpeakingSpan[]): Map<string, Span[]> {
  const byDevice = new Map<string, Span[]>();
  for (const span of spans.toSorted((a, b) => a.startMs - b.startMs)) {
    const lit = byDevice.get(span.deviceId) ?? [];
    byDevice.set(span.deviceId, lit);
    const startMs = span.startMs - indicatorOnDelayMs;
    const endMs = span.endMs - indicatorOffDelayMs;
    const last = lit.at(-1);
    if (last != null && startMs - last.endMs <= indicatorGapMs) {
      last.endMs = Math.max(last.endMs, endMs);
    } else {
      lit.push({ startMs, endMs });
    }
  }
  return byDevice;
}

/** The recorder's own tile: the one that lights up while their microphone hears speech. */
function findOwnDevice(
  segments: readonly SpokenSegment[],
  indicators: ReadonlyMap<string, readonly Span[]>,
): string | undefined {
  const own = segments.filter((segment) => segment.channel === MIC_CHANNEL);
  const total = own.reduce((sum, segment) => sum + durationMs(segment), 0);
  let best: { deviceId: string; share: number } | undefined;
  for (const [deviceId, lit] of indicators) {
    const matched = own.reduce((sum, s) => sum + litShare(s, lit) * durationMs(s), 0);
    const share = total === 0 ? 0 : matched / total;
    if (share >= minOwnOverlap && share > (best?.share ?? 0)) best = { deviceId, share };
  }
  return best?.deviceId;
}
