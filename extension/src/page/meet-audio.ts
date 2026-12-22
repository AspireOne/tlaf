/**
 * Finds the sound of a Meet call. Loaded before Meet's own scripts, it notes what they create
 * and changes nothing.
 *
 * Meet mixes remote people into a few outputs (three, at the time of writing). It decodes them
 * itself and plays them through Web Audio; until late 2026 it used `<audio>` elements, and some
 * calls may still. Either way, whatever goes to the speakers is what we want.
 */

/** Something that makes a stream of one output's sound. */
export type RemoteOutput = { key: object; openStream: () => MediaStream };

const connections = new Set<RTCPeerConnection>();
/** Every node playing to the speakers, with its context. */
const speakerInputs = new Map<AudioNode, AudioContext>();
const ownContexts = new WeakSet<BaseAudioContext>();

// oxlint-disable-next-line typescript/unbound-method -- Always called through `Reflect.apply`.
const connect = AudioNode.prototype.connect;

export function watchMeetAudio(): void {
  window.RTCPeerConnection = new Proxy(RTCPeerConnection, {
    construct(target, args, newTarget) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Reflect` loses the type.
      const connection = Reflect.construct(target, args, newTarget) as RTCPeerConnection;
      connections.add(connection);
      return connection;
    },
  });

  // Both of its overloads, so the arguments pass through untouched.
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    const { context } = this;
    // Nobody hears an offline context.
    const isAudible = args[0] instanceof AudioDestinationNode && context instanceof AudioContext;
    if (isAudible && !ownContexts.has(context)) speakerInputs.set(this, context);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- See above.
    return Reflect.apply(connect, this, args) as AudioNode;
  };
}

/** An audio context whose own sound is never mistaken for Meet's. */
export function createOwnContext(sampleRate: number): AudioContext {
  const context = new AudioContext({ sampleRate });
  ownContexts.add(context);
  return context;
}

export function findRemoteOutputs(): RemoteOutput[] {
  const outputs: RemoteOutput[] = [];
  for (const [node, context] of speakerInputs) {
    if (context.state === "closed") speakerInputs.delete(node);
    else outputs.push({ key: node, openStream: () => streamOf(node, context) });
  }
  for (const element of document.querySelectorAll<HTMLMediaElement>("audio, video")) {
    const stream = element.srcObject;
    if (element.muted || !(stream instanceof MediaStream)) continue;
    const tracks = stream.getAudioTracks();
    if (tracks.length === 0) continue;
    outputs.push({ key: stream, openStream: () => new MediaStream(tracks) });
  }
  return outputs;
}

function streamOf(node: AudioNode, context: AudioContext): MediaStream {
  const destination = new MediaStreamAudioDestinationNode(context, { channelCount: 1 });
  Reflect.apply(connect, node, [destination]);
  return destination.stream;
}

/** What Meet sends as our own sound: silent while muted in Meet, and free of echo. */
export function findMicrophone(): MediaStreamTrack | null {
  for (const connection of liveConnections()) {
    for (const { track } of connection.getSenders()) {
      if (track?.kind === "audio" && track.readyState === "live") return track;
    }
  }
  return null;
}

export function isInCall(): boolean {
  // The lobby is connected too, but shows no participants.
  return liveConnections().length > 0 && document.querySelector("[data-participant-id]") != null;
}

function liveConnections(): RTCPeerConnection[] {
  for (const connection of connections) {
    if (connection.connectionState === "closed") connections.delete(connection);
  }
  return [...connections].filter((connection) => connection.connectionState !== "new");
}
