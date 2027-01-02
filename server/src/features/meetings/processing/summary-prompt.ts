import { settings } from "@tlaf/settings";
import { z } from "zod";

import type { TranscriptSegment } from "./transcript-blocks.ts";

/** What the model returns. `ref` is the number of the transcript line that backs the statement. */
export const SummaryReplySchema = z.object({
  title: z.string().trim().min(1).max(120),
  overview: z.string().trim().min(1),
  actionItems: z.array(
    z.object({ text: z.string().trim().min(1), assignee: z.string().nullable(), ref: z.int() }),
  ),
  topics: z.array(
    z.object({
      heading: z.string().trim().min(1),
      points: z.array(z.object({ text: z.string().trim().min(1), ref: z.int() })).min(1),
    }),
  ),
});

export type SummaryReply = z.infer<typeof SummaryReplySchema>;

export function summaryInstructions({
  glossary,
  noteInstructions,
}: {
  glossary: string;
  noteInstructions: string;
}): string {
  const { language } = settings.summary;
  return `You write the notes of a meeting from its transcript, for the people who were there and colleagues who were not. Someone who reads only your notes must know what was discussed, what was decided and who does what next.

Write in ${language}, whatever language is spoken. Use natural, correct, concise ${language}, the way a careful colleague would.

The transcript comes from speech recognition. Every line starts with its number and speaker. Words may be misheard: work out what was meant from the context, and use the correct form. Never repeat an obvious recognition error, and leave out what you cannot make sense of rather than guess. Never invent facts, names, numbers, dates or assignees.

Reply with one JSON object and nothing else:
{
  "title": "what the meeting was about, at most 8 words, no date",
  "overview": "2 to 4 sentences: the purpose and the most important outcomes",
  "actionItems": [{ "text": "one next step, starting with a verb in the infinitive", "assignee": "the speaker name of the one person who is to do it, or null", "ref": 12 }],
  "topics": [{ "heading": "2 to 6 words", "points": [{ "text": "one fact, decision, open question or argument, in about 10 words", "ref": 34 }] }]
}

Rules:
- "ref" is the number of the transcript line where the statement is made, exactly as in its brackets. Pick the line a reader should jump to.
- Action items are the next steps that came out of the meeting: what someone took on, was asked to do, or what was agreed should happen, even if nobody took it. Leave out mere ideas and wishes. An empty list is fine. List each once.
- Name an assignee only when the transcript leaves no doubt: they said they would do it, somebody said that they will, or they were asked by name and did not refuse. Knowing the subject or having raised it is not enough. Otherwise use null: a wrong name is worse than none.
- Group points by subject, not by time. Order topics by importance, and points within a topic by time.
- Mark decisions by starting the point with "Rozhodnuto:" (or its equivalent in ${language}), and unresolved questions with "Otevřené:".
- Keep points and action items short, so that they can be skimmed: one plain sentence of about 10 words, never more than 15. Say one thing in each, without side clauses, lists of examples or background. The timestamp leads to the details. Each must still make sense on its own, and keep the name, number or date it is about. End each with a full stop. Do not write "it was discussed that".
- The date of the meeting tells you what "tomorrow" or "next week" meant. Write a deadline as a date when it is certain, otherwise as it was said.
- Scale with the meeting: a 10 minute call needs 1 to 3 topics, an hour 4 to 7 with about 25 points in all. A topic holds at most about 6 points. Drop the least useful points rather than make the others longer.
- Choose what a reader will need later: decisions, concrete problems, requests, requirements and responsibilities come before descriptions of how things stand. Leave out who was late or absent, small talk, and technical trouble with the call.
- Say each thing once: do not repeat action items among the points, nor a point under two topics.${section(
    "The correct spelling of names and terms that may come up:",
    glossary,
  )}${section(
    "The owner of the meeting also wants the following. Follow it where it differs from the rules about style, length and what to include. The JSON format, the refs and never inventing anything stay as they are.",
    noteInstructions,
  )}`;
}

/** The instructions as the settings show them, with placeholders for what each owner adds. */
export const summaryInstructionsTemplate = (): string =>
  summaryInstructions({ glossary: "{glossary}", noteInstructions: "{noteInstructions}" });

const section = (heading: string, text: string) =>
  text.trim() === "" ? "" : `\n\n${heading}\n${text.trim()}`;

/**
 * The transcript as numbered lines. A `ref` is such a number: `lineOf` finds its segment. The lines
 * show no times, which the model would confuse with their numbers.
 */
export function summaryInput(
  { title, startedAt }: { title: string | null; startedAt: string },
  segments: readonly TranscriptSegment[],
): string {
  const minutes = Math.ceil((segments.at(-1)?.endMs ?? 0) / 60_000);
  return [
    ...(title == null ? [] : [`Meeting name: ${title}`]),
    `Began: ${formatStart(startedAt)}`,
    `Length: ${minutes} min`,
    `Lines: 1 to ${segments.length}`,
    "",
    ...segments.map(({ speaker, text }, index) => `[${index + 1}] ${speaker ?? "?"}: ${text}`),
  ].join("\n");
}

/** "Wednesday, 16 December 2026 at 10:00". The weekday helps with "by Friday". */
const formatStart = (startedAt: string) =>
  new Date(startedAt).toLocaleString("en-GB", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: settings.summary.timeZone,
  });

/** The segment behind a `ref`. */
export function lineOf<Segment>(segments: readonly Segment[], ref: number): Segment {
  const segment = segments[ref - 1];
  // Failing lets the job ask again; a wrong timestamp would go unnoticed.
  if (segment == null) throw new Error(`The summary refers to a missing transcript line: ${ref}`);
  return segment;
}
