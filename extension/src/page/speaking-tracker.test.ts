import { expect, test } from "vitest";

import { createSpeakingTracker } from "./speaking-tracker.ts";

const tile = (deviceId: string, isSpeaking: boolean, name: string | null = deviceId) => ({
  ...{ deviceId, isSpeaking, name },
});

test("somebody still speaking is reported again with the same start and a later end", () => {
  const tracker = createSpeakingTracker();
  tracker.observe([tile("anna", true)], 1000);
  tracker.observe([tile("anna", true)], 2000);
  expect(tracker.take(2000).speaking).toEqual([{ deviceId: "anna", startMs: 1000, endMs: 2000 }]);

  tracker.observe([tile("anna", false)], 3000);
  expect(tracker.take(3000).speaking).toEqual([{ deviceId: "anna", startMs: 1000, endMs: 3000 }]);
  expect(tracker.take(4000).speaking).toEqual([]);
});

test("somebody who leaves in the middle of a sentence stops speaking", () => {
  const tracker = createSpeakingTracker();
  tracker.observe([tile("anna", true)], 1000);
  tracker.observe([], 1500);

  expect(tracker.take(5000).speaking).toEqual([{ deviceId: "anna", startMs: 1000, endMs: 1500 }]);
});

test("names are reported once, and again when they change", () => {
  const tracker = createSpeakingTracker();
  const names = () => tracker.take(0).participants.map(({ name }) => name);
  tracker.observe([tile("d1", false, null)], 0);
  expect(names()).toEqual([]);
  tracker.observe([tile("d1", false, "Anna")], 0);
  expect(names()).toEqual(["Anna"]);
  tracker.observe([tile("d1", false, "Anna")], 0);
  expect(names()).toEqual([]);
  tracker.observe([tile("d1", false, "Anna Nová")], 0);
  expect(names()).toEqual(["Anna Nová"]);
});
