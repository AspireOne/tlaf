import { settings } from "@tlaf/settings";

const { indicatorOnDelayMs, indicatorOffDelayMs, indicatorGapMs, surroundingsMs, minSimilarity } =
  settings.attribution;

export const MIC_CHANNEL = "mic";

type Span = { startMs: number; endMs: number };
export type SpeakingSpan = Span & { deviceId: string };
export type SpokenSegment = Span & { id: number; channel: string };

/** The owner's own tile must light up for at least this part of their microphone speech. */
const MIN_OWN_OVERLAP = 0.5;

/** Speech this close together on one channel was only cut because it was long. */
const CUT_GAP_MS = 300;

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
  const utterances = toUtterances(segments.filter(({ channel }) => channel !== MIC_CHANNEL));

  const matches = utterances.flatMap((utterance) =>
    [...indicators]
      .filter(([deviceId]) => deviceId !== ownDevice)
      .map(([deviceId, lit]) => ({ utterance, deviceId, score: similarity(utterance, lit) }))
      .filter(({ score }) => score >= minSimilarity),
  );
  const speakers = new Map<Utterance, string>();
  const isElsewhere = (utterance: Utterance, deviceId: string) =>
    [...speakers].some(
      ([other, speaker]) =>
        speaker === deviceId &&
        other.channel !== utterance.channel &&
        overlapMs(other, utterance) > Math.min(durationMs(other), durationMs(utterance)) / 2,
    );
  for (const { utterance, deviceId } of matches.toSorted((a, b) => b.score - a.score)) {
    if (speakers.has(utterance) || isElsewhere(utterance, deviceId)) continue;
    speakers.set(utterance, deviceId);
  }

  // Nobody lit up (a hidden tile, a short "yes"): most likely the channel's last speaker.
  const lastOnChannel = new Map<string, string>();
  for (const utterance of utterances) {
    const previous = lastOnChannel.get(utterance.channel);
    if (!speakers.has(utterance) && previous != null && !isElsewhere(utterance, previous)) {
      speakers.set(utterance, previous);
    }
    const speaker = speakers.get(utterance);
    if (speaker != null) lastOnChannel.set(utterance.channel, speaker);
  }

  const own = segments
    .filter(({ channel }) => channel === MIC_CHANNEL && ownDevice != null)
    .map(({ id }): [number, string] => [id, ownDevice ?? ""]);
  const remote = [...speakers].flatMap(([{ ids }, deviceId]) =>
    ids.map((id): [number, string] => [id, deviceId]),
  );
  return new Map([...own, ...remote]);
}

/** Speech of one person without a real pause. */
type Utterance = Span & { channel: string; ids: number[] };

function toUtterances(segments: readonly SpokenSegment[]): Utterance[] {
  const utterances: Utterance[] = [];
  const lastOnChannel = new Map<string, Utterance>();
  for (const { id, channel, startMs, endMs } of segments.toSorted(
    (a, b) => a.startMs - b.startMs,
  )) {
    const last = lastOnChannel.get(channel);
    if (last != null && startMs - last.endMs <= CUT_GAP_MS) {
      last.endMs = Math.max(last.endMs, endMs);
      last.ids.push(id);
      continue;
    }
    const utterance = { channel, startMs, endMs, ids: [id] };
    utterances.push(utterance);
    lastOnChannel.set(channel, utterance);
  }
  return utterances;
}

/**
 * How well the indicator's lit times match the utterance, from 0 to 1: the time both last,
 * divided by the time either does. Being lit just before or after counts against a match; what
 * happens further away does not, because one light can last for many utterances.
 */
function similarity(utterance: Utterance, lit: readonly Span[]): number {
  const surroundings = {
    startMs: utterance.startMs - surroundingsMs,
    endMs: utterance.endMs + surroundingsMs,
  };
  const shared = lit.reduce((sum, span) => sum + overlapMs(span, utterance), 0);
  const litNearby = lit.reduce((sum, span) => sum + overlapMs(span, surroundings), 0);
  return shared / (durationMs(utterance) + litNearby - shared);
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
    if (share >= MIN_OWN_OVERLAP && share > (best?.share ?? 0)) best = { deviceId, share };
  }
  return best?.deviceId;
}
