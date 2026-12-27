import { cn } from "cn";

const BARS = [
  { height: "45%", delay: "-0.9s" },
  { height: "100%", delay: "-0.3s" },
  { height: "65%", delay: "-1.4s" },
  { height: "85%", delay: "-0.6s" },
];

/** Moves while something goes on with a meeting: coral for recording, indigo for the rest. */
export function Waveform({ isRecording }: { isRecording: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-11 shrink-0 items-center justify-center gap-0.75 rounded-lg",
        isRecording ? "bg-live/12 text-live" : "bg-link-soft text-link",
      )}
    >
      {BARS.map(({ height, delay }) => (
        <span key={delay} className="flex h-5 items-center">
          <span
            className="w-0.75 animate-sound rounded-full bg-current"
            style={{ height, animationDelay: delay }}
          />
        </span>
      ))}
    </span>
  );
}
