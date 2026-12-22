import { useCallback, useMemo, useRef, useState, type ComponentProps } from "react";

const RATES = [1, 1.25, 1.5, 1.75, 2] as const;

/** The state of the page's one `<audio>` element, which gets `audioProps`. */
export function usePlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rate, setRate] = useState<number>(RATES[0]);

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
      onTimeUpdate: readTime,
      onSeeking: readTime,
      onPlay: () => setIsPlaying(true),
      onPause: () => setIsPlaying(false),
    };
  }, []);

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
      if (audioRef.current != null) audioRef.current.playbackRate = next;
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;
