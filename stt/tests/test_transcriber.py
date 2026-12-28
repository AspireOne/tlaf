import weakref

import numpy as np
import pytest

from stt import transcriber
from stt.transcriber import ModelChoice, SpeechOptions, transcribe

FIRST = ModelChoice("first", "repository", "revision", "int8")
SECOND = ModelChoice("second", "repository", "revision", "int8")
OPTIONS = SpeechOptions("cs", 600, 25_000, 250, 0.5)


class FakeModel:
    pass


class FakeTurn:
    """Another request takes over the moment a turn ends, and needs a different model."""

    def __init__(self, models: list[weakref.ref[FakeModel]]) -> None:
        self.models = models

    def __enter__(self) -> None:
        pass

    def __exit__(self, *_: object) -> None:
        transcriber._loaded.clear()  # noqa: SLF001
        assert all(model() is None for model in self.models)


@pytest.fixture
def models(monkeypatch: pytest.MonkeyPatch) -> list[weakref.ref[FakeModel]]:
    """Every model loaded so far. Loading fails while an earlier one is still in memory."""
    loaded: list[weakref.ref[FakeModel]] = []

    def load(*_: object, **__: object) -> FakeModel:
        assert all(model() is None for model in loaded)
        model = FakeModel()
        loaded.append(weakref.ref(model))
        return model

    monkeypatch.setattr(transcriber.onnx_asr, "load_model", load)
    monkeypatch.setattr(transcriber, "_loaded", {})
    monkeypatch.setattr(transcriber, "_find_speech", lambda *_: [])
    return loaded


def run(choice: ModelChoice) -> None:
    transcribe(np.zeros(16_000, np.float32), choice, OPTIONS, is_final=True)


def test_only_a_different_model_replaces_the_one_in_memory(
    models: list[weakref.ref[FakeModel]],
) -> None:
    for choice in (FIRST, FIRST, SECOND, FIRST):
        run(choice)

    assert len(models) == 3


def test_a_finished_request_no_longer_holds_its_model(
    models: list[weakref.ref[FakeModel]], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(transcriber, "_turn", FakeTurn(models))

    run(FIRST)

    assert len(models) == 1
