import { settings } from "@tlaf/settings";

import { AppError } from "#/shared/http/errors.ts";

import type { Clock } from "#/shared/time.ts";

const { maxRedosPerDay } = settings.jobs;

type Redo = { at: Temporal.Instant };

/** Counts how often each person had something made again. In memory: a restart may forget it. */
export function createRedoLimit(now: Clock) {
  const redosOf = new Map<number, Redo[]>();

  /** Does the work unless the person has used up their share. Work that is refused does not count. */
  return async (userId: number, work: () => Promise<void>): Promise<void> => {
    const redo: Redo = { at: now() };
    const dayAgo = redo.at.subtract({ hours: 24 });
    const recent = (redosOf.get(userId) ?? []).filter(
      ({ at }) => Temporal.Instant.compare(at, dayAgo) > 0,
    );
    if (recent.length >= maxRedosPerDay) {
      throw new AppError("redo_limit", "Too many notes and transcripts made again in a day");
    }
    // Counted first, so that requests at the same time do not all slip through.
    redosOf.set(userId, [...recent, redo]);
    try {
      await work();
    } catch (error) {
      redosOf.set(userId, redosOf.get(userId)?.filter((other) => other !== redo) ?? []);
      throw error;
    }
  };
}
