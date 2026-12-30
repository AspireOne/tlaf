import type { FoundMeeting, ListedTask, Meeting, Quote } from "./meeting-library.ts";

/** Apps cut long answers off, some at about 25,000 tokens. Czech takes a token for two to three
 * characters. A longer transcript is read in parts. */
const MAX_TRANSCRIPT_CHARS = 50_000;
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

/** Text for the model: it needs fewer tokens than JSON. */
export function createMeetingText(publicUrl: string) {
  const link = (meetingId: string, atMs?: number) =>
    `${publicUrl}/meetings/${meetingId}${atMs == null ? "" : `?at=${atMs}`}`;

  return {
    meetings: (found: readonly FoundMeeting[]) =>
      found
        .map(({ id, title, status, startedAt, durationMs, ownerName, ...rest }) =>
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
        )
        .join("\n\n"),

    header: ({ id, title, status, startedAt, durationMs }: Meeting) =>
      [
        `# ${titleOf(title)}`,
        `Link: ${link(id)}`,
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

    /** From this minute on, as much as fits. */
    transcript({ transcript }: Meeting, fromMinute: number): string {
      const wanted = transcript.filter(({ endMs }) => endMs >= fromMinute * MINUTE_MS);
      if (wanted.length === 0) return "## Transcript\nThere is none.";
      const lines: string[] = [];
      let length = 0;
      for (const { startMs, speaker, text } of wanted) {
        const line = `[${timestamp(startMs)}] ${speakerOf(speaker)}: ${text}`;
        const minute = Math.floor(startMs / MINUTE_MS);
        // Always gets at least a minute further, or the reader would ask for the same part again.
        if (length + line.length > MAX_TRANSCRIPT_CHARS && minute > fromMinute) {
          lines.push(`The transcript goes on. Read the rest with fromMinute: ${minute}.`);
          break;
        }
        lines.push(line);
        length += line.length;
      }
      return `## Transcript\n${lines.join("\n")}`;
    },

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

    tasks: (tasks: readonly ListedTask[]) =>
      tasks
        .map(
          ({ text, assignee, atMs, meetingId, meetingTitle, meetingStartedAt }) =>
            `- ${text} (${assignee ?? "nobody"}). From [${titleOf(meetingTitle)}](${link(meetingId, atMs)}), ${meetingStartedAt}`,
        )
        .join("\n"),
  };
}
