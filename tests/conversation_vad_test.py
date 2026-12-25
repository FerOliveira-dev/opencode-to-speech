import importlib.util
import os
import sys
import types
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / "tools" / "conversation"


def load_worker():
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    spec = importlib.util.spec_from_file_location("conversation_worker", ROOT / "worker.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FakeDetector:
    """Scripted VAD: speech only while the caller flags it as speech."""

    def __init__(self, config, buffer_size_in_seconds=30):
        self._speech = False
        self._pending = False

    def accept_waveform(self, samples):
        self._pending = bool(getattr(self, "_next", False))

    def is_speech_detected(self):
        return self._pending

    def empty(self):
        return not self._pending

    def pop(self):
        self._pending = False

    def reset(self):
        self._pending = False


def install_fake_sherpa():
    module = types.ModuleType("sherpa_onnx")
    module.VoiceActivityDetector = FakeDetector

    class VadConfig:
        class silero_vad:
            pass

        def __init__(self):
            self.silero_vad = type(self).silero_vad()
            self.sample_rate = 16000
            self.debug = False

    module.VadModelConfig = VadConfig
    sys.modules["sherpa_onnx"] = module
    return module


class SileroVoiceGateTest(unittest.TestCase):
    def test_gate_reports_speech_only_when_detector_does(self):
        install_fake_sherpa()
        worker = load_worker()
        gate = worker.SileroVoiceGate("/tmp/silero_vad.onnx")
        self.assertTrue(gate.enabled)
        block = bytes(512 * 2)
        gate._detector._next = False
        self.assertFalse(gate.feed(block))
        gate._detector._next = True
        self.assertTrue(gate.feed(block))

    def test_worker_import_does_not_require_sherpa(self):
        sys.modules.pop("sherpa_onnx", None)
        worker = load_worker()
        self.assertTrue(hasattr(worker, "SileroVoiceGate"))
        args = worker.parse_args(["--no-vad"])
        self.assertTrue(args.no_vad)

    def test_live_worker_requires_vad_model_unless_explicitly_disabled(self):
        sys.modules.pop("sherpa_onnx", None)
        worker = load_worker()
        live = worker.ConversationWorker.__new__(worker.ConversationWorker)
        live.args = Namespace(no_vad=False)
        live.mic = Namespace(rate=16000)
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "VAD Silero.*ausente"):
                live._load_voice_gate()
        live.args = Namespace(no_vad=True)
        self.assertIsNone(live._load_voice_gate())


if __name__ == "__main__":
    unittest.main()
