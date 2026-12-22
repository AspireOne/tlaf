import { createRouter, type RouterHistory } from "@tanstack/react-router";

import { routeTree } from "@generated/route-tree.gen";

/** The app's router; tests pass a history of their own. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    // Without this, values that a route's `validateSearch` leaves out still reach its page.
    search: { strict: true },
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
