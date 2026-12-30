import type { ContentfulStatusCode } from "hono/utils/http-status";

/** What went wrong, for the apps: they show their own Czech text for each code. */
export const ERROR_CODES = {
  invalid_request: 400,
  /** An app that wants to be connected does not say properly who it is. */
  unknown_app: 400,
  signed_out: 401,
  forbidden: 403,
  not_found: 404,
  already_recording: 409,
  email_taken: 409,
  processing: 409,
  audio_deleted: 410,
  redo_limit: 429,
  internal: 500,
  /** Not a refusal: the extension keeps the audio and tries again, as when the server is down. */
  storage_full: 507,
} as const satisfies Record<string, ContentfulStatusCode>;

export type ErrorCode = keyof typeof ERROR_CODES;

/** Thrown by domain code; the app answers with the code's status and `{ code, message }`. */
export class AppError extends Error {
  override name = "AppError";
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
