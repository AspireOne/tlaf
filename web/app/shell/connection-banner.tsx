import { useQueryClient } from "@tanstack/react-query";
import { WifiOffIcon } from "lucide-react";
import { useEffect } from "react";

import { $api } from "@/shared/api/client";

const CHECK_MS = 20_000;

/** Says that what is on the page may be out of date. Pages keep showing what they last read. */
export function ConnectionBanner() {
  const { isError } = $api.useQuery("get", "/api/health", undefined, {
    refetchInterval: CHECK_MS,
  });
  const queryClient = useQueryClient();
  // Runs when the server is back: this effect only cleans up after an outage.
  useEffect(() => {
    if (!isError) return undefined;
    return () => void queryClient.invalidateQueries();
  }, [isError, queryClient]);
  if (!isError) return null;
  return (
    <p
      role="status"
      className="flex animate-in items-center justify-center gap-2 bg-foreground px-4 py-2 text-center text-sm text-background fade-in"
    >
      <WifiOffIcon aria-hidden className="size-4 shrink-0" />
      Server neodpovídá. Stránka se obnoví sama, až bude zpátky.
    </p>
  );
}
