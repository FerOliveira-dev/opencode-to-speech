import sys
import threading
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "tools" / "conversation"
sys.path.insert(0, str(ROOT))
from continuous_stt import ContinuousRecognizer, text_after_prefix


class Client:
    def __init__(self):
        self.starts = 0
        self.blocks = []
        self.text = ""
        self.finalizes = 0
        self.cancels = 0

    def start_stream(self, **kwargs):
        self.starts += 1

    def feed(self, block):
        self.blocks.append(block)
        if block.strip(b"\0"):
            self.text += block.decode()
        return self.text

    def finalize(self):
        self.finalizes += 1
        raise AssertionError("continuous stream must never finalize on turn boundaries")

    def cancel(self):
        self.cancels += 1
        raise AssertionError("continuous stream must never reset on turn boundaries")


def completed(recognizer):
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        value = recognizer.completed()
        if value is not None:
            return value
        time.sleep(0.005)
    raise AssertionError("turn was not delivered")


class ContinuousRecognitionTest(unittest.TestCase):
    def setUp(self):
        self.stop = threading.Event()
        self.client = Client()
        self.partials = []
        self.recognition = ContinuousRecognizer(
            self.client, 16000, "auto", self.stop,
            lambda text, generation: self.partials.append((text, generation)))
        self.recognition.start()

    def tearDown(self):
        self.recognition.close()

    def test_same_stream_for_two_turns_with_no_audio_replay_or_flush(self):
        first = b"Primeira fala "
        quiet = bytes(1024)
        second = b"Segunda fala"
        # Recognition receives onset before the VAD opens a conversational turn.
        self.recognition.feed(first)
        self.recognition.open_turn(0, 0)
        self.recognition.feed(quiet)
        self.recognition.commit_turn(10)
        self.assertEqual(completed(self.recognition), ("Primeira fala", 0, 10))
        self.recognition.feed(quiet)
        self.recognition.open_turn(0, 0)
        self.recognition.feed(second)
        self.recognition.feed(quiet)
        self.recognition.commit_turn(20)
        self.assertEqual(completed(self.recognition), ("Segunda fala", 0, 20))
        self.assertEqual(self.client.starts, 1)
        self.assertEqual(self.client.blocks, [first, quiet, quiet, second, quiet])
        self.assertEqual(self.client.finalizes, 0)
        self.assertEqual(self.client.cancels, 0)
        self.assertIn(("Segunda fala", 0), self.partials)

    def test_discarded_turn_cannot_leak_into_next_turn(self):
        self.recognition.open_turn(0, 0)
        self.recognition.feed(b"Fala cancelada ")
        self.recognition.discard()
        self.recognition.open_turn(0, 1)
        self.recognition.feed(b"Fala nova")
        self.recognition.commit_turn(20)
        self.assertEqual(completed(self.recognition), ("Fala nova", 1, 20))
        self.assertEqual(self.client.starts, 1)
        self.assertEqual(self.client.cancels, 0)

    def test_delayed_punctuation_does_not_repeat_previous_turn(self):
        self.assertEqual(text_after_prefix("Sim. Pode continuar.", "Sim"), "Pode continuar.")
        self.assertEqual(text_after_prefix("Sim, pode continuar.", "Sim."), "pode continuar.")
        self.assertEqual(text_after_prefix("Sim. Sim.", "Sim."), "Sim.")

    def test_recognizer_errors_surface_instead_of_silently_recreating_stream(self):
        def fail(block):
            raise RuntimeError("decoder failed")
        self.client.feed = fail
        self.recognition.feed(b"audio")
        deadline = time.monotonic() + 2
        while self.recognition.failure is None and time.monotonic() < deadline:
            time.sleep(0.005)
        with self.assertRaisesRegex(RuntimeError, "decoder failed"):
            self.recognition.completed()
        self.assertEqual(self.client.starts, 1)


if __name__ == "__main__":
    unittest.main()
