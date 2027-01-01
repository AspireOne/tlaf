import { useEffect, useEffectEvent } from "react";

import type { Player } from "./use-player";

export const SKIP_MS = 10_000;

/** Where the keys write, or move through something else. Left alone, the track would move by its
 * `step`, which is small so that clicks are exact. */
const KEEPS_KEYS = "input:not([type=range]), textarea, [role=menu], [role=dialog]";

/** Space plays and pauses, the arrows jump. Space on a button or a link still presses that. */
export function usePlayerKeys(player: Player, isEnabled: boolean): void {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(KEEPS_KEYS) != null) return;
    if (event.key === " " && target?.closest("button, a") == null) player.toggle();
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
