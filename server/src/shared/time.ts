/**
 * Formats an instant as an ISO 8601 UTC string with fixed millisecond precision, so stored
 * timestamps sort correctly as plain text.
 */
export function formatInstant(instant: Temporal.Instant): string {
  return instant.toString({ fractionalSecondDigits: 3 });
}

/** The current instant. Injected everywhere, so tests do not depend on the real time. */
export type Clock = () => Temporal.Instant;
