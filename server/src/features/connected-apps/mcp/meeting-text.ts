import type { FoundMeeting, ListedTask, Meeting, Quote } from "./meeting-library.ts";

/** Codex cuts the middle out of anything longer than about 40 kB, and the model does not learn what
 * was there. So no answer may be longer than this. */
const MAX_ANSWER_BYTES = 36_000;
const MINUTE_MS = 60_000;

/** A position in a recording, as the app shows it: "4:07", "1:02:33". */
function timestamp(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const titleOf = (title: string | null) => title ?? "(untitled)";
const minutes = (ms: number) => `${Math.round(ms / MINUTE_MS)} min`;
const speakerOf = (speaker: string | null) => speaker ?? "Unknown";

/** As many of the texts as one answer can hold, but at least one. */
export function fitAnswer(texts: readonly string[], usedBytes = 0): string[] {
  let bytes = usedBytes;
  const end = texts.findIndex((text, index) => {
    // With the line breaks between them.
    bytes += Buffer.byteLength(text) + 2;
    return bytes > MAX_ANSWER_BYTES && index > 0;
  });
  return end < 0 ? [...texts] : texts.slice(0, end);
}

/** Text for the model: it needs fewer tokens than JSON. */
export function createMeetingText(publicUrl: string) {
  const link = (meetingId: string, atMs?: number) =>
    `${publicUrl}/meetings/${meetingId}${atMs == null ? "" : `?at=${atMs}`}`;

  return {
    found: ({ id, title, status, startedAt, durationMs, ownerName, ...rest }: FoundMeeting) =>
      [
        `## ${titleOf(title)}`,
        `ID: ${id}`,
        `Link: ${link(id)}`,
        `Began: ${startedAt}, took ${minutes(durationMs)}`,
        `Recorded by: ${ownerName}`,
        `People: ${rest.people.join(", ")}`,
        ...(status === "ready" ? [] : [`Status: ${status}`]),
        ...(rest.topics.length === 0 ? [] : [`Topics: ${rest.topics.join("; ")}`]),
        ...(rest.overview == null ? [] : [rest.overview]),
      ].join("\n"),

    /** `sharedLink` is what the person has when the usual link may not open for them. */
    header: ({ id, title, status, startedAt, durationMs }: Meeting, sharedLink: string | null) =>
      [
        `# ${titleOf(title)}`,
        `Link: ${sharedLink ?? link(id)}`,
        `Began: ${startedAt}, took ${minutes(durationMs)}`,
        ...(status === "ready" ? [] : [`Status: ${status}. Some of it is not finished yet.`]),
      ].join("\n"),

    notes({ summary }: Meeting): string {
      if (summary == null) return "## Notes\nThere are none.";
      const { overview, topics, actionItems } = summary;
      return [
        `## Notes\n${overview}`,
        ...topics.map(({ heading, points }) =>
          [
            `### ${heading}`,
            ...points.map(({ text, atMs }) => `- [${timestamp(atMs)}] ${text}`),
          ].join("\n"),
        ),
        ...(actionItems.length === 0
          ? []
          : [
              [
                "### Tasks",
                ...actionItems.map(
                  ({ text, assignee, atMs, done }) =>
                    `- [${done ? "x" : " "}] [${timestamp(atMs)}] ${text} (${assignee ?? "nobody"})`,
                ),
              ].join("\n"),
            ]),
      ].join("\n\n");
    },

    /** From this place on, as much as still fits next to `before`. */
    transcript(
      { transcript }: Meeting,
      from: { minute: number } | { paragraph: number },
      before: string,
    ): string {
      const start =
        "paragraph" in from
          ? from.paragraph
          : // Also what was being said at that moment.
            transcript.findIndex(({ endMs }) => endMs > from.minute * MINUTE_MS);
      const wanted = start < 0 ? [] : transcript.slice(start);
      if (wanted.length === 0) return "## Transcript\nThere is none from here on.";
      const lines = fitAnswer(
        wanted.map(
          ({ startMs, speaker, text }) => `[${timestamp(startMs)}] ${speakerOf(speaker)}: ${text}`,
        ),
        Buffer.byteLength(before),
      );
      const rest =
        lines.length < wanted.length
          ? `\nThe transcript goes on. Read the rest with parts: "transcript", fromParagraph: ${start + lines.length}.`
          : "";
      return `## Transcript\n${lines.join("\n")}${rest}`;
    },

    /** The search returns so few that they always fit. */
    quotes: (quotes: readonly Quote[]) =>
      [...Map.groupBy(quotes, ({ meetingId }) => meetingId)]
        .map(([meetingId, ofMeeting]) =>
          [
            ...ofMeeting
              .slice(0, 1)
              .flatMap(({ title, startedAt }) => [
                `## ${titleOf(title)}`,
                `ID: ${meetingId}`,
                `Began: ${startedAt}`,
              ]),
            ...ofMeeting.map(
              ({ startMs, speaker, text }) =>
                `- [${timestamp(startMs)}](${link(meetingId, startMs)}) ${speakerOf(speaker)}: ${text}`,
            ),
          ].join("\n"),
        )
        .join("\n\n"),

    task: ({ text, assignee, atMs, meetingId, meetingTitle, meetingStartedAt }: ListedTask) =>
      `- ${text} (${assignee ?? "nobody"}). From [${titleOf(meetingTitle)}](${link(meetingId, atMs)}), ${meetingStartedAt}`,
  };
}
