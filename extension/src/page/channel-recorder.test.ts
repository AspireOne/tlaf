import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { createChannelRecorder } from "./channel-recorder.ts";

import type { AudioPiece } from "#/shared/messages.ts";

const { sampleRate, preRollMs, hangoverMs, uploadEverySeconds } = settings.recording;
const BLOCK_MS = 64;
const BLOCK = (BLOCK_MS * sampleRate) / 1000;

/** Feeds a channel with sound and silence, block after block. */
function arrange() {
  const pieces: AudioPiece[] = [];
  const recorder = createChannelRecorder("remote-0", {
    nextSeq: () => pieces.length,
    emit: (piece) => pieces.push(piece),
  });
  let position = 0;
  function feed(ms: number, level: number) {
    for (let fed = 0; fed < ms; fed += BLOCK_MS) {
      recorder.push({ start: position, samples: new Float32Array(BLOCK).fill(level) });
      position += BLOCK;
    }
  }
  return {
    ...{ pieces, recorder },
    sound: (ms: number) => feed(ms, 0.5),
    silence: (ms: number) => feed(ms, 0),
    skip: (ms: number) => void (position += (ms * sampleRate) / 1000),
  };
}

const lengthMs = ({ samples }: AudioPiece) => (samples.length * 1000) / sampleRate;

test("silence is not sent", () => {
  const { pieces, recorder, silence } = arrange();
  silence(60_000);
  recorder.finish();
  expect(pieces).toEqual([]);
});

test("a sound is sent with the moment before it, so its first syllable survives", () => {
  const { pieces, sound, silence } = arrange();
  silence(6400);
  sound(640);
  silence(hangoverMs + BLOCK_MS);

  expect(pieces).toHaveLength(1);
  const [piece] = pieces;
  if (piece == null) throw new Error("There is one piece");
  expect(piece.startMs).toBeLessThanOrEqual(6400 - preRollMs);
  expect(piece.startMs + lengthMs(piece)).toBeGreaterThanOrEqual(6400 + 640 + hangoverMs);
  expect(piece.samples[Math.round(((6400 - piece.startMs) * sampleRate) / 1000)]).not.toBe(0);
});

test("long speech is sent in pieces that follow each other exactly", () => {
  const { pieces, recorder, sound } = arrange();
  sound(uploadEverySeconds * 1000 * 2.5);
  recorder.finish();

  expect(pieces).toHaveLength(3);
  const [first, second, third] = pieces;
  if (first == null || second == null || third == null) throw new Error("There are three pieces");
  expect(second.startMs).toBe(first.startMs + lengthMs(first));
  expect(third.startMs).toBe(second.startMs + lengthMs(second));
});

test("audio the browser skipped does not shift what follows", () => {
  const { pieces, recorder, sound, skip } = arrange();
  sound(1280);
  skip(3000);
  sound(1280);
  recorder.finish();

  expect(pieces.map(({ startMs }) => startMs)).toEqual([0, 1280 + 3000]);
});

test("the loudest samples are not wrapped around", () => {
  const pieces: AudioPiece[] = [];
  const recorder = createChannelRecorder("mic", {
    nextSeq: () => 0,
    emit: (piece) => pieces.push(piece),
  });
  recorder.push({ start: 0, samples: Float32Array.of(1.5, -1.5) });
  recorder.finish();

  expect(pieces[0]?.samples).toEqual(Int16Array.of(32_767, -32_767));
});

test("a piece whose handing over was cut off comes again under the same number", () => {
  const pieces: AudioPiece[] = [];
  let seq = 0;
  const recorder = createChannelRecorder("mic", {
    nextSeq: () => seq++,
    emit(piece) {
      pieces.push(piece);
      if (pieces.length === 1) throw new Error("The tab is closing");
    },
  });
  recorder.push({ start: 0, samples: new Float32Array(BLOCK).fill(0.5) });
  expect(() => recorder.finish()).toThrow("The tab is closing");
  recorder.finish();
  recorder.finish();
  expect(pieces).toHaveLength(2);
  expect(pieces[1]).toEqual(pieces[0]);
});
