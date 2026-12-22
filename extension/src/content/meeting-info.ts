const MEET_CODE = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})$/u;

export function readMeetCode({ pathname }: Pick<Location, "pathname">): string | null {
  return MEET_CODE.exec(pathname)?.[1] ?? null;
}

/** The event's name from a tab title such as `Meet – Weekly sync`. Unnamed calls show the code. */
export function readMeetingTitle(tabTitle: string, meetCode: string): string | null {
  const name = /^(?:Google )?Meet\s*[–:-]\s*(.+)$/u.exec(tabTitle.trim())?.[1]?.trim();
  return name == null || name === meetCode ? null : name;
}
