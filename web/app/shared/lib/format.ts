import { vocative } from "czech-vocative";

const LOCALE = "cs-CZ";

const DAY = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" });
const DAY_WITH_YEAR = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit" });

/** "dnes", "včera", "pondělí 14. prosince", or a date with its year when it was another one. */
export function formatDay(instant: string, now = new Date()): string {
  const date = new Date(instant);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "dnes";
  if (date.toDateString() === yesterday.toDateString()) return "včera";
  return (date.getFullYear() === now.getFullYear() ? DAY : DAY_WITH_YEAR).format(date);
}

/** "středa 23. prosince" */
export const formatToday = (now = new Date()) => DAY.format(now);

/** An academic title: "Ing.", "MUDr.", "Ph.D.", but not an initial like "J." */
const TITLE = /^\p{L}{2,}.*\.$/u;

/** "Dobré ráno, Matěji" for "Matěj Pešl" or "Ing. Matěj Pešl" */
export function greeting(name: string, now = new Date()): string {
  const words = name.trim().split(/\s+/u);
  const firstName = words.find((word) => !TITLE.test(word)) ?? name;
  return `${salutation(now.getHours())}, ${vocative(firstName)}`;
}

function salutation(hour: number): string {
  if (hour >= 4 && hour < 10) return "Dobré ráno";
  return hour >= 10 && hour < 18 ? "Dobrý den" : "Dobrý večer";
}

/** "23. prosince 2026" */
export const formatDate = (instant: string) => DAY_WITH_YEAR.format(new Date(instant));

export const formatGigabytes = (bytes: number) =>
  `${Math.round(bytes / 1e9).toLocaleString(LOCALE)}\u00A0GB`;

/** "1,3" */
export const formatDecimal = (value: number) => value.toLocaleString(LOCALE);

export const formatTime = (instant: string) => TIME.format(new Date(instant));

/** A position in a recording: "4:07", "1:02:33". */
export function formatTimestamp(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

/** How long something took: "pod minutu", "48 min", "1 h 5 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes === 0) return "pod minutu";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(" ");
}

/** A part of a whole: "24 %", or "< 1 %" for somebody who said a word. */
export const formatShare = (share: number) =>
  share > 0 && share < 0.005 ? "< 1\u00A0%" : `${Math.round(share * 100)}\u00A0%`;
