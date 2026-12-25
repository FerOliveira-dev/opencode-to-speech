import importlib.util
import json
import socket
import sys
import threading
import types
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1] / "tools/nemotron-local"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


microphone = load("microphone")
dictate = load("dictate")


class Abort(Exception):
    pass


class Backend:
    CallbackAbort = Abort

    def __init__(self):
        self.opens = 0
        self.stopped = False
        self.closed = False
        self.active = False

    def query_devices(self, kind):
        assert kind == "input"
        return {"default_samplerate": 48000.0, "max_input_channels": 2}

    def RawInputStream(self, **args):
        self.opens += 1
        self.args = args
        return self

    def start(self):
        self.active = True

    def stop(self):
        self.active = False
        self.stopped = True

    def close(self):
        self.closed = True

    def feed(self, pcm, status=False):
        self.args["callback"](pcm, len(pcm) // 2, None, status)


class ContinuousCaptureTest(unittest.TestCase):
    def test_one_open_stream_delivers_each_sample_once_and_closes_on_stop(self):
        backend = Backend()
        stopped = threading.Event()
        with microphone.Microphone(stopped, backend) as capture:
            output = iter(capture)
            for pcm in (b"\x01\x00", b"\x02\x00\x03\x00", b"\x04\x00"):
                backend.feed(pcm)
                self.assertEqual(next(output), pcm)
            self.assertEqual(backend.opens, 1)
            self.assertEqual(backend.args["blocksize"], 0, "use native callback timing, not utterance-sized windows")
            self.assertEqual(backend.args["channels"], 1)
            self.assertEqual(backend.args["dtype"], "int16")
            stopped.set()
            with self.assertRaises(StopIteration):
                next(output)
        self.assertTrue(backend.stopped)
        self.assertTrue(backend.closed)

    def test_audio_overrun_is_visible_instead_of_dropping_speech(self):
        backend = Backend()
        with microphone.Microphone(threading.Event(), backend) as capture:
            for _ in range(64):
                backend.feed(b"\x00\x00")
            with self.assertRaises(Abort):
                backend.feed(b"\x00\x00")
            with self.assertRaisesRegex(RuntimeError, "não acompanhou"):
                next(iter(capture))
        self.assertTrue(backend.closed)

    def test_device_overflow_stops_capture_without_silently_skipping_samples(self):
        backend = Backend()
        with microphone.Microphone(threading.Event(), backend) as capture:
            with self.assertRaises(Abort):
                backend.feed(b"\x00\x00", status=True)
            with self.assertRaisesRegex(RuntimeError, "perdeu amostras"):
                next(iter(capture))

    def test_recording_limit_ends_one_stream_without_reopening_the_microphone(self):
        backend = Backend()
        with microphone.Microphone(threading.Event(), backend, max_seconds=1) as capture:
            backend.feed(b"\x00\x00" * 48001)
            output = iter(capture)
            self.assertEqual(len(next(output)), 96000)
            with self.assertRaises(StopIteration):
                next(output)
        self.assertEqual(backend.opens, 1)

    def test_already_cancelled_capture_does_not_open_a_microphone(self):
        backend = Backend()
        stopped = threading.Event()
        stopped.set()
        with microphone.Microphone(stopped, backend) as capture:
            self.assertEqual(list(capture), [])
        self.assertEqual(backend.opens, 0)

    def test_disconnected_microphone_is_an_error(self):
        backend = Backend()
        with microphone.Microphone(threading.Event(), backend) as capture:
            backend.active = False
            with self.assertRaisesRegex(RuntimeError, "inesperadamente"):
                next(iter(capture))

    def test_missing_default_microphone_has_an_actionable_error(self):
        backend = Backend()
        with patch.object(backend, "query_devices", side_effect=RuntimeError("device -1")):
            with self.assertRaisesRegex(RuntimeError, "Microfone padrão indisponível"):
                with microphone.Microphone(threading.Event(), backend):
                    pass
        self.assertEqual(backend.opens, 0)

    def test_resident_recognizer_publishes_live_text_before_capture_ends(self):
        events = []
        control = {"lock": threading.Lock(), "stop": None}
        sent = [b"\x01\x00\x02\x00", b"\x03\x00"]

        class Samples:
            def __init__(self, pcm): self.pcm = pcm
            def astype(self, _dtype): return self
            def __truediv__(self, _divisor): return self

        class Stream:
            def __init__(self): self.options = {}; self.received = []; self.finished = False; self.drained = False
            def set_option(self, key, value): self.options[key] = value
            def get_option(self, key): return self.options[key]
            def accept_waveform(self, rate, samples):
                self.received.append(samples.pcm)
                self.rate = rate
            def input_finished(self): self.finished = True

        class Recognizer:
            def __init__(self):
                self.opens = 0
                self.stream = None
                self.pending = False
                self.offline_calls = []
            def create_stream(self):
                self.opens += 1; self.stream = Stream(); return self.stream
            def is_ready(self, stream):
                return len(stream.received) > getattr(self, "decoded", 0) or (stream.finished and not stream.drained)
            def decode_stream(self, stream):
                self.decoded = len(stream.received)
                if stream.finished: stream.drained = True
            def get_result_all(self, stream):
                return types.SimpleNamespace(
                    text=f"Fala {len(stream.received)}. <pt-PT>", tokens=["Fala", ".", "<pt-PT>"])
            def transcribe_offline(self, pcm, rate, language):
                self.offline_calls.append((pcm, rate, language))
                return "Fala 2, oficial."

        recognizer = Recognizer()
        test = self

        class LiveMicrophone:
            rate = 48000
            def __init__(self, stopped): self.stopped = stopped
            def __enter__(self): return self
            def __exit__(self, *_args): self.stopped.set()
            def __iter__(self):
                test.assertEqual(events[0]["event"], "started")
                yield sent[0]
                test.assertEqual(events[-1]["partial"], "Fala 1.")
                yield sent[1]
                test.assertEqual(events[-1]["partial"], "Fala 2.")
                control["stop"]()

        numpy = types.SimpleNamespace(frombuffer=lambda data, dtype: Samples(data), float32="float32")
        with patch.dict(sys.modules, {"numpy": numpy, "microphone": types.SimpleNamespace(Microphone=LiveMicrophone)}), patch.object(dictate, "emit", side_effect=events.append):
            dictate.recognize(recognizer, control)
        self.assertEqual(recognizer.opens, 1)
        self.assertEqual(recognizer.stream.received, sent)
        self.assertTrue(recognizer.stream.finished)
        self.assertEqual(recognizer.stream.options, {"language": "auto", "keep_leading_punct": "1"})
        self.assertEqual(recognizer.offline_calls, [(b"\x01\x00\x02\x00\x03\x00", 48000, "auto")])
        self.assertEqual(events[-1], {"event": "transcript", "confirmed": "Fala 2, oficial.", "partial": "", "final": True})
        self.assertTrue(any(not event["final"] for event in events if event["event"] == "transcript"))
        self.assertIsNone(control["stop"])

    def test_language_tags_are_removed_without_touching_dictated_text(self):
        self.assertEqual(
            dictate.clean_transcript("Bom dia, tudo bem? <pt-PT>  Tudo certo <en-US>"),
            "Bom dia, tudo bem? Tudo certo")

    def test_resident_rpc_serves_conversation_and_cleans_streaming_text(self):
        class Samples:
            def __init__(self, pcm): self.pcm = pcm
            def astype(self, _dtype): return self
            def __truediv__(self, _divisor): return self

        class Stream:
            def __init__(self):
                self.options = {}
                self.received = []
                self.finished = False
                self.drained = False
            def set_option(self, key, value): self.options[key] = value
            def get_option(self, key): return self.options[key]
            def accept_waveform(self, rate, samples):
                self.received.append(samples.pcm)
                self.rate = rate
            def input_finished(self): self.finished = True

        class Recognizer:
            def __init__(self):
                self.stream = None
                self.offline_calls = []
            def create_stream(self):
                self.stream = Stream()
                return self.stream
            def is_ready(self, stream):
                return len(stream.received) > getattr(self, "decoded", 0) or (stream.finished and not stream.drained)
            def decode_stream(self, stream):
                self.decoded = len(stream.received)
                if stream.finished:
                    stream.drained = True
            def get_result_all(self, stream):
                return types.SimpleNamespace(
                    text=f"Parcial {len(stream.received)}. <pt-BR>", tokens=[])
            def transcribe_offline(self, pcm, rate, language):
                self.offline_calls.append((pcm, rate, language))
                return "Texto final, oficial. <pt-BR>"

        def send(file, payload):
            file.write((json.dumps(payload) + "\n").encode("utf-8"))
            file.flush()

        def receive(file):
            return json.loads(file.readline().decode("utf-8"))

        recognizer = Recognizer()
        numpy = types.SimpleNamespace(frombuffer=lambda data, dtype: Samples(data), float32="float32")
        with patch.dict(sys.modules, {"numpy": numpy}):
            info, server = dictate.start_rpc_server(recognizer, None)
            try:
                with socket.create_connection((info["host"], info["port"]), timeout=2) as sock:
                    file = sock.makefile("rwb")
                    send(file, {"token": "errado"})
                    self.assertEqual(receive(file), {"event": "error", "message": "token inválido"})
                with socket.create_connection((info["host"], info["port"]), timeout=2) as sock:
                    file = sock.makefile("rwb")
                    send(file, {"token": info["token"]})
                    self.assertEqual(receive(file), {"event": "ready"})
                    send(file, {"cmd": "start", "language": "pt-BR", "rate": 48000})
                    self.assertEqual(receive(file), {"event": "ready"})
                    self.assertEqual(recognizer.stream.options, {"language": "pt-BR", "keep_leading_punct": "1"})
                    pcm = b"\x01\x00\x02\x00"
                    send(file, {"cmd": "audio", "pcm": pcm.hex()})
                    self.assertEqual(receive(file), {"event": "partial", "text": "Parcial 1."})
                    send(file, {"cmd": "finalize"})
                    self.assertEqual(receive(file), {"event": "final", "text": "Parcial 1."})
                    self.assertTrue(recognizer.stream.finished)
                    self.assertEqual(recognizer.offline_calls, [],
                                     "conversation finalize must reuse the streaming turn")
                    send(file, {"cmd": "close"})
                    self.assertEqual(receive(file), {"event": "closed"})
            finally:
                server.shutdown()
                server.server_close()


if __name__ == "__main__":
    unittest.main()
