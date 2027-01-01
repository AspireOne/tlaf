import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";

import { reloadOnAccountChange } from "@/shared/api/account-change";
import { createQueryClient } from "@/shared/api/query-client";

import { createAppRouter } from "./routes/-app-router";

// Otherwise zod probes `eval`, which the content security policy blocks and reports.
z.config({ jitless: true });

// Moves even for people who asked their system for less motion, in browsers that have this.
void navigator.preferences?.reducedMotion?.requestOverride?.("no-preference");

reloadOnAccountChange();

const queryClient = createQueryClient();
const router = createAppRouter();

const rootElement = document.getElementById("root");
if (rootElement == null) throw new Error("The #root element is missing from index.html.");

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
