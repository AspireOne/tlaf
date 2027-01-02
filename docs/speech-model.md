# Speech model

The worker runs its models quantized to 8 bits, through ONNX Runtime on the CPU. Administrators choose from three in the app: **Fluid Speech Pro**, which is the default, Parakeet Ultra and Canary. The first use of each downloads up to 1 GB. Who made them, and their licence: [README](../README.md#license).

Fluid was chosen in December 2026, on four threads of a Ryzen 7 7735HS. The clips are Czech, from FLEURS, VoxPopuli and Common Voice, 100 of each. "Call" is the same clips with background noise, compressed the way calls are. Lower is better for wrong words:

| Model                         | Wrong words, clean | Wrong words, call | Speed      | Memory |
| ----------------------------- | ------------------ | ----------------- | ---------- | ------ |
| **Fluid Speech Pro, int8**    | 8.5 %              | 13.2 %            | 9.3 × real | 1.3 GB |
| Canary-1b-v2, int8            | 9.8 %              | 19.9 %            | 4.9 × real | 1.8 GB |
| Parakeet Ultra, 8-bit weights | 9.8 %              | 14.0 %            | 9.4 × real | 1.7 GB |
| Parakeet TDT 0.6B v3, int8    | 21.0 %             | 55.6 %            | 15 × real  | 1.5 GB |
| Whisper large-v3-turbo, int8  | 11.4 %             | –                 | 2 × real   | 1.7 GB |

The app uses another 8-bit file of Parakeet Ultra than the table, because `onnx-asr` cannot load that one from its repository. On 40 other clips it did as well as Fluid: 8.1 % against 7.4 % clean, 26.2 % against 27.7 % in heavier noise than above.

On a Raspberry Pi 5, 40 seconds of FLEURS on four threads, one run of each file that the app uses:

| Model            | Speed      | Memory |
| ---------------- | ---------- | ------ |
| Fluid Speech Pro | 5.6 × real | 0.9 GB |
| Parakeet Ultra   | 2.1 × real | 1.7 GB |
| Canary           | 1.1 × real | 2.0 GB |

Canary ran at the 2 GB it was allowed there, so it may want more, and it cannot keep up with two people talking at once.

In the first table, the last three were measured on some of the clips only. Their full-size versions can be much better: the 8-bit file, not the model, ruins Parakeet v3. CzechSpeech is good too, but its licence forbids commercial use.

**Fluid and Parakeet recognize the language by themselves and cannot be told.** One or two words in noise sometimes come out in English or, in 2 of 800 clips, in Russian letters. The model that writes the notes sees through that. Canary always writes Czech, but gets more of these clips wrong.

All clips are read or prepared speech. For spontaneous talk, one person listened to parts of a real 65-minute meeting next to the transcripts of the first three models, without knowing which was which. Canary was the least consistent. Parakeet Ultra seemed a little better than Fluid, but the recording was poor, with a second, delayed copy of the voices in it, so it did not outweigh the measurements. None of the three wrote a foreign letter. If transcripts disappoint, compare those two again on a call recorded with Tl;Af itself.

**Fluid and Parakeet also tell when each word was said; Canary does not**, so its transcripts are played back without the current word marked. Against a generated Czech voice with known times, 35 words were off by 0.1 s typically and 0.2 s at most.

## Voice detector

**Silero**, because nothing else was clearly better. Of five others, pyannote lost as little speech and let through less noise, but the transcripts got no better, and worse on continuous speech. TEN VAD let through the most noise; MarbleNet and FireRed took five to ten times the processor time.

Longer segments give better transcripts: with a limit of 12 seconds instead of 25, or gaps of 300 ms instead of 600, more words were wrong.

## Threads

The worker uses four threads, and they sleep while they wait (ONNX Runtime calls the opposite "spinning"). Measured with Canary, the default at the time, on 45 seconds of a real meeting and the same processor:

| Threads         | Speed      | Processor time |
| --------------- | ---------- | -------------- |
| all, spinning   | 5.4 × real | 126 s          |
| 8, spinning     | 5.5 × real | 70 s           |
| 8               | 4.5 × real | 40 s           |
| **4** (default) | 4.8 × real | 32 s           |

The worker often runs on the computer that is in the call, so a quarter of the load is worth more than the last tenth of the speed.

## Changing it

- `settings.transcription.models` lists what the app offers, each with its repository, revision and the figures that administrators see. The model type must be one that the version of `onnx-asr` pinned in `stt/pyproject.toml` knows.
- **Measure the exact file.** Two 8-bit versions of one model can differ several times over, without any error. Try noisy clips too: that is where the bad ones fall apart.
- Mind the longest audio a model accepts. Canary takes 40 seconds, so `maxSegmentSeconds` must stay below that.
