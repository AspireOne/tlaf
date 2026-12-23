import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createHearingWatch } from "./hearing-watch.ts";

const { unheardSpeechSeconds, silenceMinutes } = settings.recording;
const STEP_MS = 100;

type Scene = { speaking?: boolean; remote?: boolean; mic?: boolean; alone?: boolean };

/** Plays scenes one after another and returns what the watch said at the end of each. */
function arrange() {
  const watch = createHearingWatch();
  let nowMs = 0;
  let lastRemoteSoundMs = 0;
  let lastSoundMs = 0;
  return (seconds: number, { speaking, remote, mic, alone }: Scene) => {
    let trouble = null;
    for (const endMs = nowMs + seconds * 1000; nowMs < endMs;) {
      nowMs += STEP_MS;
      if (remote) lastRemoteSoundMs = nowMs;
      if (remote || mic) lastSoundMs = nowMs;
      trouble = watch.observe(nowMs, {
        ...{ lastRemoteSoundMs, lastSoundMs },
        isSpeaking: speaking ?? false,
        isAlone: alone ?? false,
      });
    }
    return trouble;
  };
}

test("people who speak without a sound are noticed soon, until they are heard", () => {
  const play = arrange();
  expect(play(60, { speaking: true, remote: true })).toBeNull();
  expect(play(unheardSpeechSeconds + 2, { speaking: true })).toBe("unheard-speech");
  expect(play(2, { speaking: true, remote: true })).toBeNull();
});

test("hearing only our own microphone does not hide that the others are not heard", () => {
  const play = arrange();
  for (let turn = 0; turn < 4; turn++) {
    play(unheardSpeechSeconds / 3, { speaking: true });
    play(20, { speaking: true, mic: true });
  }
  expect(play(1, {})).toBe("unheard-speech");
});

test("a long monologue of the person who records is no trouble", () => {
  expect(arrange()(600, { speaking: true, mic: true })).toBeNull();
});

test("indicators that light up a moment before and after each voice do not add up", () => {
  const play = arrange();
  let trouble = null;
  for (let turn = 0; turn < 100; turn++) {
    play(3, { speaking: true, remote: true });
    trouble = play(0.5, { speaking: true }) ?? trouble;
    play(2, {});
  }
  expect(trouble).toBeNull();
});

test("silence is only suspicious when it is long and somebody else is there", () => {
  const play = arrange();
  expect(play(silenceMinutes * 60 * 2, { alone: true })).toBeNull();
  expect(play(silenceMinutes * 60 - 1, {})).toBeNull();
  expect(play(2, {})).toBe("silence");
  expect(play(1, { mic: true })).toBeNull();
});
