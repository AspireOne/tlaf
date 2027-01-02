import { formatTimestamp } from "@/shared/lib/format";

import { speakerName, type TranscriptBlock } from "./speakers";

import type { components } from "@generated/api/schema";

/** The summary as Markdown, to paste into a chat, an email or a wiki. */
export function summaryToMarkdown(
  title: string,
  { overview, topics, actionItems }: components["schemas"]["Summary"],
): string {
  const sections = [
    `# ${title}`,
    overview,
    ...(actionItems.length === 0 ? [] : [`## Akční body\n\n${actionItemsToMarkdown(actionItems)}`]),
    ...topics.map(
      ({ heading, points }, index) =>
        `## ${index + 1}. ${heading}\n\n${points
          .map(({ text, atMs }) => `- ${text} (${formatTimestamp(atMs)})`)
          .join("\n")}`,
    ),
  ];
  return `${sections.join("\n\n")}\n`;
}

/** The tasks as a Markdown checklist. */
export function actionItemsToMarkdown(
  actionItems: readonly components["schemas"]["ActionItem"][],
): string {
  return actionItems
    .map(({ done, text, assignee }) => {
      const who = assignee == null ? "" : ` (${assignee})`;
      return `- [${done ? "x" : " "}] ${text}${who}`;
    })
    .join("\n");
}

/** The transcript as plain text, one paragraph per block. */
export function transcriptToText(title: string, blocks: readonly TranscriptBlock[]): string {
  const paragraphs = blocks.map(
    ({ speaker, startMs, text }) =>
      `[${formatTimestamp(startMs)}] ${speakerName(speaker)}: ${text}`,
  );
  return `${[title, ...paragraphs].join("\n\n")}\n`;
}
