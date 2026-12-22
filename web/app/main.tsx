import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createQueryClient } from "@/shared/api/query-client";

import { createAppRouter } from "./routes/-app-router";
import "./app.css";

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
