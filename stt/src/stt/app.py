"""The worker's HTTP interface. Every request brings its audio and settings; nothing is kept."""

import logging
from typing import Annotated

import numpy as np
from fastapi import Body, FastAPI, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from stt.transcriber import ModelChoice, SpeechOptions, transcribe

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

BYTES_PER_SAMPLE = 2
FULL_SCALE = np.float32(32768)

app = FastAPI(title="Tl;Af speech worker")


class CamelModel(BaseModel):
    """Speaks camelCase over HTTP, like the rest of the app."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class TranscribeParams(CamelModel):
    """Settings of one request; see `settings/settings.ts`."""

    is_final: bool
    model: str
    model_repository: str
    model_revision: str
    quantization: str
    language: str
    join_gap_ms: int
    max_segment_ms: int
    min_speech_ms: int
    vad_threshold: float


class SegmentReply(CamelModel):
    """One stretch of speech, in milliseconds from the start of the audio."""

    start_ms: int
    end_ms: int
    text: str
    word_starts_ms: list[int] | None


class TranscribeReply(CamelModel):
    """The finished speech, and the time up to which the audio is dealt with."""

    segments: list[SegmentReply]
    consumed_ms: int


@app.get("/health")
def health() -> dict[str, str]:
    """Report that the worker answers."""
    return {"status": "ok"}


@app.post("/transcribe")
def transcribe_audio(
    params: Annotated[TranscribeParams, Query()],
    audio: Annotated[bytes, Body(media_type="application/octet-stream")],
) -> TranscribeReply:
    """Transcribe 16-bit little-endian mono samples at 16 kHz."""
    if len(audio) % BYTES_PER_SAMPLE != 0:
        raise HTTPException(422, "The audio must be 16-bit samples")
    samples = np.frombuffer(audio, dtype="<i2").astype(np.float32) / FULL_SCALE
    segments, consumed_ms = transcribe(
        samples,
        ModelChoice(
            params.model, params.model_repository, params.model_revision, params.quantization
        ),
        SpeechOptions(
            language=params.language,
            join_gap_ms=params.join_gap_ms,
            max_segment_ms=params.max_segment_ms,
            min_speech_ms=params.min_speech_ms,
            vad_threshold=params.vad_threshold,
        ),
        is_final=params.is_final,
    )
    return TranscribeReply(
        segments=[
            SegmentReply(
                start_ms=segment.start_ms,
                end_ms=segment.end_ms,
                text=segment.text,
                word_starts_ms=segment.word_starts_ms,
            )
            for segment in segments
        ],
        consumed_ms=consumed_ms,
    )
