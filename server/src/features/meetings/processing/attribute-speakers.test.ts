import { settings } from "@tlaf/settings";
import { expect, test } from "vitest";

import { attributeSpeakers, type SpeakingSpan, type SpokenSegment } from "./attribute-speakers.ts";

const { indicatorOnDelayMs, indicatorOffDelayMs } = settings.attribution;

let nextId = 1;
function says(channel: string, startMs: number, endMs: number): SpokenSegment {
  return { id: nextId++, channel, startMs, endMs };
}

/** Meet's indicator for somebody whose voice sounds in this time. */
function lights(deviceId: string, startMs: number, endMs: number): SpeakingSpan {
  return { deviceId, startMs: startMs + indicatorOnDelayMs, endMs: endMs + indicatorOffDelayMs };
}

test("names people by their indicator when Meet reuses a channel for somebody else", () => {
  const anna = says("remote-0", 0, 4000);
  const boris = says("remote-0", 6000, 9000);

  const speakers = attributeSpeakers(
    [anna, boris],
    [lights("anna", 0, 4000), lights("boris", 6000, 9000)],
  );

  expect(speakers).toEqual(
    new Map([
      [anna.id, "anna"],
      [boris.id, "boris"],
    ]),
  );
});

test("tells apart two people who talk over each other", () => {
  const anna = says("remote-0", 0, 10_000);
  const boris = says("remote-1", 3000, 9000);

  const speakers = attributeSpeakers(
    [anna, boris],
    [lights("anna", 0, 10_000), lights("boris", 3000, 9000)],
  );

  expect(speakers.get(anna.id)).toBe("anna");
  expect(speakers.get(boris.id)).toBe("boris");
});

test("tells people apart who take turns quickly on one channel", () => {
  const question = says("remote-0", 0, 3000);
  const answer = says("remote-0", 3200, 6000);

  const speakers = attributeSpeakers(
    [question, answer],
    [lights("anna", 0, 3000), lights("boris", 3200, 6000)],
  );

  expect([speakers.get(question.id), speakers.get(answer.id)]).toEqual(["anna", "boris"]);
});

test("finds everybody's turns throughout a long call", () => {
  const turns = Array.from({ length: 50 }, (_, i) => says("remote-0", i * 5000, i * 5000 + 4000));
  const nameOf = (i: number) => (i % 2 === 0 ? "anna" : "boris");

  const speakers = attributeSpeakers(
    turns,
    turns.map(({ startMs, endMs }, i) => lights(nameOf(i), startMs, endMs)),
  );

  expect(turns.map(({ id }) => speakers.get(id))).toEqual(turns.map((_, i) => nameOf(i)));
});

test("one long light names every sentence of a monologue", () => {
  const sentences = [0, 1, 2, 3, 4].map((i) => says("remote-0", i * 20_000, i * 20_000 + 19_000));

  const speakers = attributeSpeakers(sentences, [lights("anna", 0, 100_000)]);

  expect([...speakers.values()]).toEqual(sentences.map(() => "anna"));
});

test("a short answer without an indicator belongs to the channel's last speaker", () => {
  const sentence = says("remote-0", 0, 4000);
  const yes = says("remote-0", 6000, 6300);

  const speakers = attributeSpeakers([sentence, yes], [lights("anna", 0, 4000)]);

  expect(speakers.get(yes.id)).toBe("anna");
});

test("the recorder's own indicator never names somebody on a remote channel", () => {
  const own = says("mic", 0, 5000);
  const interjection = says("remote-0", 1000, 4500);

  const speakers = attributeSpeakers([own, interjection], [lights("me", 0, 5000)]);

  expect(speakers).toEqual(new Map([[own.id, "me"]]));
});

test("stays silent about speech that nobody's indicator explains", () => {
  const segment = says("remote-0", 0, 4000);

  expect(attributeSpeakers([segment], [lights("anna", 60_000, 65_000)])).toEqual(new Map());
});
