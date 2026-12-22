# Speech model

The worker runs **Canary-1b-v2** (NVIDIA, CC-BY-4.0), quantized to 8 bits, through ONNX Runtime on the CPU.

It was chosen in December 2026 on 16 Czech clips from [FLEURS](https://huggingface.co/datasets/google/fleurs) (187 s), with 8 threads of a Ryzen 7 7735HS:

| Model                      | Wrong words | Speed       | Memory | Licence        |
| -------------------------- | ----------- | ----------- | ------ | -------------- |
| **Canary-1b-v2, int8**     | 12.6 %      | 4.7 × real  | 1.8 GB | CC-BY-4.0      |
| CzechSpeech, q5_0          | 16.5 %      | 1.3 × real  | 0.8 GB | non-commercial |
| Parakeet-TDT-0.6b-v3, int8 | 33.0 %      | 14.3 × real | –      | CC-BY-4.0      |

CzechSpeech has the better published accuracy (7.3 % against 8.4 % on the full test set), but not in the small form a CPU needs. At 1.3 × real time it could not keep up with more than one call. A sample this small only separates models that are far apart, as these are.

On a real, noisy conversation with everybody on one track, Canary gets nearly everything a person speaks clearly, and stumbles over mumbling and simultaneous speech.

## Threads

The worker uses four threads, and they sleep while they wait (ONNX Runtime calls the opposite "spinning"). Measured on 45 seconds of a real meeting, on the same eight-core processor:

| Threads         | Speed      | Processor time |
| --------------- | ---------- | -------------- |
| all, spinning   | 5.4 × real | 126 s          |
| 8, spinning     | 5.5 × real | 70 s           |
| 8               | 4.5 × real | 40 s           |
| **4** (default) | 4.8 × real | 32 s           |

The worker often runs on the computer that is in the call, so a quarter of the load is worth more than the last tenth of the speed.

## Changing it

- `settings.transcription` names the model, its repository and revision. The revision belongs to the version of `onnx-asr` pinned in `stt/pyproject.toml`: with another one, Parakeet's transcripts came out as nonsense, without any error. Update both together and read a transcript.
- The model accepts at most 40 seconds at a time, hence `maxSegmentSeconds`.
