# Tl;Af

_Too long; already forgot._ Records Google Meet calls from the browser, writes them down in Czech, and turns them into notes that link to the moment something was said. Self-hosted; speech is transcribed on your own machine.

- **No bot.** A browser extension records the call you are in, once you click. Tell the others yourself.
- **Notes you can check.** Every point has a timestamp that plays the recording from there.
- **Nothing forgotten.** The overview collects the open tasks from all meetings.
- **Search what was said.** Every quote it finds opens the recording at that moment.
- **Private until shared.** Pick the people who should see a meeting, or open it by a link to everybody with an account, or to anyone.

## Run it on your computer

You need Docker, a [DeepSeek API key](https://platform.deepseek.com/api_keys), which writes the notes, and [Google keys](docs/deployment.md#google-keys), because people sign in with Google.

```sh
cp .env.example .env      # fill in the keys
docker compose up --build --detach
```

Open http://localhost:3300 and sign in. The first person to do so becomes the administrator, and nobody else gets in until you add them in the settings. Then follow the steps on the page to install the extension in Chrome, Brave or Firefox and connect it. The first start also downloads the speech model, about 1 GB.

The speech worker needs 2 GB of memory. An eight-core laptop processor transcribes about nine times faster than people talk, and does so during the call, so the notes are ready soon after it ends.

To run it for several people, see [deployment](docs/deployment.md). To work on it, see [AGENTS.md](AGENTS.md).

## License

[FSL-1.1-MIT](LICENSE), © 2026 Matěj Pešl. You may use, change and share Tl;Af, also inside a company, but not offer it to others as a competing commercial product or service. Two years after its release, each version is also available under the MIT license.

Speech is transcribed by [Fluid Speech Pro](https://huggingface.co/FluidVoice-Labs/fluid-speech-pro) by FluidVoice, built on [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) and [Moondream Parakeet Ultra](https://huggingface.co/moondream/parakeet-ultra), in a [version adapted for processors](https://huggingface.co/rhasspy/fluid-speech-pro-onnx-int8). Administrators can switch to [Parakeet Ultra](https://huggingface.co/marcosremar2/parakeet-ultra-onnx) by Moondream or [NVIDIA Canary 1B v2](https://huggingface.co/istupakov/canary-1b-v2-onnx), also in adapted versions. None of the models is part of this repository; all are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
