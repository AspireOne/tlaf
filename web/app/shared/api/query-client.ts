import {
  MutationCache,
  QueryCache,
  QueryClient,
  type QueryClientConfig,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError, isRefusal } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";

const MAX_RETRIES = 2;
/** Says whose data the server returns. */
const ME = "/api/me";

/**
 * The app's query client. After any successful change it refetches what is on screen. Failed
 * changes show why. What was read stays on screen while the server cannot be reached, but not once
 * it refuses to give it out.
 */
export function createQueryClient({ defaultOptions }: QueryClientConfig = {}): QueryClient {
  let userId: unknown = null;
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      // Tries even when the browser says that it is offline: the server may run on this computer.
      // Otherwise requests would wait silently instead of failing.
      mutations: { networkMode: "always", ...defaultOptions?.mutations },
      queries: {
        networkMode: "always",
        // Off by default in this mode.
        refetchOnReconnect: true,
        // Asking again only helps when the server was not reached.
        retry: (failures, error) =>
          error instanceof ApiError && error.code === "unreachable" && failures < MAX_RETRIES,
        ...defaultOptions?.queries,
      },
    },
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
      onError(error, query) {
        if (!isRefusal(error)) return;
        // Forgotten for good: during a later outage it would otherwise come back.
        query.setState({ data: undefined });
        // Somebody was signed out, or is no administrator anymore. The whole app should know.
        const isAboutThem = error.code === "signed_out" || error.code === "forbidden";
        if (isAboutThem && query.queryKey[1] !== ME) {
          void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] === ME });
        }
      },
    }),
    mutationCache: new MutationCache({
      onSuccess: () => client.invalidateQueries(),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  });
  return client;
}
