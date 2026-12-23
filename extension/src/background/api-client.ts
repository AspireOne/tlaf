import { settings } from "@tlaf/settings";
import createClient, { type Middleware } from "openapi-fetch";

import type { components, paths } from "#generated/api-schema.ts";

/** The address of the app this build of the extension belongs to; `scripts/build.ts` fills it in. */
declare const APP_URL: string;

export type ErrorCode = components["schemas"]["Error"]["code"];

/**
 * The server refused or failed. `code` is null when something else answered, such as a proxy or a
 * hotel's sign-in page, whatever status it claims.
 */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly code: ErrorCode | null;

  constructor(status: number, code: ErrorCode | null) {
    super(`The server answered ${status} (${code ?? "no code"})`);
    this.status = status;
    this.code = code;
  }
}

/** Our server answers with JSON or with nothing. */
const isOurs = ({ status, headers }: Response) =>
  status === 204 || headers.get("content-type")?.startsWith("application/json") === true;

const throwErrors: Middleware = {
  async onResponse({ response }) {
    if (response.ok && isOurs(response)) return;
    const body: unknown = await response.json().catch(() => null);
    const code =
      typeof body === "object" && body != null && "code" in body && typeof body.code === "string"
        ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Our server's own codes.
          (body.code as ErrorCode)
        : null;
    throw new ApiError(response.status, code);
  },
};

/** Signed in through the web app: the browser sends its cookie along. */
export const api = createClient<paths>({
  baseUrl: APP_URL,
  credentials: "include",
  fetch: (request) =>
    fetch(request, {
      signal: AbortSignal.timeout(settings.recording.uploadTimeoutSeconds * 1000),
    }),
});
api.use(throwErrors);

export const appUrl = (path: string) => new URL(path, APP_URL).href;
