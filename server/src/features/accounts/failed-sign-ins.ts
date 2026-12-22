import { settings } from "@tlaf/settings";

import type { Clock } from "#/shared/time.ts";

const { maxFailedSignIns, failedSignInWindowMinutes } = settings.accounts;

/** Slows password guessing down. In memory: a restart forgives, which is fine at this scale. */
export function createFailedSignIns(now: Clock) {
  const failures = new Map<string, number[]>();

  function recent(email: string): number[] {
    const since = now().subtract({ minutes: failedSignInWindowMinutes }).epochMilliseconds;
    const times = (failures.get(email) ?? []).filter((time) => time > since);
    if (times.length === 0) failures.delete(email);
    return times;
  }

  return {
    isBlocked: (email: string) => recent(email).length >= maxFailedSignIns,
    record: (email: string) =>
      void failures.set(email, [...recent(email), now().epochMilliseconds]),
    clear: (email: string) => void failures.delete(email),
  };
}
