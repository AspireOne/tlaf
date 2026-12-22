import { useEffect, useEffectEvent } from "react";

import type { Player } from "./use-player";

export const SKIP_MS = 10_000;

/** Space plays and pauses, the arrows jump, unless a control has the keyboard. */
export function usePlayerKeys(player: Player, isEnabled: boolean): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (
      event.target instanceof Element &&
      event.target.closest("input, textarea, button, a, [role=menu], [role=dialog]") != null
    )
      return;
    if (event.key === " ") player.toggle();
    else if (event.key === "ArrowLeft") player.seek(player.currentMs - SKIP_MS);
    else if (event.key === "ArrowRight") player.seek(player.currentMs + SKIP_MS);
    else return;
    event.preventDefault();
  });

  useEffect(() => {
    if (!isEnabled) return;
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEnabled]);
}
