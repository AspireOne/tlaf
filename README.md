<h1 align="center"><img src="docs/images/banner.webp" alt="Tl;Af. Too long; Already forgot." width="100%"></h1>

<p align="center">
  <b>Your Google Meet calls, turned into notes you can check.</b><br>
  Click once to record. Get decisions, tasks and a transcript, each linked to the moment it was said.<br>
  Runs on your own server.
</p>

<p align="center">
  <a href="#run-it-on-your-computer">Run it</a> ·
  <a href="docs/deployment.md">Deploy it for a team</a> ·
  <a href="docs/architecture.md">How it works</a>
</p>

<p align="center">
  <a href="https://github.com/AspireOne/tlaf/actions/workflows/ci.yml"><img src="https://github.com/AspireOne/tlaf/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
</p>

<img src="docs/images/demo.webp" alt="Demo: one click records a call. Afterwards the notes list decisions and tasks, a timestamp plays the recording from that moment, and a search finds a sentence somebody said." width="100%">

> [!NOTE]
> Tl;Af currently speaks Czech: the interface, the transcripts and the notes. The people and meetings in the pictures are invented.

## Why Tl;Af

- **No bot in the call.** A browser extension records the call you are already in. Nobody has to let a stranger named "Notetaker" in. It does not announce itself, so tell the others that you are recording.
- **Notes you can check.** AI notes are only useful if you can trust them. Every point has a timestamp that plays the recording from there, for as long as you keep the audio (a year, unless you change it).
- **It knows who said what.** The transcript names the speakers, and you see how much each of them talked.
- **Your recordings stay with you.** Speech is transcribed on your own machine, without a graphics card. [DeepSeek](https://platform.deepseek.com) writes the notes and gets only text: the transcript with the speakers' names, the meeting's name and length, and your own glossary and instructions.
- **Ask your AI about it.** Connect Claude Code, Codex or another app that supports MCP, and it can read your meetings: "What did the client dislike? Make tasks from it."
- **Private until shared.** Pick the people who should see a meeting, or open it by a link to everybody with an account, or to anyone.

## A look inside

### The meeting, on one page

Notes and tasks on the left, the transcript on the right, and a player that shows who spoke when.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/notes-dark.webp">
  <img src="docs/images/notes-light.webp" alt="A meeting: its notes and tasks beside the transcript, with the player under the transcript" width="100%">
</picture>

### Nothing forgotten

The overview collects the open tasks from the meetings you recorded, so nobody has to remember who promised what.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.webp">
  <img src="docs/images/overview-light.webp" alt="The overview: the latest notes, earlier meetings, and the open tasks from all of them" width="100%">
</picture>

### "Who said that, and when?"

Search for a word, and every quote it finds opens the recording at that moment.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/search-dark.webp">
  <img src="docs/images/search-light.webp" alt="A search for a word, with the sentences in which it was said in two meetings" width="100%">
</picture>

## Run it on your computer

You need Docker, a [DeepSeek API key](https://platform.deepseek.com/api_keys), which writes the notes, and [Google keys](docs/deployment.md#google-keys), because people sign in with Google.

```sh
git clone https://github.com/AspireOne/tlaf.git && cd tlaf
cp .env.example .env      # fill in the keys
docker compose up --build --detach
```

Open http://localhost:3300 and sign in. The first person to do so becomes the administrator, and nobody else gets in until you add them under _Lidé_ (people). Then follow the steps on the page to install the extension in Chrome, Brave or Firefox and connect it. The first start also downloads the speech model, about 1 GB.

An eight-core laptop processor transcribes about nine times faster than people talk, and does so during the call, so the notes are ready soon after it ends. How much memory and disk it takes: [size](docs/deployment.md#size).

To run it for several people, see [deployment](docs/deployment.md). To work on it, see [AGENTS.md](AGENTS.md).

## License

[FSL-1.1-MIT](LICENSE), © 2026 Matěj Pešl. You may use, change and share Tl;Af, also inside a company, but not offer it to others as a competing commercial product or service. Two years after its release, each version is also available under the MIT license.

Speech is transcribed by [Fluid Speech Pro](https://huggingface.co/FluidVoice-Labs/fluid-speech-pro) by FluidVoice, built on [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) and [Moondream Parakeet Ultra](https://huggingface.co/moondream/parakeet-ultra), in a [version adapted for processors](https://huggingface.co/rhasspy/fluid-speech-pro-onnx-int8). Administrators can switch to [Parakeet Ultra](https://huggingface.co/marcosremar2/parakeet-ultra-onnx) by Moondream or [NVIDIA Canary 1B v2](https://huggingface.co/istupakov/canary-1b-v2-onnx), also in adapted versions. None of the models is part of this repository; all are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
