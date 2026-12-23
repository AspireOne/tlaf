const MEET_CODE = /^\/([a-z]{3}-[a-z]{4}-[a-z]{3})$/u;

export function readMeetCode({ pathname }: Pick<Location, "pathname">): string | null {
  return MEET_CODE.exec(pathname)?.[1] ?? null;
}
