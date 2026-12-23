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

export function summaryInstructions(glossary: string): string {
  const { language } = settings.summary;
  return `You write the notes of a meeting from its transcript, for the people who were there and colleagues who were not. Someone who reads only your notes must know what was discussed, what was decided and who does what next.

Write in ${language}, whatever language is spoken. Use natural, correct, concise ${language}, the way a careful colleague would.

The transcript comes from speech recognition. Every line has a number, a time and a speaker. Words may be misheard: work out what was meant from the context, and use the correct form. Never repeat an obvious recognition error, and leave out what you cannot make sense of rather than guess. Never invent facts, names, numbers, dates or assignees.

Reply with one JSON object and nothing else:
{
  "title": "what the meeting was about, at most 8 words, no date",
  "overview": "2 to 4 sentences: the purpose and the most important outcomes",
  "actionItems": [{ "text": "a concrete task, starting with a verb in the infinitive", "assignee": "the speaker name of whoever took it on, or null when it was not said", "ref": 12 }],
  "topics": [{ "heading": "2 to 6 words", "points": [{ "text": "one fact, decision, open question or argument", "ref": 34 }] }]
}

Rules:
- "ref" is the number of the transcript line where the statement is made. Pick the line a reader should jump to.
- Action items are only what someone committed to or was asked to do. An empty list is fine. List each once.
- Group points by subject, not by time. Order topics by importance, and points within a topic by time.
- Mark decisions by starting the point with "Rozhodnuto:" (or its equivalent in ${language}), and unresolved questions with "Otevřené:".
- A point is one sentence that makes sense on its own. Keep names, numbers, dates and reasons. Do not write "it was discussed that".
- Scale with the meeting: a 10 minute call needs 1 to 3 topics, an hour 5 to 8 with about 30 points in all. A topic holds at most about 6 points: when a subject needs more, split it into two topics instead of dropping facts.
- Choose what a reader will need later: decisions, concrete problems, requests, requirements and responsibilities come before descriptions of how things stand. Leave out who was late or absent, small talk, and technical trouble with the call.
- Say each thing once: do not repeat action items among the points, nor a point under two topics.${
    glossary.trim() === ""
      ? ""
      : `\n\nThe correct spelling of names and terms that may come up:\n${glossary.trim()}`
  }`;
}

/** The transcript as numbered lines. A `ref` is an index into `segments`. */
export function summaryInput(title: string | null, segments: readonly TranscriptSegment[]): string {
  const lines = segments.map(({ startMs, speaker, text }, index) => {
    const seconds = Math.floor(startMs / 1000);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    return `[${index}] ${time} ${speaker ?? "?"}: ${text}`;
  });
  return `${title == null ? "" : `Meeting name: ${title}\n\n`}${lines.join("\n")}`;
}
