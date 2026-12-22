import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { nextSlice } from "./next-slice.ts";

const MAX_MS = settings.transcription.maxSliceSeconds * 1000;

const chunk = (startMs: number, endMs: number) => ({ startMs, endMs });

test("a pause ends the slice, so a sentence is never joined with the one after it", () => {
  const chunks = [chunk(0, 5000), chunk(5000, 8000), chunk(20_000, 25_000)];

  expect(nextSlice(chunks, 0, 25_000)).toEqual({
    chunks: chunks.slice(0, 2),
    ...{ startMs: 0, endMs: 8000, isFinal: true, isCut: false },
  });
});

test("speech is not final while the recorder may still hold its continuation", () => {
  const chunks = [chunk(0, 5000)];
  const continuationSentMs = 5000 + settings.recording.uploadEverySeconds * 1000;

  expect(nextSlice(chunks, 0, continuationSentMs)).toMatchObject({ isFinal: false });
  expect(nextSlice(chunks, 0, continuationSentMs + 1000)).toMatchObject({ isFinal: true });
  expect(nextSlice(chunks, 0, null)).toMatchObject({ isFinal: true });
});

test("continues inside a chunk that was only partly transcribed", () => {
  const chunks = [chunk(0, 5000), chunk(5000, 10_000)];

  expect(nextSlice(chunks, 3000, null)).toMatchObject({ chunks, startMs: 3000, endMs: 10_000 });
});

test("a long monologue is taken in parts", () => {
  const chunks = [chunk(0, MAX_MS), chunk(MAX_MS, MAX_MS + 5000)];

  expect(nextSlice(chunks, 0, null)).toEqual({
    chunks: chunks.slice(0, 1),
    ...{ startMs: 0, endMs: MAX_MS, isFinal: false, isCut: true },
  });
});

test("there is nothing to do once everything is transcribed", () => {
  expect(nextSlice([chunk(0, 5000)], 5000, null)).toBeNull();
});
