import { settings } from "@tlaf/settings";
import createClient, { type Middleware } from "openapi-fetch";

import { hasAccess } from "#/shared/server-address.ts";
import { forgetAccount } from "#/shared/storage.ts";

import type { components, paths } from "#generated/api-schema.ts";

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

/** The browser does not let the extension talk to this server. Without this check, that would
 * look as if the server were down. */
export class NoAccessError extends Error {
  override name = "NoAccessError";
}

/** Our server answers with JSON or with nothing. */
const isOurs = ({ status, headers }: Response) =>
  status === 204 || headers.get("content-type")?.startsWith("application/json") === true;

const throwErrors = (server: string): Middleware => ({
  async onResponse({ response }) {
    if (response.ok && isOurs(response)) return;
    const body: unknown = await response.json().catch(() => null);
    const code =
      typeof body === "object" && body != null && "code" in body && typeof body.code === "string"
        ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Our server's own codes.
          (body.code as ErrorCode)
        : null;
    // Whichever request finds out: nobody may record offline for an account that is signed out.
    if (code === "signed_out") await forgetAccount(server);
    throw new ApiError(response.status, code);
  },
});

/** Signed in through the server's web app: the browser sends its cookie along. */
export function createApi(
  server: string,
  timeoutSeconds: number = settings.recording.uploadTimeoutSeconds,
) {
  const api = createClient<paths>({
    baseUrl: server,
    credentials: "include",
    async fetch(request) {
      if (!(await hasAccess(server))) throw new NoAccessError(`No access to ${server}`);
      return fetch(request, {
        // A recording must not follow the server to an address that nobody has confirmed.
        redirect: "error",
        signal: AbortSignal.timeout(timeoutSeconds * 1000),
      });
    },
  });
  api.use(throwErrors(server));
  return api;
}

type StartBody = paths["/api/recordings"]["post"]["requestBody"]["content"]["application/json"];

/**
 * Tells the server about a take. The answer is looked at closely: if something on the way answered
 * instead, with JSON of its own, the server would refuse all audio of a take it never heard of.
 */
export async function startTake(api: ReturnType<typeof createApi>, body: StartBody) {
  const { data, response } = await api.POST("/api/recordings", { body });
  if (typeof data?.meetingId !== "string") throw new ApiError(response.status, null);
  return data;
}
