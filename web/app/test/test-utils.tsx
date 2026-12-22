import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";

import { createAppRouter } from "@/routes/-app-router";
import { createQueryClient } from "@/shared/api/query-client";

/**
 * Opens the whole app at a URL, with its real routes and shell, as a browser does. The history
 * shows where it ends up.
 */
export function renderApp(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] });
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createAppRouter(history)} />
    </QueryClientProvider>,
  );
  return { history, ...view };
}
