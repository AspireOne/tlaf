import { createRootRoute, Outlet } from "@tanstack/react-router";

import { Toaster } from "@/shared/ui/sonner";

export const Route = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <Toaster />
    </>
  ),
  notFoundComponent: () => (
    <p className="px-4 py-24 text-center text-lg text-muted-foreground">
      Tahle stránka neexistuje.
    </p>
  ),
});
