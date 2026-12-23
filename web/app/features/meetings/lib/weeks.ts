type Meeting = { startedAt: string; durationMs: number };

export type Week = { monday: Date; count: number; durationMs: number };

/** The meetings of the last `count` weeks, oldest week first. The last one is the current week. */
export function toWeeks(meetings: readonly Meeting[], count: number, now = new Date()): Week[] {
  const weeks = Array.from({ length: count }, (_, index): Week => {
    const monday = mondayOf(now);
    monday.setDate(monday.getDate() - 7 * (count - 1 - index));
    return { monday, count: 0, durationMs: 0 };
  });
  for (const { startedAt, durationMs } of meetings) {
    const monday = mondayOf(new Date(startedAt)).getTime();
    const week = weeks.find((candidate) => candidate.monday.getTime() === monday);
    if (week == null) continue;
    week.count++;
    week.durationMs += durationMs;
  }
  return weeks;
}

/** Local midnight at the start of the week. */
function mondayOf(date: Date): Date {
  const daysSinceMonday = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysSinceMonday);
}
