import { ApiError, type ErrorCode } from "@/shared/api/client";

const FALLBACK = "Něco se pokazilo. Zkuste to znovu.";

const MESSAGES: Record<ErrorCode, string> = {
  invalid_request: "Zkontrolujte prosím vyplněné údaje.",
  signed_out: "Nejdřív se přihlaste.",
  forbidden: "Na tohle nemáte oprávnění.",
  not_found: "Tohle už neexistuje, nebo k tomu nemáte přístup.",
  already_recording: "Tento hovor už nahrává někdo jiný.",
  email_taken: "Tenhle člověk už účet má.",
  processing: "Schůzka se ještě zpracovává.",
  audio_deleted: "Zvuk této schůzky už byl smazán.",
  internal: FALLBACK,
  unreachable: "Server neodpovídá. Zkontrolujte připojení a zkuste to znovu.",
};

/** What to tell people about a failed request. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? MESSAGES[error.code] : FALLBACK;
}
