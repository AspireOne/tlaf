import { cn } from "cn";
import { useState } from "react";

/** The waveform it turns into. What the variables mean is in semicolon.css; index.html has a copy. */
const BARS = [
  {
    x: 18,
    y: 52.5,
    height: 36,
    className: "fill-current [--beat:-0.1s] [--drop:0.33] [--x:-40px]",
  },
  {
    x: 38,
    y: 38.5,
    height: 64,
    className: "fill-current [--beat:-0.5s] [--drop:0.19] [--x:-20px]",
  },
  { x: 78, y: 34.5, height: 72, className: "fill-current [--beat:-0.7s] [--drop:0.17] [--x:20px]" },
  { x: 98, y: 50.5, height: 40, className: "fill-current [--beat:-0.3s] [--drop:0.3] [--x:40px]" },
  { x: 58, y: 24.5, height: 92, className: "fill-live [--beat:-0.2s] [--drop:0.13] [--x:0px]" },
];

/**
 * The mark from the logo, in the color of the text around it. Only decorates. Once it is moving,
 * it always finishes the cycle, so that it never jumps.
 */
export function Semicolon({
  isMoving = false,
  startsMoving = false,
  className,
}: {
  isMoving?: boolean;
  /** Moves for one cycle when it appears. */
  startsMoving?: boolean;
  /** May set the variables that say how it moves, see semicolon.css. */
  className?: string;
}) {
  const [wasMoving, setWasMoving] = useState(isMoving);
  const [isRunning, setIsRunning] = useState(isMoving || startsMoving);
  if (isMoving !== wasMoving) {
    setWasMoving(isMoving);
    if (isMoving) setIsRunning(true);
  }
  return (
    <svg
      aria-hidden
      viewBox="46 26 36 89"
      className={cn(isRunning && "semicolon-moving", className)}
    >
      {isRunning &&
        BARS.map(({ className: look, ...rect }) => (
          <g key={rect.x} className={cn("bar", look)}>
            <rect {...rect} width={12} rx={6} />
          </g>
        ))}
      <path
        className="tail"
        d="M48 76h32v10c0 14-8 24-22 29l-6-9c8-3 12-8 12-14H48z"
        fill="currentColor"
      />
      <circle
        className="dot fill-live"
        cx="64"
        cy="42"
        r="16"
        onAnimationIteration={() => !isMoving && setIsRunning(false)}
        onAnimationEnd={() => setIsRunning(false)}
      />
    </svg>
  );
}
