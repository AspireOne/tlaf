from stt.segmentation import Span, split_finished

SPEECH = [Span(1000, 3000), Span(5000, 9000)]


def test_final_audio_is_finished_as_a_whole() -> None:
    assert split_finished(SPEECH, 9100, 600, is_final=True) == (SPEECH, 9100)


def test_speech_reaching_the_end_waits_for_the_rest() -> None:
    assert split_finished(SPEECH, 9100, 600, is_final=False) == ([SPEECH[0]], 5000)


def test_speech_followed_by_a_pause_is_finished() -> None:
    assert split_finished(SPEECH, 12_000, 600, is_final=False) == (SPEECH, 11_500)


def test_the_undecided_tail_never_reaches_back_into_finished_speech() -> None:
    assert split_finished(SPEECH, 9400, 300, is_final=False) == (SPEECH, 9000)


def test_silence_is_consumed_up_to_a_possible_first_word() -> None:
    assert split_finished([], 10_000, 600, is_final=False) == ([], 9500)
