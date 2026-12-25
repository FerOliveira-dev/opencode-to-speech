import importlib.util
import sys
import threading
import time
import types
import unittest
from argparse import Namespace
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "tools" / "conversation"


def load_worker():
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    spec = importlib.util.spec_from_file_location("conversation_worker_loop", ROOT / "worker.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def loud_block():
    return (10000).to_bytes(2, "little", signed=True) * 512


class FakeMic:
    def __init__(self, blocks, sleep=0.05):
        self._blocks = list(blocks)
        self._sleep = sleep
        self.rate = 16000

    def read(self, timeout=0.05):
        if self._blocks:
            time.sleep(self._sleep)
            return self._blocks.pop(0)
        return None


class FakeGate:
    """Scripted VAD: returns the next scripted verdict, then False."""

    def __init__(self, verdicts):
        self._verdicts = list(verdicts)

    def feed(self, block):
        return self._verdicts.pop(0) if self._verdicts else False

    def reset(self):
        pass


class FakeNemotron:
    def __init__(self):
        self.starts = 0
        self.feeds = 0

    def start_stream(self, language="auto", rate=16000):
        self.starts += 1

    def feed(self, block):
        self.feeds += 1
        return "oi"

    def finalize(self):
        self.finalizes = getattr(self, "finalizes", 0) + 1
        return "oi"


class FakePlayer:
    def __init__(self, busy=False, idle=False):
        self._busy = busy
        self._idle = idle
        self.stopped = False

    def is_busy(self):
        return self._busy

    def is_idle(self):
        return self._idle

    def output_level(self):
        return 0.0

    def stop(self):
        self.stopped = True
        self._busy = False


class FakeLibra:
    def __init__(self):
        self.cancelled = False

    def cancel(self):
        self.cancelled = True


class ScriptedMic:
    """Returns scripted blocks then pads; calls on_read(block index) before
    each read so the test can mutate worker state mid-run."""

    def __init__(self, blocks, pad=None, on_read=None):
        self._blocks = list(blocks)
        self._pad = pad if pad is not None else bytes(1024)
        self._on_read = on_read or (lambda _idx: None)
        self.rate = 16000
        self.reads = 0

    def read(self, timeout=0.05):
        time.sleep(0.001)
        idx = self.reads
        self.reads += 1
        self._on_read(idx)
        if idx < len(self._blocks):
            return self._blocks[idx]
        return self._pad


def make_worker(worker_mod, mic, player, nemotron, gate=None, assistant_active=True, barge_in=False, stream_open=False):
    worker = worker_mod.ConversationWorker.__new__(worker_mod.ConversationWorker)
    worker.args = Namespace(
        silence_ms=800, barge_in_ms=180, initiative_ms=0, initiative_max=0,
        echo_guard_db=0.0, lang="pt", stt_lang="auto", threshold_db=None,
    )
    worker.state_lock = threading.RLock()
    worker.generation = 0
    worker.cancel_event = threading.Event()
    worker.segment_queue = None
    worker.splitter = None
    worker.assistant_active = assistant_active
    worker.stream_open = stream_open
    worker.assistant_ended_at = time.monotonic() if stream_open else time.monotonic() - 10.0
    worker.turn_thread = threading.Thread(target=lambda: None)
    worker.turn_thread.start()
    worker.turn_thread.join()
    worker.player = player
    worker.mic = mic
    worker.nemotron = nemotron
    worker.voice_gate = gate
    worker.stop_event = threading.Event()
    worker.microphone_muted = threading.Event()
    worker.microphone_generation = 0
    worker.aec = None
    worker.barge_in = barge_in
    worker.libra = FakeLibra()
    worker.echo_mode = "off"
    worker.phase = "listening"
    worker.response_lang = "pt"
    return worker


def run_loop(worker, seconds=0.4):
    failures = []
    def run():
        try:
            worker._loop(-40.0)
        except Exception as error:
            failures.append(error)
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    time.sleep(seconds)
    worker.stop_event.set()
    thread.join(timeout=2.0)
    if failures:
        raise failures[0]


class WorkerLoopRecoveryTest(unittest.TestCase):
    def test_two_spoken_turns_share_one_recognition_stream_and_feed_all_pcm_once(self):
        mod = load_worker()
        events = []
        mod.emit = lambda event, **payload: events.append((event, payload))
        first = loud_block()
        second = (15000).to_bytes(2, "little", signed=True) * 512
        quiet = bytes(1024)
        blocks = [first] * 2 + [quiet] * 8 + [second] * 2 + [quiet] * 8
        nemotron = FakeNemotron()
        fed = []
        text = [""]
        def feed(block):
            fed.append(block)
            if block == first:
                text[0] = "Primeira fala."
            elif block == second:
                text[0] = "Primeira fala. Segunda fala."
            return text[0]
        nemotron.feed = feed
        worker = make_worker(
            mod, FakeMic(blocks, sleep=0.003), FakePlayer(busy=False, idle=True), nemotron,
            gate=FakeGate([True] * 2 + [False] * 8 + [True] * 2 + [False] * 8),
            assistant_active=False)
        worker.args.silence_ms = 160
        run_loop(worker, seconds=0.25)
        self.assertEqual([p["text"] for e, p in events if e == "user"], ["Primeira fala.", "Segunda fala."])
        self.assertEqual(nemotron.starts, 1)
        self.assertEqual(getattr(nemotron, "finalizes", 0), 0)
        self.assertEqual(fed, blocks, "silence and onset reach the same stream once, without replay")

    def test_mute_discards_only_text_turn_and_never_recreates_recognizer(self):
        mod = load_worker()
        events = []
        mod.emit = lambda event, **payload: events.append((event, payload))
        before = loud_block()
        muted = (20000).to_bytes(2, "little", signed=True) * 512
        after = (15000).to_bytes(2, "little", signed=True) * 512
        fed = []
        nemotron = FakeNemotron()
        text = [""]
        def feed(block):
            fed.append(block)
            if block == before:
                text[0] = "Antes."
            elif block == after:
                text[0] = "Antes. Depois."
            return text[0]
        nemotron.feed = feed
        holder = {}
        def on_read(index):
            worker = holder["worker"]
            if index == 2:
                worker.microphone_generation += 1
                worker.microphone_muted.set()
            elif index == 4:
                worker.microphone_muted.clear()
        worker = make_worker(
            mod, ScriptedMic([before] * 2 + [muted] * 2 + [bytes(1024)] + [after] * 2, on_read=on_read),
            FakePlayer(busy=False, idle=True), nemotron, gate=FakeGate([True] * 4),
            assistant_active=False)
        holder["worker"] = worker
        worker.args.silence_ms = 160
        run_loop(worker, seconds=0.2)
        self.assertEqual(nemotron.starts, 1)
        self.assertNotIn(muted, fed)
        self.assertEqual([p["text"] for e, p in events if e == "user"], ["Depois."])

    def test_preroll_is_bounded_by_pcm_duration_at_each_capture_rate(self):
        mod = load_worker()
        for rate in (16000, 48000):
            with self.subTest(rate=rate):
                captured = mod.CapturedPreRoll(rate)
                blocks = [bytes([i]) * length for i, length in
                          enumerate([512, 2048, 4096, 1024] * 30)]
                for block in blocks:
                    captured.append(block)
                self.assertEqual(b"".join(captured), b"".join(blocks)[-rate * 3:])
                self.assertEqual(captured.size, rate * 3)
                captured.clear()
                self.assertEqual(list(captured), [])
                self.assertEqual(captured.size, 0)

    def test_delayed_voice_confirmation_keeps_soft_beginning_of_sentence(self):
        mod = load_worker()
        mod.emit = lambda *args, **kwargs: None
        # A quiet onset followed by a slow first word: confirmation arrives
        # after 704 ms, beyond the former 14-block (448 ms) pre-roll.
        onset = (150).to_bytes(2, "little", signed=True) * 512
        speech = [onset] * 6 + [loud_block()] * 16
        nemotron = FakeNemotron()
        fed = []
        nemotron.feed = lambda block: fed.append(block) or ""
        worker = make_worker(
            mod, FakeMic(speech, sleep=0.001),
            FakePlayer(busy=False, idle=True), nemotron,
            gate=FakeGate([False] * 20 + [True] * 2), assistant_active=False)
        run_loop(worker, seconds=0.15)
        self.assertEqual(nemotron.starts, 1)
        self.assertEqual(b"".join(fed), b"".join(speech),
                         "VAD confirmation must not discard the first syllables")

    def test_initial_audio_has_no_injected_silence_and_its_partial_is_kept(self):
        mod = load_worker()
        events = []
        mod.emit = lambda event, **payload: events.append((event, payload))
        nemotron = FakeNemotron()
        fed = []

        def recognize_initial(block):
            fed.append(block)
            return "Sim, pode continuar." if len(fed) == 1 else ""

        nemotron.feed = recognize_initial
        nemotron.finalize = lambda: ""
        worker = make_worker(
            mod, FakeMic([loud_block()] * 2 + [bytes(1024)] * 12, sleep=0.001),
            FakePlayer(busy=False, idle=True), nemotron,
            gate=FakeGate([True] * 2), assistant_active=False)
        worker.args.silence_ms = 160
        run_loop(worker, seconds=0.2)
        self.assertEqual(fed[0], loud_block(), "first captured block reaches the continuous recognizer")
        self.assertEqual(b"".join(fed), loud_block() * 2 + bytes(1024) * 12,
                         "captured PCM is sent once without artificial padding")
        self.assertTrue(any(event == "partial" and payload.get("text") == "Sim, pode continuar."
                            for event, payload in events))
        self.assertEqual([payload["text"] for event, payload in events if event == "user"],
                         ["Sim, pode continuar."])

    def test_visible_partial_is_delivered_when_final_flush_is_empty(self):
        mod = load_worker()
        events = []
        mod.emit = lambda event, **payload: events.append((event, payload))
        nemotron = FakeNemotron()
        nemotron.feed = lambda block: "Pode ler o resumo?" if block == loud_block() else ""
        nemotron.finalize = lambda: ""
        worker = make_worker(
            mod, FakeMic([loud_block()] * 4 + [bytes(1024)] * 30, sleep=0.001),
            FakePlayer(busy=False, idle=True), nemotron,
            gate=FakeGate([True] * 4), assistant_active=False)
        worker.args.silence_ms = 160
        run_loop(worker, seconds=0.2)
        self.assertTrue(any(event == "partial" and payload.get("text") == "Pode ler o resumo?"
                            for event, payload in events))
        delivered = [payload["text"] for event, payload in events if event == "user"]
        self.assertEqual(delivered, ["Pode ler o resumo?"])

    def test_playback_end_keeps_the_microphone_preroll(self):
        mod = load_worker()
        player = FakePlayer(busy=True, idle=False)
        nemotron = FakeNemotron()
        fed = []
        original_feed = nemotron.feed

        def record_feed(block):
            fed.append(block)
            return original_feed(block)

        nemotron.feed = record_feed

        def end_playback(index):
            if index == 3:
                player._busy = False
                player._idle = True

        worker = make_worker(
            mod, ScriptedMic([loud_block()] * 6, on_read=end_playback),
            player, nemotron, gate=FakeGate([False] * 4 + [True] * 2),
            barge_in=True, stream_open=False)
        worker.aec = object()
        run_loop(worker, seconds=0.15)
        self.assertEqual(nemotron.starts, 1)
        self.assertIn(loud_block() * 6, b"".join(fed),
                      "finishing playback must not erase the beginning of the user's speech")

    def test_greeting_stays_with_following_question_for_synthesis(self):
        mod = load_worker()
        splitter = mod.SentenceSplitter()
        self.assertEqual(splitter.feed("Olá!"), [])
        self.assertEqual(splitter.feed(" Como posso ajudar hoje?"), ["Olá! Como posso ajudar hoje?"])
        self.assertEqual(splitter.flush(), "")

    def test_short_standalone_reply_is_not_lost(self):
        mod = load_worker()
        splitter = mod.SentenceSplitter()
        self.assertEqual(splitter.feed("Olá!"), [])
        self.assertEqual(splitter.flush(), "Olá!")

    def test_tts_language_preserves_auto_and_all_configured_languages(self):
        mod = load_worker()
        for language in ["auto", "pt", "en", "fr", "ja"]:
            worker = mod.ConversationWorker.__new__(mod.ConversationWorker)
            worker.args = Namespace(lang=language, stt_lang="auto")
            self.assertEqual(worker._default_lang(), language)
            self.assertEqual(worker._stt_lang(), "auto")

    def test_barge_in_silences_player_while_continuous_recognition_is_blocked(self):
        mod = load_worker()
        player = FakePlayer(busy=True, idle=False)
        nemotron = FakeNemotron()
        entered = threading.Event()
        release = threading.Event()
        def blocking_feed(block):
            entered.set()
            release.wait(timeout=2)
            return "oi"

        nemotron.feed = blocking_feed
        worker = make_worker(
            mod, FakeMic([loud_block()] * 16, sleep=0.005), player, nemotron,
            gate=FakeGate([True] * 16), barge_in=True, stream_open=True)
        thread = threading.Thread(target=worker._loop, args=(-40.0,), daemon=True)
        thread.start()
        try:
            self.assertTrue(entered.wait(timeout=1), "continuous recognition should already be feeding")
            deadline = time.monotonic() + 1
            while not player.stopped and time.monotonic() < deadline:
                time.sleep(0.005)
            self.assertTrue(player.stopped, "STT must not block local interruption")
            self.assertEqual(nemotron.starts, 1)
        finally:
            worker.stop_event.set()
            release.set()
            thread.join(timeout=2)
        self.assertFalse(thread.is_alive())

    def test_stuck_assistant_turn_releases_microphone(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        # Recover a finished turn once playback is actually idle.
        worker = make_worker(mod, FakeMic([loud_block() for _ in range(4)]), FakePlayer(busy=False, idle=True), nemotron)
        run_loop(worker)
        self.assertFalse(worker.assistant_active, "assistant_active must clear after the turn ends")

    def test_ended_text_does_not_hide_audio_still_playing(self):
        mod = load_worker()
        worker = make_worker(mod, FakeMic([]), FakePlayer(busy=True, idle=False), FakeNemotron())
        run_loop(worker, seconds=0.1)
        self.assertTrue(worker.assistant_active, "queued speech remains interruptible after the 1.5 s timeout")

    def test_barge_in_cuts_queued_audio_after_text_ended(self):
        mod = load_worker()
        player = FakePlayer(busy=True, idle=False)
        worker = make_worker(
            mod, FakeMic([loud_block()] * 16, sleep=0.01), player, FakeNemotron(),
            gate=FakeGate([True] * 16), barge_in=True, stream_open=False)
        # Text ended ten seconds ago; audio is still playing.
        run_loop(worker, seconds=0.4)
        self.assertTrue(player.stopped, "barge-in must cut buffered playback even after assistant-end")
        self.assertTrue(worker.libra.cancelled)

    def test_player_is_silenced_before_blocking_libra_cleanup(self):
        mod = load_worker()
        player = FakePlayer(busy=True, idle=False)
        worker = make_worker(mod, FakeMic([]), player, FakeNemotron())
        entered = threading.Event()
        release = threading.Event()

        def blocking_cancel():
            entered.set()
            release.wait(timeout=2)

        worker.libra.cancel = blocking_cancel
        thread = threading.Thread(target=worker.cancel_assistant)
        thread.start()
        try:
            self.assertTrue(entered.wait(timeout=1))
            self.assertTrue(player.stopped, "network cleanup must not delay silencing the player")
        finally:
            release.set()
            thread.join(timeout=2)

    def test_mic_opens_utterance_after_playback_stops(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        worker = make_worker(mod, FakeMic([loud_block() for _ in range(16)]), FakePlayer(busy=False, idle=True), nemotron)
        run_loop(worker, seconds=1.2)
        self.assertGreaterEqual(nemotron.starts, 1, "mic blocks must open a recognition stream once playback stops")

    def test_barge_in_cuts_assistant_after_vad_confirms_once(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        player = FakePlayer(busy=True, idle=False)
        # VAD confirms once, then goes quiet: sustained loud speech with at
        # least one voice confirmation must open and cut the assistant.
        worker = make_worker(
            mod, FakeMic([loud_block() for _ in range(16)], sleep=0.02),
            player, nemotron, gate=FakeGate([True]), assistant_active=True, barge_in=True, stream_open=True)
        run_loop(worker, seconds=1.0)
        self.assertGreaterEqual(nemotron.starts, 1, "loud speech must open a stream during playback")
        self.assertFalse(worker.assistant_active, "barge-in must cancel the assistant turn")
        self.assertTrue(player.stopped, "player must be stopped on barge-in")

    def test_echo_alone_never_opens_or_cuts(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        player = FakePlayer(busy=True, idle=False)
        # VAD never confirms: pure echo (loud, no voice) must not open a
        # stream or cut the assistant, otherwise garbage echo text is sent
        # to the model and the AI talks over itself.
        worker = make_worker(
            mod, FakeMic([loud_block() for _ in range(16)], sleep=0.02),
            player, nemotron, gate=FakeGate([]), assistant_active=True, barge_in=True, stream_open=True)
        run_loop(worker, seconds=1.0)
        self.assertEqual(nemotron.starts, 1, "recognition stays continuous even while echo is rejected")
        self.assertTrue(worker.assistant_active, "echo alone must not cancel the assistant")
        self.assertFalse(player.stopped)

    def test_stale_voice_evidence_does_not_reopen_after_finalize(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        player = FakePlayer(busy=False, idle=False)
        # 1) A real utterance opens with VAD confirmation; two silent blocks
        #    finalize it (silence_ms=64) so the next block is already loud.
        # 2) A new assistant turn starts at that very block; sustained loud
        #    audio with no VAD confirmation (echo) must not open a second
        #    stream using voice-confirmation state left over from utterance 1.
        holder = {}
        flip = {"done": False}

        def on_read(idx):
            worker = holder.get("worker")
            if worker is not None and idx == 4 and not flip["done"]:
                flip["done"] = True
                worker.assistant_active = True
                worker.stream_open = True
                worker.assistant_ended_at = time.monotonic()

        blocks = (
            [loud_block(), loud_block()]       # 0,1: opens the real utterance
            + [bytes(512 * 2) for _ in range(2)]  # 2,3: silence -> finalize
            + [loud_block() for _ in range(8)]     # 4..11: echo after new turn
        )
        worker = make_worker(
            mod, ScriptedMic(blocks, on_read=on_read), player, nemotron,
            gate=FakeGate([True, True]), assistant_active=False, barge_in=True)
        holder["worker"] = worker
        worker.args.silence_ms = 64
        run_loop(worker, seconds=2.0)
        self.assertEqual(nemotron.starts, 1, "echo after finalize must not open a second stream")
        self.assertTrue(worker.assistant_active, "echo after finalize must not cancel the new turn")
        self.assertFalse(player.stopped)

    def test_barge_in_enabled_by_default_when_requested(self):
        mod = load_worker()
        worker = mod.ConversationWorker.__new__(mod.ConversationWorker)
        worker.args = Namespace(
            no_barge_in=False, barge_in=False, voice="aliya", lang="pt",
            style="", pace=None, temperature=0.5, gap=0.2)
        # __init__ only needs the args above plus ResidentTtsClient defaults.
        mod.ConversationWorker.__init__(worker, worker.args)
        self.assertTrue(worker.barge_in, "barge-in must start enabled without AEC/echo probing")
        self.assertTrue(worker.want_barge_in)

    def test_echo_classification_does_not_disable_barge_in_with_aec(self):
        mod = load_worker()
        worker = make_worker(mod, FakeMic([]), FakePlayer(), FakeNemotron(), assistant_active=False)
        worker.aec = object()  # AEC active: collected levels are background noise
        worker.echo_mode = "unknown"
        worker.barge_in = True
        # Levels just below threshold would previously classify as "high echo".
        worker.update_echo_mode([-39.0] * 20, -40.0)
        self.assertTrue(worker.barge_in, "AEC active must keep barge-in enabled")

    def test_classify_echo_only_flags_echo_above_threshold(self):
        mod = load_worker()
        self.assertEqual(mod.classify_echo([-41.0] * 20, -40.0, 6.0), "low")
        self.assertEqual(mod.classify_echo([-39.0] * 20, -40.0, 6.0), "high")
        self.assertIsNone(mod.classify_echo([-41.0] * 5, -40.0, 6.0))

    def test_without_vad_gate_silence_commits_the_spoken_turn(self):
        mod = load_worker()
        events = []
        mod.emit = lambda event, **payload: events.append((event, payload))
        loud = loud_block()
        quiet = bytes(1024)
        blocks = [loud] * 2 + [quiet] * 8
        nemotron = FakeNemotron()
        nemotron.feed = lambda block: "Bom dia, tudo bem." if block == loud else "Bom dia, tudo bem."
        worker = make_worker(
            mod, FakeMic(blocks, sleep=0.002), FakePlayer(busy=False, idle=True), nemotron,
            gate=None, assistant_active=False)
        worker.args.silence_ms = 64
        run_loop(worker, seconds=0.3)
        delivered = [payload["text"] for event, payload in events if event == "user"]
        self.assertEqual(delivered, ["Bom dia, tudo bem."])
        self.assertEqual(nemotron.starts, 1)
        self.assertEqual(getattr(nemotron, "finalizes", 0), 0)

    def test_vad_flicker_during_speech_does_not_cut_utterance(self):
        mod = load_worker()
        nemotron = FakeNemotron()
        # 2 loud blocks with VAD True open the utterance, then 32 loud blocks
        # with VAD False (flicker) lasting longer than silence_ms, then quiet.
        # The utterance must finalize exactly once, only after real silence.
        verdicts = [True, True] + [False] * 32 + [False] * 35
        blocks = [loud_block() for _ in range(34)] + [bytes(512 * 2) for _ in range(35)]
        worker = make_worker(
            mod, FakeMic(blocks, sleep=0.02), FakePlayer(busy=False, idle=True),
            nemotron, gate=FakeGate(verdicts), assistant_active=False)
        run_loop(worker, seconds=2.0)
        self.assertEqual(nemotron.starts, 1, "utterance must not be cut and reopened")
        self.assertEqual(getattr(nemotron, "finalizes", 0), 0, "silence must never finalize the recognition stream")


if __name__ == "__main__":
    unittest.main()
