import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { toast } from "sonner";

const RATES = [1, 1.25, 1.5, 1.75, 2] as const;

/** The speed carries over to the next recording. */
const RATE_KEY = "playback-rate";

/** One message, however many attempts fail. */
const ERROR_TOAST = "playback-error";

const readRate = (): number =>
  RATES.find((option) => String(option) === localStorage.getItem(RATE_KEY)) ?? RATES[0];

/** Whether it does nothing until it loads again. After a failed jump, Chromium sometimes reports no
 * error and waits for data without asking for any. */
const isStuck = (audio: HTMLAudioElement): boolean =>
  audio.error != null || (audio.seeking && audio.networkState === HTMLMediaElement.NETWORK_IDLE);

/** From an address of its own: browsers would join what they kept of the old recording with the new. */
function loadAgain(audio: HTMLAudioElement): void {
  const url = new URL(audio.src);
  url.searchParams.set("loaded", String(Date.now()));
  audio.src = url.href;
}

/**
 * The state of the page's one `<audio>` element, which gets `audioProps`. It waits at `startMs`.
 *
 * The recording can be replaced at the same address. `version` changes with it, and is null while a
 * new one is being made.
 */
export function usePlayer(startMs: number, version: number | null) {
  const audioRef = useRef<HTMLAudioElement>(null);
  /** Where to go on once the recording has loaded, for the first time or again. */
  const positionMs = useRef(startMs);
  const [currentMs, setCurrentMs] = useState(startMs);
  const [jumpCount, setJumpCount] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rate, setRate] = useState(readRate);

  const seek = useCallback((ms: number) => {
    positionMs.current = Math.max(0, ms);
    // At once, so that whoever reacts to the jump already sees where it leads.
    setCurrentMs(positionMs.current);
    setJumpCount((count) => count + 1);
    if (audioRef.current != null) audioRef.current.currentTime = positionMs.current / 1000;
  }, []);

  const play = useCallback(() => {
    // Rejects when a pause or a jump interrupts it, which needs no handling.
    void audioRef.current?.play().catch(() => undefined);
  }, []);

  const revive = useCallback(() => {
    if (audioRef.current != null && isStuck(audioRef.current)) loadAgain(audioRef.current);
  }, []);

  /** Stable, because every line of the transcript gets it. */
  const playFrom = useCallback(
    (ms: number) => {
      // Before the jump, which looks the same as being stuck until its data is asked for.
      revive();
      seek(ms);
      play();
    },
    [revive, seek, play],
  );

  /** The exact moment. `currentMs` follows it only a few times a second. */
  const readMs = useCallback(() => {
    const audio = audioRef.current;
    // Until it loads, the element is at zero, which is not where the listener is.
    return audio == null || audio.readyState === HTMLMediaElement.HAVE_NOTHING
      ? positionMs.current
      : audio.currentTime * 1000;
  }, []);

  const loadedVersion = useRef(version);
  useEffect(() => {
    if (loadedVersion.current === version) return;
    loadedVersion.current = version;
    const audio = audioRef.current;
    if (version == null || audio == null) return;
    const wasPlaying = !audio.paused && audio.error == null;
    loadAgain(audio);
    if (wasPlaying) play();
  }, [version, play]);

  const readTime: ComponentProps<"audio">["onTimeUpdate"] = ({ currentTarget }) => {
    // Loading again starts at zero, which is not where the listener was.
    if (currentTarget.readyState === HTMLMediaElement.HAVE_NOTHING) return;
    // Rounded, because browsers may say 32.512999 after a jump to 32.513.
    positionMs.current = Math.round(currentTarget.currentTime * 1000);
    setCurrentMs(positionMs.current);
  };
  const audioProps: ComponentProps<"audio"> = {
    ref: audioRef,
    onLoadedMetadata: ({ currentTarget }) => {
      currentTarget.playbackRate = readRate();
      currentTarget.currentTime = positionMs.current / 1000;
    },
    onTimeUpdate: readTime,
    onSeeking: readTime,
    onPlay: () => setIsPlaying(true),
    onPause: () => setIsPlaying(false),
    // Loading again stops the recording without a pause.
    onEmptied: () => setIsPlaying(false),
    onError: () => {
      setIsPlaying(false);
      toast.error("Nahrávku se nepodařilo načíst. Zkuste ji pustit znovu.", { id: ERROR_TOAST });
    },
  };

  return {
    audioProps,
    currentMs,
    readMs,
    /** Changes with every jump, which tells it from playing on. */
    jumpCount,
    isPlaying,
    rate,
    /** Jumps to a moment without starting or stopping. */
    seek,
    /** Jumps to a moment and plays. */
    playFrom,
    toggle: () => {
      if (isPlaying) {
        audioRef.current?.pause();
        return;
      }
      revive();
      play();
    },
    nextRate: () => {
      const next = RATES[(RATES.findIndex((option) => option === rate) + 1) % RATES.length] ?? 1;
      setRate(next);
      localStorage.setItem(RATE_KEY, String(next));
      if (audioRef.current != null) audioRef.current.playbackRate = next;
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;
