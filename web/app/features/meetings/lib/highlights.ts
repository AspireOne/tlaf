type Moment = { atMs: number };

/** The moment closest to this one, or undefined when none is within `reachMs`. */
export function findNearest<T extends Moment>(
  moments: readonly T[],
  ms: number,
  reachMs: number,
): T | undefined {
  const distance = ({ atMs }: Moment) => Math.abs(atMs - ms);
  return moments
    .filter((moment) => distance(moment) <= reachMs)
    .toSorted((a, b) => distance(a) - distance(b))[0];
}
