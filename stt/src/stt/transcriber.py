"""Runs the voice detector and the speech model."""

import ctypes
import logging
import os
import sys
import time
from dataclasses import dataclass
from functools import lru_cache
from threading import Lock

import numpy as np
import numpy.typing as npt
import onnx_asr
import onnxruntime as ort
from onnx_asr.adapters import TextResultsAsrAdapter, VadAdapter
from onnx_asr.asr import TimestampedResult

from stt.segmentation import PADDING_MS, Span, split_finished

log = logging.getLogger("stt")

SAMPLE_RATE = 16_000
# Silero 6.3. Without a revision, every new machine would get the newest one.
VAD_REVISION = "4eb445749f1adca3812a6a971e870c7d344d733d"
# More threads hardly help: see docs/speech-model.md.
DEFAULT_THREADS = 4

type Samples = npt.NDArray[np.float32]


@dataclass(frozen=True)
class ModelChoice:
    """Which speech model to run."""

    name: str
    repository: str
    revision: str
    quantization: str


@dataclass(frozen=True)
class SpeechOptions:
    """How to cut and read the audio. `settings/settings.ts` explains the values."""

    language: str
    join_gap_ms: int
    max_segment_ms: int
    min_speech_ms: int
    vad_threshold: float


@dataclass(frozen=True)
class Segment:
    """One stretch of transcribed speech, in milliseconds from the start of the audio."""

    start_ms: int
    end_ms: int
    text: str
    # When each word of the text starts. None when the model does not tell.
    word_starts_ms: list[int] | None


# One request already uses all the threads it is given, so requests take turns.
_turn = Lock()


def transcribe(
    samples: Samples, model_choice: ModelChoice, options: SpeechOptions, *, is_final: bool
) -> tuple[list[Segment], int]:
    """Transcribe all finished speech. Also returns the time up to which the audio is done."""
    with _turn:
        # Only the inner function holds the model, so the next turn can drop it from memory.
        return _transcribe(samples, model_choice, options, is_final=is_final)


def _transcribe(
    samples: Samples, model_choice: ModelChoice, options: SpeechOptions, *, is_final: bool
) -> tuple[list[Segment], int]:
    model = _load_model(model_choice)
    started = time.perf_counter()
    total_ms = len(samples) * 1000 // SAMPLE_RATE
    finished, consumed_ms = split_finished(
        _find_speech(samples, options), total_ms, options.join_gap_ms, is_final=is_final
    )
    segments = [
        segment for span in finished if (segment := _read(model, samples, span, options)).text
    ]
    log.info(
        "%.1f s of audio, %d segments, took %.1f s",
        total_ms / 1000,
        len(segments),
        time.perf_counter() - started,
    )
    return segments, consumed_ms


def _find_speech(samples: Samples, options: SpeechOptions) -> list[Span]:
    result = _load_vad().process(samples, sample_rate=SAMPLE_RATE)
    return [
        Span(round(start * 1000), round(end * 1000))
        for start, end in result.segment(
            threshold=options.vad_threshold,
            min_speech_duration_ms=options.min_speech_ms,
            max_speech_duration_s=options.max_segment_ms / 1000,
            min_silence_duration_ms=options.join_gap_ms,
            speech_pad_ms=PADDING_MS,
        )
    ]


def _read(
    model: TextResultsAsrAdapter, samples: Samples, span: Span, options: SpeechOptions
) -> Segment:
    part = samples[span.start_ms * SAMPLE_RATE // 1000 : span.end_ms * SAMPLE_RATE // 1000]
    result = model.with_timestamps().recognize(
        part, sample_rate=SAMPLE_RATE, language=options.language
    )
    return Segment(
        span.start_ms, span.end_ms, result.text.strip(), find_word_starts(result, span.start_ms)
    )


def find_word_starts(result: TimestampedResult, offset_ms: int) -> list[int] | None:
    """One time per word of the text, where words are what whitespace separates."""
    if result.tokens is None or result.timestamps is None:
        return None
    starts: list[int] = []
    is_between_words = True
    for token, seconds in zip(result.tokens, result.timestamps, strict=True):
        for character in token:
            if not character.isspace() and is_between_words:
                starts.append(offset_ms + round(seconds * 1000))
            is_between_words = character.isspace()
    return starts


# Never more than one, because each takes a gigabyte or two of memory.
_loaded: dict[ModelChoice, TextResultsAsrAdapter] = {}


def _load_model(choice: ModelChoice) -> TextResultsAsrAdapter:
    if choice in _loaded:
        return _loaded[choice]
    # The previous one goes first, so that not even loading needs memory for two.
    _loaded.clear()
    _return_free_memory()
    log.info("Loading %s (the first time also downloads it)", choice)
    _loaded[choice] = onnx_asr.load_model(
        choice.name,
        repo_id=choice.repository,
        revision=choice.revision,
        quantization=choice.quantization,
        sess_options=_session_options(),
        providers=["CPUExecutionProvider"],
    )
    log.info("Model loaded")
    return _loaded[choice]


def _return_free_memory() -> None:
    """Hand back what the C library would otherwise hold on to, a gigabyte after a large model."""
    if sys.platform == "linux":
        ctypes.CDLL(None).malloc_trim(0)


@lru_cache(maxsize=1)
def _load_vad() -> VadAdapter:
    return onnx_asr.load_vad("silero", revision=VAD_REVISION, providers=["CPUExecutionProvider"])


def _session_options() -> ort.SessionOptions:
    options = ort.SessionOptions()
    default = min(DEFAULT_THREADS, os.process_cpu_count() or 1)
    options.intra_op_num_threads = int(os.environ.get("STT_THREADS") or default)
    # Waiting threads would otherwise keep their cores busy and slow the call on the same computer.
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return options
