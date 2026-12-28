import type { Clock } from "#/shared/time.ts";

type Entry = { at: Temporal.Instant };
type Reservation = { cancel: () => void } | { retryAt: Temporal.Instant };

/** Reserve before awaiting work so parallel requests share the same rolling allowance. */
export function createDailyLimit(now: Clock, limit: number) {
  const entries = new Map<number, Entry[]>();

  return (userId: number): Reservation => {
    const entry = { at: now() };
    const dayAgo = entry.at.subtract({ hours: 24 });
    const recent = (entries.get(userId) ?? []).filter(
      ({ at }) => Temporal.Instant.compare(at, dayAgo) > 0,
    );
    const [oldest] = recent;
    if (oldest != null && recent.length >= limit) {
      return { retryAt: oldest.at.add({ hours: 24 }) };
    }
    entries.set(userId, [...recent, entry]);
    return {
      cancel() {
        entries.set(userId, entries.get(userId)?.filter((other) => other !== entry) ?? []);
      },
    };
  };
}
