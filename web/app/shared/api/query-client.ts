import {
  MutationCache,
  QueryCache,
  QueryClient,
  type QueryClientConfig,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";

const MAX_RETRIES = 2;
/** Says whose data the server returns. */
const ME = "/api/me";

/**
 * The app's query client. After any successful change it refetches what is on screen. Failed
 * changes show why, unless the form shows it itself (`meta.inlineError`).
 */
export function createQueryClient(config: QueryClientConfig = {}): QueryClient {
  let userId: unknown = null;
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Asking again only helps when the server was not reached.
        retry: (failures, error) =>
          error instanceof ApiError && error.code === "unreachable" && failures < MAX_RETRIES,
      },
    },
    ...config,
    queryCache: new QueryCache({
      onSuccess(data, { queryKey }) {
        if (queryKey[1] !== ME || typeof data !== "object" || data == null || !("id" in data))
          return;
        // Another account signed in, in another tab for example. What was read is not theirs.
        if (userId != null && userId !== data.id) {
          client.removeQueries({ predicate: (query) => query.queryKey[1] !== ME });
        }
        userId = data.id;
      },
    }),
    mutationCache: new MutationCache({
      onSuccess: () => client.invalidateQueries(),
      onError: (error, _variables, _context, mutation) => {
        if (mutation.meta?.["inlineError"] === true) return;
        toast.error(errorMessage(error));
      },
    }),
  });
  return client;
}
