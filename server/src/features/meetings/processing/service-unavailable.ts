/**
 * The speech worker or the language model could not be asked at all. The work itself is fine, so
 * its job waits for the service instead of using up its attempts.
 */
export class ServiceUnavailableError extends Error {
  override name = "ServiceUnavailableError";
}
