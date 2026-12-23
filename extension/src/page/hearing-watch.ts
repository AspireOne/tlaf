import { settings } from "@tlaf/settings";

import type { SoundTrouble } from "#/shared/messages.ts";

const { unheardSpeechSeconds, silenceMinutes } = settings.recording;

/** Meet's indicators come a little later than the voice and stay a little longer. */
const INDICATOR_LAG_MS = 1000;

type Moment = {
  /** The latest sound of the others, and of anybody including the microphone. */
  lastRemoteSoundMs: number;
  lastSoundMs: number;
  /** Whether Meet shows anybody as speaking. */
  isSpeaking: boolean;
  /** With nobody else in the call, silence is what to expect. */
  isAlone: boolean;
};

/**
 * Notices that the recorder is deaf. The surest sign is Meet showing somebody speak while
 * nothing is heard. It holds until the others are heard: the person who records hears themselves
 * through the microphone, which proves nothing.
 */
export function createHearingWatch() {
  let previousMs = 0;
  let quietSinceMs = 0;
  let unheardMs = 0;
  let unheardUntilMs = 0;

  return {
    observe(nowMs: number, moment: Moment): SoundTrouble | null {
      const passedMs = nowMs - previousMs;
      previousMs = nowMs;
      quietSinceMs = moment.isAlone ? nowMs : Math.max(quietSinceMs, moment.lastSoundMs);
      if (moment.lastRemoteSoundMs > unheardUntilMs) unheardMs = 0;
      if (moment.isSpeaking && nowMs - moment.lastSoundMs > INDICATOR_LAG_MS) {
        unheardMs += passedMs;
        unheardUntilMs = nowMs;
      }
      if (unheardMs >= unheardSpeechSeconds * 1000) return "unheard-speech";
      return nowMs - quietSinceMs >= silenceMinutes * 60_000 ? "silence" : null;
    },
  };
}
