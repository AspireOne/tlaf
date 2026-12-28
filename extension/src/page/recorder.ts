import { settings } from "@tlaf/settings";

import { createCaptureNode, loadCaptureWorklet } from "./capture-worklet.ts";
import { createChannelRecorder } from "./channel-recorder.ts";
import { createHearingWatch } from "./hearing-watch.ts";
import { createOwnContext, findMicrophone, findRemoteOutputs } from "./meet-audio.ts";
import { createSpeakingTracker, SPEAKING_POLL_MS } from "./speaking-tracker.ts";
import { readTiles } from "./tiles.ts";

import type { PageEvent } from "#/shared/messages.ts";

const { sampleRate, uploadEverySeconds, silencePeak, startTimeoutSeconds } = settings.recording;

/** How often new outputs and a changed microphone are looked for. What they play before is lost. */
const RESCAN_MS = 100;
/** Often enough for the level in the bar to follow a voice. */
const PULSE_MS = 100;
const MIC_CHANNEL = "mic";

type Channel = { recorder: ReturnType<typeof createChannelRecorder>; disconnect: () => void };

type Pulse = Extract<PageEvent, { type: "pulse" }>;

/** `stop` sends what is left before it returns. */
export type Recorder = { stop: () => void };

/**
 * Records every sound of the call on a channel of its own, and who is speaking, all on the clock
 * of one audio context.
 */
export async function startRecorder(emit: (event: PageEvent) => void): Promise<Recorder> {
  const context = createOwnContext(sampleRate);
  try {
    await Promise.race([
      Promise.all([loadCaptureWorklet(context), context.resume()]),
      // A browser that does not let the page make sound never answers.
      rejectAfter(startTimeoutSeconds * 1000),
    ]);
  } catch (error) {
    void context.close();
    throw error;
  }
  const startSample = Math.round(context.currentTime * sampleRate);
  const nowMs = () =>
    Math.max(0, Math.round(context.currentTime * 1000 - (startSample * 1000) / sampleRate));

  const remotes = new Map<object, Channel>();
  const unusable = new WeakSet<object>();
  let remoteCount = 0;
  let pieceCount = 0;
  let microphone: { track: MediaStreamTrack; channel: Channel } | null = null;
  const tracker = createSpeakingTracker();
  const hearing = createHearingWatch();
  let lastSoundMs = 0;
  let lastRemoteSoundMs = 0;
  let peak = 0;
  let trouble: Pulse["trouble"] = null;

  function openChannel(name: string, stream: MediaStream): Channel {
    const recorder = createChannelRecorder(name, {
      nextSeq: () => pieceCount++,
      emit: (piece) => emit({ type: "audio", piece }),
    });
    const source = new MediaStreamAudioSourceNode(context, { mediaStream: stream });
    const capture = createCaptureNode(context, ({ start, samples }) => {
      // Blocks that began before the recording did.
      if (start < startSample) return;
      recorder.push({ start: start - startSample, samples });
      const blockPeak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      peak = Math.max(peak, blockPeak);
      if (blockPeak <= silencePeak) return;
      lastSoundMs = nowMs();
      if (name !== MIC_CHANNEL) lastRemoteSoundMs = lastSoundMs;
    });
    source.connect(capture);
    return { recorder, disconnect: () => source.disconnect() };
  }

  function rescan(): void {
    for (const { key, openStream } of findRemoteOutputs()) {
      if (remotes.has(key) || unusable.has(key)) continue;
      try {
        remotes.set(key, openChannel(`remote-${remoteCount++}`, openStream()));
      } catch (error) {
        // One output that cannot be recorded must not take the others down with it.
        console.error("Tl;Af cannot record an output of the call:", error);
        unusable.add(key);
      }
    }
    const track = findMicrophone();
    if (track !== (microphone?.track ?? null)) {
      microphone?.channel.recorder.finish();
      microphone?.channel.disconnect();
      microphone =
        track == null
          ? null
          : { track, channel: openChannel(MIC_CHANNEL, new MediaStream([track])) };
    }
  }

  function observe(): void {
    const tiles = readTiles(document);
    tracker.observe(tiles, nowMs());
    const next = hearing.observe(nowMs(), {
      ...{ lastRemoteSoundMs, lastSoundMs },
      isSpeaking: tiles.some((tile) => tile.isSpeaking),
      isAlone: tiles.length <= 1,
    });
    if (next === trouble) return;
    trouble = next;
    if (trouble != null) console.warn("Tl;Af may not hear the call:", trouble);
    pulse();
  }

  function pulse(): void {
    emit({ type: "pulse", elapsedMs: nowMs(), peak, trouble });
    peak = 0;
  }

  const every = (intervalMs: number, run: () => void) => {
    let nextMs = 0;
    return () => {
      const now = nowMs();
      if (now < nextMs) return;
      nextMs = now + intervalMs;
      run();
    };
  };
  const duties = [
    every(RESCAN_MS, rescan),
    every(SPEAKING_POLL_MS, observe),
    every(PULSE_MS, () => {
      if (!document.hidden) pulse();
    }),
    every(uploadEverySeconds * 1000, () =>
      emit({ type: "activity", activity: tracker.take(nowMs()) }),
    ),
  ];
  // Browsers slow timers down in background tabs. Audio keeps its pace, so it drives the clock.
  const clock = createCaptureNode(context, () => duties.forEach((duty) => duty()));
  const ticker = new ConstantSourceNode(context, { offset: 0 });
  ticker.connect(clock);
  ticker.start();
  // The browser pauses a context that loses its audio device, or when the computer sleeps.
  context.addEventListener("statechange", () => {
    if (context.state === "closed" || context.state === "running") return;
    console.warn("Tl;Af's audio was paused by the browser; resuming");
    context.resume().catch((error: unknown) => console.error("Tl;Af cannot resume:", error));
  });

  return {
    stop() {
      ticker.disconnect();
      for (const { recorder } of remotes.values()) recorder.finish();
      microphone?.channel.recorder.finish();
      emit({ type: "activity", activity: tracker.take(nowMs()) });
      void context.close();
    },
  };
}

const rejectAfter = (ms: number) =>
  new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("The browser did not start the audio in time")), ms),
  );
