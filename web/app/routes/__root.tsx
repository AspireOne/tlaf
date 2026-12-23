import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { cn } from "cn";

import { buttonVariants } from "@/shared/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/ui/empty";
import { Toaster } from "@/shared/ui/sonner";
import { TooltipProvider } from "@/shared/ui/tooltip";

export const Route = createRootRoute({
  component: () => (
    <TooltipProvider>
      <Outlet />
      <Toaster />
    </TooltipProvider>
  ),
  notFoundComponent: () => (
    <main>
      <Empty className="py-24">
        <EmptyHeader>
          <EmptyTitle className="text-lg">
            <h1>Tahle stránka neexistuje</h1>
          </EmptyTitle>
          <EmptyDescription>Odkaz je možná neúplný.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link to="/" className={cn(buttonVariants({ variant: "outline" }))}>
            Na přehled
          </Link>
        </EmptyContent>
      </Empty>
    </main>
  ),
});
