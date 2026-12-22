import { settings } from "@tlaf/settings";

import { createCaptureNode, loadCaptureWorklet } from "./capture-worklet.ts";
import { createChannelRecorder } from "./channel-recorder.ts";
import { createOwnContext, findMicrophone, findRemoteOutputs } from "./meet-audio.ts";
import { createSpeakingTracker, SPEAKING_POLL_MS } from "./speaking-tracker.ts";
import { readTiles } from "./tiles.ts";

import type { PageEvent } from "#/shared/messages.ts";

const { sampleRate, uploadEverySeconds } = settings.recording;

/** How often new outputs and a changed microphone are looked for. */
const RESCAN_MS = 1000;
const MIC_CHANNEL = "mic";

type Channel = { recorder: ReturnType<typeof createChannelRecorder>; disconnect: () => void };

/** `stop` sends what is left before it returns. */
export type Recorder = { stop: () => void };

/**
 * Records every sound of the call on a channel of its own, and who is speaking, all on the clock
 * of one audio context.
 */
export async function startRecorder(emit: (event: PageEvent) => void): Promise<Recorder> {
  const context = createOwnContext(sampleRate);
  await Promise.all([loadCaptureWorklet(context), context.resume()]);
  const startSample = Math.round(context.currentTime * sampleRate);
  const nowMs = () =>
    Math.max(0, Math.round(context.currentTime * 1000 - (startSample * 1000) / sampleRate));

  const remotes = new Map<object, Channel>();
  let remoteCount = 0;
  let microphone: { track: MediaStreamTrack; channel: Channel } | null = null;
  const tracker = createSpeakingTracker();

  function openChannel(name: string, stream: MediaStream): Channel {
    const recorder = createChannelRecorder(name, (piece) => emit({ type: "audio", piece }));
    const source = new MediaStreamAudioSourceNode(context, { mediaStream: stream });
    const capture = createCaptureNode(context, ({ start, samples }) => {
      // Blocks that began before the recording did.
      if (start >= startSample) recorder.push({ start: start - startSample, samples });
    });
    source.connect(capture);
    return { recorder, disconnect: () => source.disconnect() };
  }

  function rescan(): void {
    for (const { key, openStream } of findRemoteOutputs()) {
      if (remotes.has(key)) continue;
      remotes.set(key, openChannel(`remote-${remoteCount++}`, openStream()));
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
    every(SPEAKING_POLL_MS, () => tracker.observe(readTiles(document), nowMs())),
    every(uploadEverySeconds * 1000, () =>
      emit({ type: "activity", activity: tracker.take(nowMs()) }),
    ),
  ];
  // Browsers slow timers down in background tabs. Audio keeps its pace, so it drives the clock.
  const clock = createCaptureNode(context, () => duties.forEach((duty) => duty()));
  const ticker = new ConstantSourceNode(context, { offset: 0 });
  ticker.connect(clock);
  ticker.start();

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
