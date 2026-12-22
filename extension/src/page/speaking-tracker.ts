import { settings } from "@tlaf/settings";

import type { Activity } from "#/shared/messages.ts";
import type { Tile } from "./tiles.ts";

type OpenSpan = { startMs: number; endMs: number };

/**
 * Collects who Meet shows as speaking, and when. `take` returns what is new since the last
 * call. Somebody still speaking is included every time, with the same start and a later end.
 */
export function createSpeakingTracker() {
  const open = new Map<string, OpenSpan>();
  let closed: Activity["speaking"] = [];
  const sentNames = new Map<string, string>();
  const newNames = new Map<string, string>();

  return {
    observe(tiles: readonly Tile[], nowMs: number): void {
      for (const { deviceId, name } of tiles) {
        if (name != null && sentNames.get(deviceId) !== name) newNames.set(deviceId, name);
      }
      const speaking = new Set(tiles.filter((tile) => tile.isSpeaking).map((t) => t.deviceId));
      for (const [deviceId, span] of open) {
        if (speaking.has(deviceId)) continue;
        closed.push({ deviceId, startMs: span.startMs, endMs: nowMs });
        open.delete(deviceId);
      }
      for (const deviceId of speaking) {
        const span = open.get(deviceId);
        if (span == null) open.set(deviceId, { startMs: nowMs, endMs: nowMs });
        else span.endMs = nowMs;
      }
    },

    take(untilMs: number): Activity {
      const activity: Activity = {
        untilMs,
        participants: [...newNames].map(([deviceId, name]) => ({ deviceId, name })),
        speaking: [...closed, ...[...open].map(([deviceId, span]) => ({ deviceId, ...span }))],
      };
      for (const [deviceId, name] of newNames) sentNames.set(deviceId, name);
      newNames.clear();
      closed = [];
      return activity;
    },
  };
}

/** How often the tracker should observe, in milliseconds. */
export const SPEAKING_POLL_MS = settings.recording.speakingPollMs;
