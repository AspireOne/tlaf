import { MutationCache, QueryClient, type QueryClientConfig } from "@tanstack/react-query";
import { toast } from "sonner";

import { ApiError } from "@/shared/api/client";
import { errorMessage } from "@/shared/api/error-message";

const MAX_RETRIES = 2;

/**
 * The app's query client. After any successful change it refetches what is on screen. Failed
 * changes show why, unless the form shows it itself (`meta.inlineError`).
 */
export function createQueryClient(config: QueryClientConfig = {}): QueryClient {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Asking again only helps when the server was not reached.
        retry: (failures, error) =>
          error instanceof ApiError && error.code === "unreachable" && failures < MAX_RETRIES,
      },
    },
    ...config,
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
