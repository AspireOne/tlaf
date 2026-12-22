/** Text the way search compares it, so that "schuzka" finds "Schůzka". */
export const toSearchText = (text: string): string =>
  text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();
