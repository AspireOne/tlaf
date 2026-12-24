import { cn } from "cn";

import { buttonVariants } from "@/shared/ui/button";

import { CONNECT_URL } from "./use-extension";

/** Leads to the extension's own page, because only there can people connect it. */
export function ConnectButton({ variant }: { variant?: "default" | "outline" }) {
  return (
    <a href={CONNECT_URL} className={cn(buttonVariants({ variant }))}>
      Připojit rozšíření
    </a>
  );
}
