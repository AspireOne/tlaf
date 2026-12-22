// @vitest-environment jsdom
import { expect, test } from "vitest";

import { readTiles } from "./tiles.ts";

/** Meet's markup, reduced to what the recorder relies on. */
function render(html: string): ParentNode {
  document.body.innerHTML = html;
  return document;
}

test("reads names, not the icons that are marked the same way", () => {
  const root = render(`
    <div data-participant-id="spaces/x/devices/1">
      <span class="google-symbols notranslate">devices</span>
      <span class="notranslate">Anna Nová</span>
      <div class="IisKdb gjg47c"></div>
    </div>`);

  expect(readTiles(root)).toEqual([
    { deviceId: "spaces/x/devices/1", name: "Anna Nová", isSpeaking: false },
  ]);
});

test("a participant with several tiles speaks when any of them lights up", () => {
  const root = render(`
    <div data-participant-id="d1"><div class="DYfzY gjg47c"></div></div>
    <div data-participant-id="d1">
      <span class="notranslate">Anna</span><div class="DYfzY OgVli"></div>
    </div>`);

  expect(readTiles(root)).toEqual([{ deviceId: "d1", name: "Anna", isSpeaking: true }]);
});
