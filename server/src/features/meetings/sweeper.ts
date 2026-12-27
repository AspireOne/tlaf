import { settings } from "@tlaf/settings";

import { readServerSettings } from "#/shared/db/server-settings.ts";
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
  // In one transaction, so that no recorder comes back between the look and the end.
  await db.transaction().execute(async (trx) => {
    const silent = await trx
      .selectFrom("meeting")
      .select(["id", "status"])
      .where("lastContactAt", "<", formatInstant(silentSince))
      .where((eb) =>
        eb.or([
          eb("status", "=", "recording"),
          // A browser that crashed may send the rest of its audio once it is back, but no word
          // that this was all.
          eb("status", "=", "ready").and("lastContactAt", ">=", formatInstant(lateAudioSince)),
        ]),
      )
      .execute();
    for (const { id, status } of silent) {
      if (status === "recording") {
        log.warn({ meetingId: id }, "The recorder disappeared; processing what arrived");
      }
      await finishMeeting(trx, now, id);
    }
  });

  const { audioDays } = await readServerSettings(db);
  await db
    .updateTable("meeting")
    .set({ audioDeletedAt: formatInstant(now), hasPlayback: 0 })
    .where("audioDeletedAt", "is", null)
    // The notes need no audio, and may wait for DeepSeek for a long time.
    .where("status", "in", ["summarizing", "ready", "failed"])
    // Not since the call: a recording can wait in a browser for longer than that.
    .where("lastContactAt", "<", formatInstant(now.subtract({ hours: audioDays * 24 })))
    .execute();

  for (const table of ["session", "invitation"] as const) {
    await db.deleteFrom(table).where("expiresAt", "<=", formatInstant(now)).execute();
  }
  await deleteUnwantedAudio(db, audioFiles);
}

/** Deletes the files of every meeting that is gone or whose audio has expired. */
async function deleteUnwantedAudio(db: Kysely<Database>, audioFiles: AudioFiles): Promise<void> {
  // Listed first: a meeting exists before its files do.
  const withFiles = await audioFiles.listMeetings();
  const wanted = await db
    .selectFrom("meeting")
    .select("id")
    .where("audioDeletedAt", "is", null)
    .execute();
  for (const id of new Set(withFiles).difference(new Set(wanted.map((meeting) => meeting.id)))) {
    try {
      await audioFiles.deleteAll(id);
      log.info({ meetingId: id }, "Audio deleted");
    } catch (error) {
      log.error({ err: error, meetingId: id }, "Audio could not be deleted; trying again later");
    }
  }
}

export function startSweeper(db: Kysely<Database>, audioFiles: AudioFiles, now: Clock) {
  const run = () =>
    sweep(db, audioFiles, now()).catch((error: unknown) => {
      log.error({ err: error }, "Sweep failed");
    });
  void run();
  const timer = setInterval(() => void run(), settings.sweeper.everySeconds * 1000);
  return { stop: () => clearInterval(timer) };
}
