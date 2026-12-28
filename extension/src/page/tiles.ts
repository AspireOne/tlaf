import { MAX_NAME_LENGTH } from "#/shared/name-length.ts";

export type Tile = { deviceId: string; name: string | null; isSpeaking: boolean };

/**
 * The classes Meet gives a tile's sound indicator, one per loudness step. They are generated
 * names, but have stayed the same for years; docs/google-meet.md tells how to find new ones.
 */
const SPEAKING = [".HX2H7", ".OgVli", ".Oaajhc", ".wEsLMd"].join(",");

/** Reads the participants Meet shows. One participant can have several tiles. */
export function readTiles(root: ParentNode): Tile[] {
  const tiles = new Map<string, Tile>();
  for (const element of root.querySelectorAll("[data-participant-id]")) {
    const deviceId = element.getAttribute("data-participant-id");
    if (deviceId == null || deviceId === "") continue;
    const tile = tiles.get(deviceId) ?? { deviceId, name: null, isSpeaking: false };
    tile.name ??= readName(element);
    tile.isSpeaking ||= element.matches(SPEAKING) || element.querySelector(SPEAKING) != null;
    tiles.set(deviceId, tile);
  }
  return [...tiles.values()];
}

/** Meet marks names as not to be translated. So are its icons, which are words in an icon font. */
function readName(tile: Element): string | null {
  for (const element of tile.querySelectorAll("span.notranslate")) {
    const isIcon = element.matches(".google-symbols, .google-material-icons, [aria-hidden=true]");
    const name = element.textContent.trim();
    if (!isIcon && name !== "") return name.slice(0, MAX_NAME_LENGTH);
  }
  return null;
}
