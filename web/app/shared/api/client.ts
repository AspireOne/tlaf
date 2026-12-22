import createFetchClient from "openapi-fetch";
import createQueryClient from "openapi-react-query";

import type { components, paths } from "@generated/api/schema";

export type ErrorCode = components["schemas"]["Error"]["code"] | "unreachable";

/** Thrown by every failed request. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.code = code;
  }
}

/** Whether the server answered with a no. What was read before must then not be shown anymore. */
export function isRefusal(error: unknown): boolean {
  return error instanceof ApiError && error.code !== "unreachable" && error.code !== "internal";
}

/** Typed client for the server's OpenAPI contract. The dev server proxies `/api` to the server. */
const apiClient = createFetchClient<paths>({ baseUrl: globalThis.location.origin });

apiClient.use({
  async onResponse({ request, schemaPath, response }) {
    if (response.ok) return;
    const body: unknown = await response.json().catch(() => null);
    // A proxy in front of the server answers without our error body.
    const code =
      typeof body === "object" && body != null && "code" in body && typeof body.code === "string"
        ? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The contract lists the codes.
          (body.code as ErrorCode)
        : "unreachable";
    throw new ApiError(code, `${request.method} ${schemaPath} answered ${response.status}`);
  },
  onError({ request, schemaPath, error }) {
    if (request.signal.aborted) return;
    return new ApiError("unreachable", `${request.method} ${schemaPath} failed`, { cause: error });
  },
});

/** TanStack Query bindings for `apiClient`: `$api.useQuery("get", "/api/health")`. */
export const $api = createQueryClient(apiClient);
