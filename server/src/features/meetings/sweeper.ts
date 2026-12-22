import { settings } from "@tlaf/settings";

import { logger } from "#/shared/logger.ts";
import { formatInstant, type Clock } from "#/shared/time.ts";

import { finishMeeting } from "./recording/recording-store.ts";

import type { Database } from "#/shared/db/schema.ts";
import type { AudioFiles } from "./audio-files.ts";
import type { Kysely } from "kysely";

const log = logger.child({ module: "sweeper" });

/** How long finished meetings are watched for late audio. Every piece starts the time again. */
const LATE_AUDIO_HOURS = 24;

/**
 * Does what is due because time has passed: closes abandoned recordings and deletes old data.
 *
 * @internal Exported for its test.
 */
export async function sweep(
  db: Kysely<Database>,
  audioFiles: AudioFiles,
  now: Temporal.Instant,
): Promise<void> {
  const silentSince = now.subtract({ minutes: settings.recording.abandonAfterMinutes });
  const lateAudioSince = silentSince.subtract({ hours: LATE_AUDIO_HOURS });
  const silent = await db
    .selectFrom("meeting")
    .select(["id", "status"])
    .where("lastContactAt", "<", formatInstant(silentSince))
    .where((eb) =>
      eb.or([
        eb("status", "=", "recording"),
        // A browser that crashed may send the rest of its audio once it is back, but no word that
        // this was all.
        eb("status", "=", "ready").and("lastContactAt", ">=", formatInstant(lateAudioSince)),
      ]),
    )
    .execute();
  for (const { id, status } of silent) {
    if (status === "recording") {
      log.warn({ meetingId: id }, "The recorder disappeared; processing what arrived");
    }
    await finishMeeting(db, now, id);
  }

  const expired = await db
    .selectFrom("meeting")
    .select("id")
    .where("audioDeletedAt", "is", null)
    .where("status", "in", ["ready", "failed"])
    .where(
      "startedAt",
      "<",
      formatInstant(now.subtract({ hours: settings.retention.audioDays * 24 })),
    )
    .execute();
  for (const { id } of expired) {
    // Marked only once it is true. If deleting fails, the next sweep tries again.
    await audioFiles.deleteAll(id);
    await db
      .updateTable("meeting")
      .set({ audioDeletedAt: formatInstant(now), hasPlayback: 0 })
      .where("id", "=", id)
      .execute();
    log.info({ meetingId: id }, "Old audio deleted");
  }

  for (const table of ["session", "invitation"] as const) {
    await db.deleteFrom(table).where("expiresAt", "<=", formatInstant(now)).execute();
  }
}

export function startSweeper(db: Kysely<Database>, audioFiles: AudioFiles, now: Clock) {
  const run = () =>
    sweep(db, audioFiles, now()).catch((error: unknown) => {
      log.error({ err: error }, "Sweep failed");
    });
  void run();
  const timer = setInterval(() => void run(), settings.retention.sweepEverySeconds * 1000);
  return { stop: () => clearInterval(timer) };
}
