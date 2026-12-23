import { useCallback, useMemo, useRef, useState, type ComponentProps } from "react";

const RATES = [1, 1.25, 1.5, 1.75, 2] as const;

/** The speed carries over to the next recording. */
const RATE_KEY = "playback-rate";

const readRate = (): number =>
  RATES.find((option) => String(option) === localStorage.getItem(RATE_KEY)) ?? RATES[0];

/** The state of the page's one `<audio>` element, which gets `audioProps`. It waits at `startMs`. */
export function usePlayer(startMs: number) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [currentMs, setCurrentMs] = useState(startMs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rate, setRate] = useState(readRate);

  const seek = useCallback((ms: number) => {
    if (audioRef.current != null) audioRef.current.currentTime = Math.max(0, ms) / 1000;
  }, []);

  const play = useCallback(() => {
    // Rejects when a pause or a jump interrupts it, which needs no handling.
    void audioRef.current?.play().catch(() => undefined);
  }, []);

  /** Stable, because every line of the transcript gets it. */
  const playFrom = useCallback(
    (ms: number) => {
      seek(ms);
      play();
    },
    [seek, play],
  );

  const audioProps = useMemo((): ComponentProps<"audio"> => {
    const readTime: ComponentProps<"audio">["onTimeUpdate"] = ({ currentTarget }) =>
      setCurrentMs(currentTarget.currentTime * 1000);
    return {
      ref: audioRef,
      onLoadedMetadata: ({ currentTarget }) => {
        currentTarget.playbackRate = readRate();
        // Not over a jump somebody made before the recording loaded.
        if (currentTarget.currentTime === 0) currentTarget.currentTime = startMs / 1000;
      },
      onTimeUpdate: readTime,
      onSeeking: readTime,
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
    };
  }, [startMs]);

  return {
    audioProps,
    currentMs,
    isPlaying,
    rate,
    /** Jumps to a moment without starting or stopping. */
    seek,
    /** Jumps to a moment and plays. */
    playFrom,
    toggle: () => (isPlaying ? audioRef.current?.pause() : play()),
    nextRate: () => {
      const next = RATES[(RATES.findIndex((option) => option === rate) + 1) % RATES.length] ?? 1;
      setRate(next);
      localStorage.setItem(RATE_KEY, String(next));
      if (audioRef.current != null) audioRef.current.playbackRate = next;
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;
