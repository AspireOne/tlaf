"""Decides which stretches of audio to transcribe, and what has to wait for more audio."""

from dataclasses import dataclass

# Kept around each stretch, so that soft first and last sounds survive.
PADDING_MS = 160
# With no speech at the end, this much is still offered again: a word may just be starting.
UNDECIDED_TAIL_MS = 500


@dataclass(frozen=True)
class Span:
    """A stretch of speech in milliseconds."""

    start_ms: int
    end_ms: int


def split_finished(
    spans: list[Span], total_ms: int, join_gap_ms: int, *, is_final: bool
) -> tuple[list[Span], int]:
    """Separate finished speech from speech that may continue after the audio ends.

    Returns the finished spans and the time up to which the audio is dealt with.
    """
    if is_final:
        return spans, total_ms
    if spans and spans[-1].end_ms + join_gap_ms >= total_ms:
        return spans[:-1], spans[-1].start_ms
    last_end_ms = spans[-1].end_ms if spans else 0
    return spans, max(last_end_ms, total_ms - UNDECIDED_TAIL_MS)
