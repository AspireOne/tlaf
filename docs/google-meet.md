# Google Meet

What the extension relies on inside Meet's page. None of it is an official interface, so an update of Meet can break any of it. Last checked with a real call of five people on 22 December 2026.

## Sound

Meet mixes the remote people into **three audio channels** and reuses them: a channel carries whoever is among the loudest at the moment. A channel is not a person.

Meet decodes the audio itself: encoded frames go to an `AudioWorkletNode` (`neteq-processor`) with three outputs, and each output through a gain node to the speakers. There are no `<audio>` elements with the call's sound, and WebRTC's statistics for the audio stay at zero. `meet-audio.ts` therefore notes every node that is connected to the speakers. It also takes sound from media elements: in Firefox, Meet plays the same three channels through three `<audio>` elements (checked with a real call on 28 December 2026).

The microphone is the audio track Meet sends to the call. While muted in Meet, the track is silent.

## Who is speaking

Every participant has one or more tiles, `[data-participant-id="spaces/…/devices/N"]`. The number belongs to one visit: somebody who leaves and comes back gets another.

- **Name:** the first `span.notranslate` that is not an icon. Icons are words in an icon font, marked the same way.
- **Speaking:** a sound indicator in the tile gets one of the classes in `tiles.ts`. It lights up about 0.4 s after the voice and goes out about 0.3 s after it.

The indicators keep working while the tab is in the background. They need a tile on the page: in a big call, somebody who never gets one stays without a name.

## When speakers are missing or recording is silent

The bar in Meet warns when an indicator is lit but no sound comes, or when nothing is heard for minutes (`hearing-watch.ts`). Nothing warns about indicators that stopped working: the transcript then has no names.

1. Join a call with a second person, in a window with the developer tools open.
2. **Names:** inspect a tile while its person talks and while they do not. The class that comes and goes is the indicator; update `SPEAKING` in `tiles.ts`.
3. **Sound:** run `document.querySelectorAll("audio, video")` and look for one with a `srcObject`. If there is none, the sound goes through Web Audio; follow what is connected to `AudioContext.destination`.
4. Update `extension/e2e/fake-meet.html` to match, and this page.
