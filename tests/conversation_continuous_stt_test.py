import sys
import threading
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "tools" / "conversation"
sys.path.insert(0, str(ROOT))
from continuous_stt import TurnRecognizer, text_after_prefix


class Client:
    def __init__(self):
        self.starts = 0
        self.blocks = []
        self.turn_text = ""
        self.finalizes = 0
        self.cancels = 0
        self.active = False

    def start_stream(self, **kwargs):
        self.starts += 1
        self.active = True
        self.turn_text = ""

    def feed(self, block):
        if not self.active:
            raise AssertionError("audio reached the recognizer outside a turn")
        self.blocks.append(block)
        if block.strip(b"\0"):
            self.turn_text += block.decode()
        return self.turn_text

    def finalize(self):
        self.finalizes += 1
        self.active = False
        return self.turn_text

    def cancel(self):
        self.cancels += 1
        self.active = False
        self.turn_text = ""


def completed(recognizer):
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        value = recognizer.completed()
        if value is not None:
            return value
        time.sleep(0.005)
    raise AssertionError("turn was not delivered")


class TurnRecognitionTest(unittest.TestCase):
    def setUp(self):
        self.stop = threading.Event()
        self.client = Client()
        self.partials = []
        self.recognition = TurnRecognizer(
            self.client, 16000, "auto", self.stop,
            lambda text, generation: self.partials.append((text, generation)))
        self.recognition.start()

    def tearDown(self):
        self.recognition.close()

    def test_each_turn_opens_and_finalizes_its_own_stream(self):
        first = b"Primeira fala "
        quiet = bytes(1024)
        second = b"Segunda fala"
        self.recognition.open_turn([first], 0)
        self.recognition.feed(quiet)
        self.recognition.commit_turn(10)
        self.assertEqual(completed(self.recognition), ("Primeira fala", 0, 10))
        self.recognition.open_turn([second], 0)
        self.recognition.feed(quiet)
        self.recognition.commit_turn(20)
        self.assertEqual(completed(self.recognition), ("Segunda fala", 0, 20))
        self.assertEqual(self.client.starts, 2)
        self.assertEqual(self.client.finalizes, 2)
        self.assertEqual(self.client.cancels, 0)
        self.assertEqual(self.client.blocks, [first, quiet, second, quiet])
        self.assertIn(("Segunda fala", 0), self.partials)

    def test_audio_before_open_is_not_fed(self):
        self.recognition.feed(b"eco do assistente")
        time.sleep(0.02)
        self.recognition.open_turn([b"Oi"], 1)
        self.recognition.commit_turn(5)
        self.assertEqual(completed(self.recognition), ("Oi", 1, 5))
        self.assertEqual(self.client.starts, 1)
        self.assertEqual(self.client.blocks, [b"Oi"])

    def test_discarded_turn_cancels_stream_and_cannot_leak_into_next_turn(self):
        self.recognition.open_turn([b"Fala cancelada "], 0)
        self.recognition.feed(b"mais eco")
        self.recognition.discard()
        time.sleep(0.02)
        self.recognition.open_turn([b"Fala nova"], 1)
        self.recognition.commit_turn(20)
        self.assertEqual(completed(self.recognition), ("Fala nova", 1, 20))
        self.assertEqual(self.client.starts, 2)
        self.assertEqual(self.client.cancels, 1)
        self.assertEqual(self.client.finalizes, 1)

    def test_delayed_punctuation_helper_remains_available(self):
        self.assertEqual(text_after_prefix("Sim. Pode continuar.", "Sim"), "Pode continuar.")
        self.assertEqual(text_after_prefix("Sim, pode continuar.", "Sim."), "pode continuar.")
        self.assertEqual(text_after_prefix("Sim. Sim.", "Sim."), "Sim.")

    def test_recognizer_errors_surface_instead_of_silently_recreating_stream(self):
        def fail(block):
            raise RuntimeError("decoder failed")
        self.client.feed = fail
        self.recognition.open_turn([b"audio"], 0)
        deadline = time.monotonic() + 2
        while self.recognition.failure is None and time.monotonic() < deadline:
            time.sleep(0.005)
        with self.assertRaisesRegex(RuntimeError, "decoder failed"):
            self.recognition.completed()
        self.assertEqual(self.client.starts, 1)


if __name__ == "__main__":
    unittest.main()
