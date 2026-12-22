import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
  type AnyRouter,
} from "@tanstack/react-router";
import { render, type RenderOptions } from "@testing-library/react";

import { createAppRouter } from "@/routes/-app-router";
import { createQueryClient } from "@/shared/api/query-client";

import type { ReactElement } from "react";

/**
 * Renders with the app's providers, inside a router so links work. A fresh QueryClient per
 * test keeps caches isolated.
 */
export async function renderWithProviders(ui: ReactElement, options?: RenderOptions) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory(),
  });
  await router.load();
  return renderRouter(router, options);
}

/**
 * Opens the whole app at a URL, with its real routes and shell, as a browser does. The history
 * shows where it ends up.
 */
export function renderApp(url: string) {
  const history = createMemoryHistory({ initialEntries: [url] });
  return { history, ...renderRouter(createAppRouter(history)) };
}

function renderRouter(router: AnyRouter, options?: RenderOptions) {
  const queryClient = createQueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
    options,
  );
}
