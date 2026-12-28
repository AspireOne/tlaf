export const UNTITLED = "Schůzka bez názvu";

/** What a meeting is called on screen. */
export const meetingName = (title: string | null | undefined) => title ?? UNTITLED;
