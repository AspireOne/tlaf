import { MAX_NAME_LENGTH } from "#/shared/name-length.ts";

/** The event's name from a tab title such as `Meet – Weekly sync`. Unnamed calls show the code. */
export function readMeetingTitle(tabTitle: string, meetCode: string): string | null {
  const name = /^(?:Google )?Meet\s*[–:-]\s*(.+)$/u.exec(tabTitle.trim())?.[1]?.trim();
  return name == null || name === meetCode ? null : name.slice(0, MAX_NAME_LENGTH);
}
