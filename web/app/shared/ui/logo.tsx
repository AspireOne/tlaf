import { cn } from "cn";
import { useState, type PointerEvent } from "react";

import { Semicolon } from "./semicolon";

/** The mark with the name of the app. The mark moves once when pointed at. */
export function Logo({
  startsMoving = false,
  className,
}: {
  /** Whether it also moves when the page opens. */
  startsMoving?: boolean;
  className?: string;
}) {
  const [isPointedAt, setIsPointedAt] = useState(false);
  return (
    <span
      className={cn("flex items-center gap-2.5 font-heading text-xl font-bold", className)}
      onPointerEnter={({ pointerType }: PointerEvent) => setIsPointedAt(pointerType === "mouse")}
      onPointerLeave={() => setIsPointedAt(false)}
    >
      {/* Skips the rest at the start of the cycle, to answer at once, and keeps off the name. */}
      <Semicolon
        isMoving={isPointedAt}
        startsMoving={startsMoving}
        className="h-7 [--cycles:1] [--spread:0.78] [--wait:-0.7s]"
      />
      <span>Tl;Af</span>
    </span>
  );
}
