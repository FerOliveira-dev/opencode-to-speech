#!/usr/bin/env python3
"""Worker de conversa por voz do plugin opencode-to-speech.

O áudio é local: Nemotron em streaming detecta e transcreve a fala,
Libra TTS fala em streaming e o cancelamento de eco do
PipeWire permite interromper por voz. O agente e o histórico vivem na sessão
oculta do OpenCode; este worker só troca eventos pelo stdin/stdout em JSON:

  worker -> plugin:
    {"event":"ready", ...}
    {"event":"status", "phase":"listening"|"thinking"|"speaking"}
    {"event":"user", "text":"..."}
    {"event":"idle", "first":true|false}
    {"event":"barge-in"}
    {"event":"error", "message":"...", "fatal":true|false}

  plugin -> worker:
    {"cmd":"assistant-delta", "delta":"..."}
    {"cmd":"assistant-flush"}
    {"cmd":"assistant-end"}
    {"cmd":"assistant-cancel"}
    {"cmd":"stop"}
"""
import argparse
import collections
import json
import math
import os
import queue
import re
import sys
import threading
import time
import wave
from pathlib import Path

import numpy as np

from audio_io import Microphone, Player
from echo_cancel import EchoCanceller
from nemotron_client import NemotronClient
from continuous_stt import TurnRecognizer
from tts_client import ResidentTtsClient, libra_style_info

_MARKDOWN = re.compile(r"[*_`#>]+")
_LINK = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_LIBRA_TAGS = re.compile(
    r"<(?:laugh|chuckle|giggle|snicker|sigh|gasp|breath|heavy breath|exhales|phew|"
    r"short pause|long pause|cough|throat-clearing|sneeze|yawn|sob|cry|whimper|groan|tsk|shout)>",
    re.IGNORECASE,
)

_write_lock = threading.Lock()


def emit(event, **fields):
    payload = {"event": event, **fields}
    line = json.dumps(payload, ensure_ascii=False)
    try:
        with _write_lock:
            sys.stdout.write(line + "\n")
            sys.stdout.flush()
    except BrokenPipeError:
        pass


def log(message):
    try:
        print(message, file=sys.stderr, flush=True)
    except Exception:
        pass


def debug_log(message):
    """Persistent barge-in diagnostics (stderr is only kept briefly by the
    host, so this file is where a failed interruption can be inspected)."""
    try:
        path = Path.home() / ".local/share/opencode/log/voice-barge.log"
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.write(f"{time.strftime('%H:%M:%S')} {message}\n")
    except Exception:
        pass


# Per-block tracing is opt-in: at ~31 blocks/s it would write kilobytes per
# second and bury the state changes that actually matter. State changes
# (ready, cut, echo mode) are always logged because they are rare and are
# exactly what a failed interruption needs to be explained by.
_PER_BLOCK_DEBUG = os.environ.get("VOICE_BARGE_DEBUG", "").strip().lower() not in ("", "0")

# Diagnóstico da captura STT (decodificador x microfone). Ativação entre
# conversas sem reiniciar o app, por arquivo-marcador ou variável de ambiente:
#   ~/.local/share/opencode/voice-stt-debug -> grava o PCM de cada turno com
#       marcações de início/fim/aborto;
#   ~/.local/share/opencode/voice-no-aec    -> não carrega a AEC (comparação).
_DEBUG_MARKERS = Path.home() / ".local/share/opencode"


def _debug_flag(env_name, file_name):
    value = os.environ.get(env_name, "").strip().lower()
    return value not in ("", "0", "false") or (_DEBUG_MARKERS / file_name).exists()


class SttCaptureDumper:
    """Grava o PCM que chega ao reconhecimento com marcações temporais.

    Separa as duas causas possíveis de transcrição ruim: áudio já degradado na
    captura (AEC, ganho, ruído) ou falha de estado no stream contínuo. Com os
    clipes dá para decodificar offline exatamente o que a conversa ouviu e
    comparar com o texto emitido; os eventos dizem quando cada fala começou,
    terminou ou foi abortada. Só grava com voice-stt-debug ativo.
    """

    LIMIT = 240 * 1024 * 1024  # teto do buffer da sessão em memória

    def __init__(self, rate):
        self.rate = int(rate)
        self.dir = None
        stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime())
        try:
            self.dir = _DEBUG_MARKERS / "log" / "stt-capture" / f"session-{stamp}"
            self.dir.mkdir(parents=True, exist_ok=True)
        except Exception as error:
            log(f"Captura STT indisponível ({error}); diagnóstico desativado.")
            return
        self.buffer = bytearray()
        self.events = []
        self.turn_start = None
        self.turn_seq = 0
        self.full = False
        self.started_at = time.time()

    def append(self, block):
        if self.dir is None:
            return
        if len(self.buffer) >= self.LIMIT:
            if not self.full:
                self.full = True
                self._event({"kind": "buffer-full"})
                log("Captura STT atingiu o limite de memória; gravação encerrada.")
            return
        self.buffer.extend(block)

    def _event(self, fields):
        event = {"t": round(time.time() - self.started_at, 3),
                 "wall": time.strftime("%H:%M:%S", time.localtime())}
        event.update(fields)
        self.events.append(event)

    def mark_onset(self, audio_clock, pre_roll_bytes):
        if self.dir is None:
            return
        start = max(0, len(self.buffer) - int(pre_roll_bytes))
        self.turn_start = start
        self._event({"kind": "onset", "byte": len(self.buffer),
                     "clip_from": start, "audio_clock": round(audio_clock, 3)})

    def mark_abort(self, reason):
        if self.dir is None:
            return
        self._event({"kind": "abort", "reason": reason, "byte": len(self.buffer)})
        self.turn_start = None

    def mark_commit(self):
        if self.dir is None or self.turn_start is None:
            return
        start, end = self.turn_start, len(self.buffer)
        clip = bytes(self.buffer[start:end])
        self.turn_seq += 1
        name = f"turn-{self.turn_seq:03d}-{time.strftime('%H%M%S', time.localtime())}.wav"
        stats = {}
        try:
            with wave.open(str(self.dir / name), "wb") as handle:
                handle.setnchannels(1)
                handle.setsampwidth(2)
                handle.setframerate(self.rate)
                handle.writeframes(clip)
            samples = np.frombuffer(clip, dtype="<i2").astype(np.float32) / 32768.0
            if len(samples):
                stats["rms_db"] = round(rms_db(clip), 1)
                stats["peak_db"] = round(float(20 * math.log10(max(float(np.abs(samples).max()), 1e-9))), 1)
            stats["seconds"] = round(len(samples) / self.rate, 2)
        except Exception as error:
            log(f"Captura STT não gravou {name} ({error}).")
            return
        self._event({"kind": "commit", "clip": name, **stats,
                     "byte_from": start, "byte_to": end})
        debug_log(f"[stt] turno {self.turn_seq:03d}: {stats.get('seconds', 0)}s "
                  f"rms={stats.get('rms_db')}dBFS pico={stats.get('peak_db')}dBFS -> {name}")
        self.turn_start = None

    def finish(self):
        if self.dir is None:
            return
        try:
            with wave.open(str(self.dir / "session.wav"), "wb") as handle:
                handle.setnchannels(1)
                handle.setsampwidth(2)
                handle.setframerate(self.rate)
                handle.writeframes(bytes(self.buffer))
            with (self.dir / "events.jsonl").open("w", encoding="utf-8") as handle:
                for event in self.events:
                    handle.write(json.dumps(event, ensure_ascii=False) + "\n")
        except Exception as error:
            log(f"Captura STT não fechou os arquivos ({error}).")
            return
        debug_log(f"[stt] captura encerrada: {len(self.events)} eventos e "
                  f"{self.turn_seq} clipes em {self.dir}")


class CapturedPreRoll:
    """Bound real PCM by audio duration, not callback count.

    Keep enough lead-in for soft syllables and delayed VAD confirmation.
    This does not lower the opening/interruption thresholds or pad the input.
    """

    def __init__(self, rate, seconds=1.5):
        self.limit = int(rate * seconds) * 2
        self.blocks = collections.deque()
        self.size = 0

    def append(self, block):
        self.blocks.append(block)
        self.size += len(block)
        excess = self.size - self.limit
        while excess > 0:
            first = self.blocks.popleft()
            removed = min(excess, len(first))
            if removed < len(first):
                self.blocks.appendleft(first[removed:])
            self.size -= removed
            excess -= removed

    def clear(self):
        self.blocks.clear()
        self.size = 0

    def __iter__(self):
        return iter(self.blocks)


def clean_for_speech(text, tag_limit=None):
    tags = []

    def protect_tag(match):
        if tag_limit is not None and len(tags) >= tag_limit:
            return " "
        tags.append(match.group(0).lower())
        return f"\ue000{len(tags) - 1}\ue001"

    text = _LIBRA_TAGS.sub(protect_tag, text)
    text = _LINK.sub(r"\1", text)
    text = re.sub(r"https?://\S+", "", text)
    text = _MARKDOWN.sub("", text)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\ue000(\d+)\ue001", lambda match: tags[int(match.group(1))], text)
    return text.strip()


def noise_threshold(dbs):
    if not dbs:
        return -60.0, -50.0
    quiet = float(np.percentile(dbs, 20))
    peak = float(np.percentile(dbs, 95))
    if peak - quiet > 15.0:
        threshold = quiet + 10.0
    else:
        threshold = max(quiet + 10.0, peak + 3.0)
    return quiet, min(max(threshold, -50.0), -10.0)


def barge_threshold(threshold, guard_db, play_levels, min_samples=8,
                    require_measurement=True):
    if guard_db <= 0:
        return threshold
    if len(play_levels) < min_samples:
        return math.inf if require_measurement else threshold
    echo_level = float(np.percentile(play_levels, 90))
    return max(threshold, echo_level + guard_db)


def classify_echo(play_levels, threshold, guard_db, min_samples=12, headroom_db=3.0):
    if len(play_levels) < min_samples:
        return None
    echo_level = float(np.percentile(play_levels, 90))
    # Only echo that alone crosses the speech threshold can trigger false
    # openings; background levels a few dB below it are normal. The old
    # guard/headroom fudge (echo > threshold - 3) classified ordinary
    # room noise as "high echo" and disabled barge-in.
    interferes = echo_level > threshold
    return "high" if interferes else "low"


class SentenceSplitter:
    def __init__(self, soft_limit=90, hard_limit=240):
        self.buffer = ""
        self.soft_limit = soft_limit
        self.hard_limit = hard_limit

    def feed(self, token):
        self.buffer += token
        pieces = []
        while True:
            cut = self._cut(self.buffer)
            if cut is None:
                break
            piece, rest = cut
            self.buffer = rest
            piece = piece.strip()
            if piece:
                pieces.append(piece)
        return pieces

    def flush(self):
        text = self.buffer.strip()
        self.buffer = ""
        return text

    def _cut(self, text):
        for match in re.finditer(r"[.!?…]+[\"')\]]*(?=\s|$)", text):
            end = match.end()
            return text[:end], text[end:].lstrip()
        newline = re.search(r"\n+", text)
        if newline:
            end = newline.start()
            return text[:end], text[newline.end():]
        if len(text) >= self.soft_limit:
            window = text[:self.hard_limit]
            for punct in (",", ";", ":", " — ", " - "):
                index = window.rfind(punct)
                if index >= self.soft_limit // 2:
                    end = index + len(punct)
                    return text[:end], text[end:].lstrip()
            index = window.rfind(" ")
            if index >= self.soft_limit // 2:
                return text[:index], text[index:].lstrip()
            return text[:self.hard_limit], text[self.hard_limit:].lstrip()
        return None


def rms_db(block):
    samples = np.frombuffer(block, dtype="<i2").astype(np.float32) / 32768.0
    if samples.size == 0:
        return -120.0
    rms = float(np.sqrt(np.mean(samples * samples)) + 1e-12)
    return 20.0 * math.log10(rms)


class SileroVoiceGate:
    """Detecção de voz (Silero VAD) usada apenas como portão de fala.

    O RMS sozinho abre a fala para qualquer som alto, como latidos. Este
    portão exige probabilidade de fala humana antes de abrir uma fala nova
    ou acumular tempo para interromper a resposta. O modo de conversa exige
    este VAD; --no-vad existe apenas para diagnóstico explícito.
    """

    def __init__(self, model, sample_rate=16000, threshold=0.5,
                 min_speech_duration=0.2, min_silence_duration=0.25,
                 window_size=512):
        import sherpa_onnx
        self._input_rate = int(sample_rate)
        self._resampler = None
        if self._input_rate != 16000:
            import soxr
            self._resampler = soxr.ResampleStream(
                self._input_rate, 16000, 1, dtype="float32", quality="HQ")
        config = sherpa_onnx.VadModelConfig()
        config.sample_rate = 16000
        config.debug = False
        config.silero_vad.model = model
        config.silero_vad.threshold = threshold
        config.silero_vad.min_speech_duration = min_speech_duration
        config.silero_vad.min_silence_duration = min_silence_duration
        config.silero_vad.window_size = window_size
        self._detector = sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=30)
        self._window = window_size

    @property
    def enabled(self):
        return self._detector is not None

    def feed(self, block):
        samples = np.frombuffer(block, dtype="<i2").astype(np.float32) / 32768.0
        if self._resampler is not None:
            samples = self._resampler.resample_chunk(samples)
        for start in range(0, len(samples), self._window):
            self._detector.accept_waveform(samples[start:start + self._window])
        speech = bool(self._detector.is_speech_detected())
        while not self._detector.empty():
            self._detector.pop()
        return speech

    def reset(self):
        self._detector.reset()


class ConversationWorker:
    def __init__(self, args):
        self.args = args
        self.want_barge_in = not args.no_barge_in
        self.force_barge_in = bool(args.barge_in)
        # Barge-in starts enabled whenever it was requested: waiting for AEC
        # or for a post-turn echo classification left it off for the whole
        # first turn (and forever when AEC failed), so every mic block was
        # discarded while the assistant was speaking. The echo-guarded
        # threshold protects against speaker echo; update_echo_mode may
        # still disable it after a turn if the echo is actually high.
        self.barge_in = self.want_barge_in
        self.echo_mode = ("forced" if self.force_barge_in
                          else ("off" if not self.want_barge_in else "unknown"))
        self.state_lock = threading.RLock()
        self.generation = 0
        self.cancel_event = None
        self.turn_thread = None
        self.segment_queue = None
        self.splitter = None
        self.tags_left = 1
        self.stream_open = False
        self.assistant_active = False
        self.assistant_ended_at = 0.0
        self.response_lang = self._default_lang()
        self.phase = "starting"
        self.stop_event = threading.Event()
        self.microphone_muted = threading.Event()
        self.microphone_generation = 0
        self.aec = None
        self.player = None
        self.mic = None
        self.voice_gate = None
        self.capture = None
        self.nemotron = None
        self.libra = ResidentTtsClient(
            base_url=os.environ.get("VOICE_TTS_URL"),
            token=os.environ.get("VOICE_CONVERSATION_TOKEN"),
            voice=args.voice, lang=args.lang, style=args.style, pace=args.pace,
            temperature=args.temperature, gap=args.gap,
        )

    def _default_lang(self):
        return (getattr(self.args, "lang", "") or "auto").strip()

    def _stt_lang(self):
        return getattr(self.args, "stt_lang", None) or getattr(self.args, "lang", "") or "auto"

    def emit_phase(self, phase):
        if phase == self.phase:
            return
        self.phase = phase
        emit("status", phase=phase)

    def calibrate(self):
        dbs = []
        deadline = time.monotonic() + 1.5
        while time.monotonic() < deadline and not self.stop_event.is_set():
            block = self.mic.read(0.05)
            if block:
                dbs.append(rms_db(block))
        quiet, threshold = noise_threshold(dbs)
        peak = float(np.percentile(dbs, 95)) if dbs else -120.0
        if self.args.threshold_db is not None:
            threshold = float(self.args.threshold_db)
        log(f"Calibração: ruído {quiet:.1f} dBFS, pico {peak:.1f} dBFS, limiar {threshold:.1f} dBFS")
        return threshold

    # --- fala do assistente vinda do plugin ------------------------------

    def begin_assistant_turn(self):
        with self.state_lock:
            if self.assistant_active:
                return
            self.generation += 1
            gen = self.generation
            cancel = threading.Event()
            self.cancel_event = cancel
            self.assistant_active = True
            self.stream_open = True
            self.splitter = SentenceSplitter()
            self.tags_left = 1
            self.segment_queue = queue.Queue()
            self.player.begin_generation(gen)
            self.turn_thread = threading.Thread(
                target=self._speak_loop, args=(gen, cancel, self.segment_queue, self.response_lang),
                daemon=True,
            )
            self.turn_thread.start()

    def _enqueue_pieces(self, pieces):
        if not pieces:
            return
        q = self.segment_queue
        if q is None:
            return
        for piece in pieces:
            q.put(piece)

    def feed_delta(self, delta):
        if not delta:
            return
        with self.state_lock:
            if not self.assistant_active:
                self.begin_assistant_turn()
            splitter = self.splitter
            pieces = splitter.feed(delta) if splitter is not None else []
            self._enqueue_pieces(pieces)

    def flush_assistant(self):
        with self.state_lock:
            if not self.assistant_active or self.splitter is None:
                return
            tail = self.splitter.flush()
            if tail:
                self._enqueue_pieces([tail])

    def end_assistant(self):
        with self.state_lock:
            if not self.assistant_active:
                self.emit_phase("listening")
                return
            if self.splitter is not None:
                tail = self.splitter.flush()
                if tail:
                    self._enqueue_pieces([tail])
            if self.segment_queue is not None:
                self.segment_queue.put(None)
            self.stream_open = False
            self.assistant_ended_at = time.monotonic()

    def cancel_assistant(self, announce=True, join=False):
        with self.state_lock:
            was_active = self.assistant_active
            if self.cancel_event is not None:
                self.cancel_event.set()
            self.generation += 1
            # Silence local playback before HTTP cleanup, which can block
            # while the synthesis thread is reading a response.
            if self.player is not None:
                self.player.stop()
            try:
                self.libra.cancel()
            except Exception:
                pass
            if self.segment_queue is not None:
                try:
                    self.segment_queue.put(None)
                except Exception:
                    pass
            self.assistant_active = False
            self.stream_open = False
            thread = self.turn_thread
            self.turn_thread = None
        if announce and was_active:
            emit("barge-in")
        if was_active or self.phase in ("thinking", "speaking"):
            self.emit_phase("listening")
        if join and thread is not None and thread.is_alive() and thread is not threading.current_thread():
            thread.join(timeout=1.0)

    def _speak_loop(self, gen, cancel, segments, lang):
        while not cancel.is_set() and gen == self.generation:
            try:
                segment = segments.get()
            except Exception:
                break
            if segment is None or cancel.is_set() or gen != self.generation:
                break
            self._speak(segment, gen, cancel, lang)

    def _speak(self, segment, gen, cancel, lang=None):
        if cancel.is_set() or gen != self.generation:
            return
        limit = getattr(self, "tags_left", 1)
        text = clean_for_speech(segment, tag_limit=limit)
        self.tags_left = max(0, limit - len(_LIBRA_TAGS.findall(text)))
        if not text or not any(ch.isalnum() for ch in text):
            return

        started = time.monotonic()
        first_audio = True

        def on_audio(pcm):
            nonlocal first_audio
            if cancel.is_set() or gen != self.generation:
                return
            if first_audio:
                first_audio = False
                emit("timing", stage="tts-first-audio", ms=(time.monotonic() - started) * 1000)
            self.emit_phase("speaking")
            self.player.enqueue(pcm, gen)

        try:
            self.libra.synthesize(text, on_audio, lang=lang)
        except Exception as error:
            if not cancel.is_set() and gen == self.generation:
                log(f"Erro de voz: {error}")

    def update_echo_mode(self, play_levels, threshold):
        if self.echo_mode in ("off", "forced"):
            return
        # With AEC the capture already has the speaker echo removed, so the
        # collected levels are just background noise; classifying them as
        # "high echo" disabled barge-in after the first turn and the AI
        # never stopped. Echo classification only makes sense on the raw mic.
        if self.aec is not None:
            debug_log(f"[barge] update_echo_mode skipped: AEC active, barge_in={self.barge_in}")
            return
        mode = classify_echo(play_levels, threshold, self.args.echo_guard_db)
        if mode is None:
            return
        if mode == "high":
            if self.echo_mode != "high":
                log("Eco alto detectado — interrupção por voz desligada automaticamente.")
            self.echo_mode = "high"
            self.barge_in = False
        else:
            if self.echo_mode == "high":
                log("Eco baixo — interrupção por voz ativada.")
            self.echo_mode = "low"
            self.barge_in = True
        debug_log(f"[barge] update_echo_mode -> {mode}: barge_in={self.barge_in} n={len(play_levels)}")

    # --- áudio ------------------------------------------------------------

    def start_audio(self):
        args = self.args
        aec_ok = False
        no_aec_file = (_DEBUG_MARKERS / "voice-no-aec").exists()
        if no_aec_file:
            debug_log("[stt] voice-no-aec presente: AEC desativada para comparação.")
        if not getattr(args, "no_aec", False) and not no_aec_file and args.mic_device is None:
            eco = EchoCanceller()
            try:
                eco.start()
                import sounddevice as sd
                sd._terminate()
                sd._initialize()
                self.aec = eco
                aec_ok = True
                log("Cancelamento de eco ativo (PipeWire/WebRTC).")
            except Exception as error:
                eco.close()
                self.aec = None
                log(f"Cancelamento de eco indisponível ({error}); usando o microfone direto.")
        if aec_ok:
            mic_device = self.aec.source_name
            output_device = self.aec.sink_name
            if self.want_barge_in:
                self.barge_in = True
        else:
            mic_device = args.mic_device
            output_device = None
        self.player = Player(device=output_device, volume=args.volume)
        self.mic = Microphone(gain=args.mic_gain, device=mic_device).start()
        self.voice_gate = self._load_voice_gate()
        self.capture = (SttCaptureDumper(self.mic.rate)
                        if _debug_flag("VOICE_STT_DEBUG", "voice-stt-debug") else None)

    def _load_voice_gate(self):
        if getattr(self.args, "no_vad", False):
            return None
        model = os.environ.get("VOICE_VAD_MODEL")
        if not model or not os.path.isfile(model):
            raise RuntimeError(
                "O VAD Silero da conversa por voz está ausente. "
                "Atualize o Nemotron pelo setup para usar o modo ao vivo.")
        try:
            gate = SileroVoiceGate(model, sample_rate=self.mic.rate)
            log("Detecção de voz ativa (Silero VAD).")
            return gate
        except Exception as error:
            raise RuntimeError(f"Não foi possível iniciar o VAD Silero: {error}") from error

    def _command_reader(self):
        try:
            for raw in sys.stdin:
                line = raw.strip()
                if not line:
                    continue
                try:
                    message = json.loads(line)
                except Exception:
                    continue
                cmd = message.get("cmd")
                if cmd == "assistant-delta":
                    self.feed_delta(str(message.get("delta") or ""))
                elif cmd == "assistant-flush":
                    self.flush_assistant()
                elif cmd == "assistant-end":
                    self.end_assistant()
                elif cmd == "assistant-cancel":
                    self.cancel_assistant(announce=False)
                elif cmd == "thinking":
                    self.emit_phase("thinking")
                elif cmd == "volume":
                    try:
                        volume = float(message.get("volume"))
                        if not 0.0 <= volume <= 1.0:
                            raise ValueError("Volume inválido.")
                        self.args.volume = volume
                        if self.player is not None:
                            self.player.set_volume(volume)
                    except (TypeError, ValueError):
                        emit("error", message="O volume precisa estar entre 0 e 1.", fatal=False)
                elif cmd == "microphone":
                    if message.get("muted"):
                        self.microphone_generation += 1
                        self.microphone_muted.set()
                    else:
                        self.microphone_muted.clear()
                elif cmd == "stop":
                    self.stop_event.set()
                    break
        except Exception as error:
            log(f"Erro lendo comandos do plugin: {error}")
        finally:
            self.stop_event.set()

    def run(self):
        emit("starting")
        threading.Thread(target=self._command_reader, daemon=True).start()
        endpoint = os.environ.get("VOICE_NEMOTRON_RPC")
        if not endpoint:
            raise RuntimeError("O Nemotron residente não está disponível para a conversa por voz.")
        self.nemotron = NemotronClient(endpoint)
        if self.stop_event.is_set():
            return
        if not self.libra.start(stop_event=self.stop_event):
            return
        if self.stop_event.is_set():
            return
        self.start_audio()
        if self.stop_event.is_set():
            return
        threshold = self.calibrate()
        if self.stop_event.is_set():
            return
        self.phase = "listening"
        self._loop(threshold)

    def _loop(self, threshold):
        def partial(text, generation):
            if (not self.microphone_muted.is_set()
                    and generation == self.microphone_generation
                    and not self.stop_event.is_set()):
                emit("partial", text=text)

        recognition = TurnRecognizer(
            self.nemotron, self.mic.rate, self._stt_lang(), self.stop_event,
            on_partial=partial)
        try:
            recognition.start()
            if self.stop_event.is_set():
                return
            debug_log(f"[barge] ready: aec={self.aec is not None} barge_in={self.barge_in} "
                      f"rate={self.mic.rate} gate={self.voice_gate is not None} threshold={threshold:.1f} "
                      f"stt=per-turn capture={getattr(self, 'capture', None) is not None}")
            emit("ready", rate=self.mic.rate, aec=self.aec is not None, barge_in=bool(self.barge_in))
            self._capture_loop(threshold, recognition)
        finally:
            recognition.close()

    def _capture_loop(self, threshold, recognition):
        args = self.args
        capture = getattr(self, "capture", None)
        silence_s = args.silence_ms / 1000.0
        barge_s = args.barge_in_ms / 1000.0
        rate = self.mic.rate
        pre_roll = CapturedPreRoll(rate)
        user_active = False
        user_confirmed = False
        loud_run = 0
        loud_run_time = 0.0
        voice_run = 0
        voice_seen = False
        barge_voice_confirmed = False
        loud_accum = 0.0
        last_voice = 0.0
        audio_clock = 0.0
        last_voice_audio = 0.0
        cooldown_until = 0.0
        play_levels = collections.deque(maxlen=50)
        last_play_time = -10.0
        initiative_s = max(float(args.initiative_ms), 0.0) / 1000.0
        initiative_max = max(int(args.initiative_max), 0)
        initiative_enabled = initiative_s > 0 and initiative_max > 0
        initiative_left = initiative_max if initiative_enabled else 0
        idle_since = time.monotonic() if initiative_enabled else None
        has_history = False
        utterance_generation = self.microphone_generation
        observed_microphone_generation = self.microphone_generation
        level_at = 0.0
        last_level = -1.0

        def discard_utterance(reason):
            nonlocal user_active, user_confirmed, loud_run, loud_run_time
            nonlocal voice_run, voice_seen, barge_voice_confirmed, loud_accum
            debug_log(f"[barge] abort {reason}")
            recognition.discard()
            if capture is not None:
                capture.mark_abort(reason)
            if self.voice_gate is not None:
                self.voice_gate.reset()
            user_active = False
            user_confirmed = False
            loud_run = 0
            loud_run_time = 0.0
            voice_run = 0
            voice_seen = False
            barge_voice_confirmed = False
            loud_accum = 0.0
            pre_roll.clear()
            emit("partial", text="")

        while not self.stop_event.is_set():
            completed = recognition.completed()
            if completed is not None:
                final_text, generation, last_voice_at = completed
                debug_log(f"[transcript] continuous-turn chars={len(final_text)}")
                if (final_text and not self.microphone_muted.is_set()
                        and generation == self.microphone_generation):
                    stt_ms = (time.monotonic() - last_voice_at) * 1000
                    debug_log(f"[timing] speech-to-transcript ms={stt_ms:.0f}")
                    emit("timing", stage="speech-to-transcript", ms=stt_ms)
                    has_history = True
                    if initiative_enabled:
                        initiative_left = initiative_max
                        idle_since = None
                    self.response_lang = self.response_lang or self._default_lang()
                    emit("user", text=final_text, lang=self.response_lang)
                    debug_log(f"[transcript] emitted-user chars={len(final_text)}")
                else:
                    emit("partial", text="")
            level_now = time.monotonic()
            if level_now - level_at >= 0.08:
                level_at = level_now
                level = round(self.player.output_level(), 2)
                if level != last_level:
                    emit("playback-level", level=level)
                    last_level = level
            if observed_microphone_generation != self.microphone_generation:
                recognition.discard()
                if capture is not None:
                    capture.mark_abort("microfone-recriado")
                observed_microphone_generation = self.microphone_generation
                user_active = False
                user_confirmed = False
                pre_roll.clear()
                loud_run = 0
                loud_run_time = 0.0
                voice_run = 0
                voice_seen = False
                barge_voice_confirmed = False
                loud_accum = 0.0
                if self.voice_gate is not None:
                    self.voice_gate.reset()
                emit("partial", text="")
            if self.microphone_muted.is_set():
                # Drain capture without recognizing, retaining or sending it.
                # Only this loop owns recognition; the command reader never
                # races the resident recognizer.
                if self.voice_gate is not None:
                    self.voice_gate.reset()
                user_active = False
                user_confirmed = False
                pre_roll.clear()
                loud_run = 0
                loud_run_time = 0.0
                voice_run = 0
                voice_seen = False
                barge_voice_confirmed = False
                loud_accum = 0.0
                emit("partial", text="")
                if initiative_enabled:
                    idle_since = time.monotonic()
                self.mic.read(0.05)
                continue
            # assistant-end means all text arrived, not that playback ended.
            # Keep the turn interruptible until queued audio has finished.
            # A stalled synthesis thread may be released only once playback
            # is idle; a timeout must never hide audio still being played.
            if (self.assistant_active and self.player.is_idle()
                    and ((self.turn_thread is not None and not self.turn_thread.is_alive())
                         or (not self.stream_open
                             and time.monotonic() - self.assistant_ended_at > 1.5))):
                with self.state_lock:
                    self.assistant_active = False
                    self.stream_open = False
                self.update_echo_mode(play_levels, threshold)
                play_levels.clear()
                now_done = time.monotonic()
                if user_active and not user_confirmed:
                    # POC behaviour: an utterance that started while the
                    # assistant was speaking but never confirmed a real
                    # interruption is residual echo, never a user turn.
                    discard_utterance("fim-da-reproducao-nao-confirmada")
                cooldown_until = now_done + (0.2 if self.barge_in else 0.5)
                if initiative_enabled:
                    idle_since = now_done
                self.emit_phase("listening")

            if (initiative_enabled and idle_since is not None
                    and initiative_left > 0 and not self.assistant_active
                    and not user_active and self.player.is_idle()
                    and (self.turn_thread is None or not self.turn_thread.is_alive())):
                if time.monotonic() - idle_since >= initiative_s:
                    initiative_left -= 1
                    idle_since = None
                    self.emit_phase("thinking")
                    emit("idle", first=not has_history)
                    has_history = True
                    continue

            capture_generation = self.microphone_generation
            block = self.mic.read(0.05)
            if block is None:
                continue
            if (self.microphone_muted.is_set()
                    or capture_generation != self.microphone_generation):
                continue
            if len(block) % 2:
                continue
            if capture is not None:
                capture.append(block)
            now = time.monotonic()
            duration = (len(block) / 2) / rate
            # Silêncio é medido em tempo de áudio, não de parede: se o
            # processamento atrasar, o relógio de parede finalizava a fala
            # enquanto blocos de voz ainda estavam na fila.
            audio_clock += duration
            # Voice detection gates opening/interruption; RMS still decides
            # energy.
            level = rms_db(block)
            effective_threshold = threshold
            if self.assistant_active:
                playing = self.player.is_busy()
                echo_cancelled = self.aec is not None
                if playing:
                    last_play_time = now
                    if not echo_cancelled or level < threshold:
                        play_levels.append(level)
                # Keep the residual-echo guard even with AEC, like the POC:
                # before enough samples exist use the base threshold, then
                # raise it above the measured residual echo.
                if args.echo_guard_db > 0 and (playing or now - last_play_time <= 0.25):
                    effective_threshold = barge_threshold(
                        threshold, args.echo_guard_db, play_levels,
                        require_measurement=not echo_cancelled)
            else:
                play_levels.clear()
            loud = level >= effective_threshold
            # Without a VAD model, RMS loudness is the only available speech
            # evidence; quiet blocks must still expire the end-of-turn timer.
            voice_now = self.voice_gate.feed(block) if self.voice_gate is not None else loud

            if initiative_enabled and not self.assistant_active and (user_active or loud):
                idle_since = now

            # Sem interrupção por voz, descartar apenas enquanto o áudio do
            # assistente toca de fato; depois disso o microfone volta a
            # acumular pré-buffer e pode abrir uma fala nova.
            if self.assistant_active and not self.barge_in and self.player.is_busy():
                # Never feed assistant playback to the recognizer.
                pre_roll.clear()
                continue

            if now < cooldown_until and self.aec is None:
                pre_roll.append(block)
                loud_run = 0
                loud_run_time = 0.0
                voice_run = 0
                voice_seen = False
                continue

            if not user_active:
                pre_roll.append(block)
                if loud:
                    loud_run += 1
                    loud_run_time += duration
                    voice_run = voice_run + 1 if voice_now else 0
                    voice_seen = voice_seen or voice_now
                else:
                    loud_run = 0
                    loud_run_time = 0.0
                    voice_run = 0
                    voice_seen = False
                # Opening during playback must not depend on the VAD
                # confirming every block (one negative block reset the run),
                # but sustained loud audio alone must never open: speaker
                # echo at -10 dBFS did exactly that and cut the AI with
                # garbage transcription. Require at least one VAD confirmation
                # during the run; idle opening still requires VAD.
                if self.assistant_active and self.barge_in:
                    # Confirm the interruption locally before any synchronous
                    # recognizer RPC. Starting/feeding STT first can leave the
                    # player talking while recognition catches up.
                    opened = voice_seen and loud_run_time >= barge_s and loud_run >= 2
                else:
                    opened = voice_run >= 2
                if self.assistant_active and _PER_BLOCK_DEBUG:
                    debug_log(f"[barge] level={level:.1f} thr={effective_threshold:.1f} "
                              f"loud={loud} voice={voice_now} loud_run={loud_run} "
                              f"voice_run={voice_run} barge_in={self.barge_in} "
                              f"aec={self.aec is not None} opened={opened}")
                if not opened:
                    # Buffered locally only; nothing reaches STT until the
                    # turn is confirmed.
                    continue
                user_active = True
                utterance_generation = self.microphone_generation
                user_confirmed = not self.assistant_active
                if self.assistant_active and self.barge_in:
                    debug_log(f"[barge] CUT before STT loud_run_time={loud_run_time:.3f}")
                    self.cancel_assistant(announce=True)
                    user_confirmed = True
                barge_voice_confirmed = voice_seen or voice_run >= 2
                loud_accum = loud_run_time
                last_voice = now
                last_voice_audio = audio_clock
                debug_log(f"[transcript] onset buffered-ms={pre_roll.size * 500 / rate:.0f} "
                          f"confirmed-ms={loud_run_time * 1000:.0f}")
                if capture is not None:
                    capture.mark_onset(audio_clock, pre_roll.size)
                # POC behaviour: a fresh stream per utterance starts with the
                # pre-roll (which already includes this block). No PCM before
                # local confirmation has ever reached the recognizer.
                recognition.open_turn(list(pre_roll), utterance_generation)
                pre_roll.clear()
                continue

            recognition.feed(block)
            # A fala já abriu: qualquer sinal de atividade renova o relógio de
            # silêncio. Exigir alto E VAD no mesmo bloco finalizava a fala no
            # meio da frase quando o VAD piscava ou a sílaba era suave.
            if loud or voice_now:
                last_voice = now
                last_voice_audio = audio_clock
            # Barge-in accumulates on loud audio once the VAD has confirmed
            # voice at least once in this utterance; echo alone (voice never
            # confirmed) must not cut the assistant.
            if loud and (voice_now or barge_voice_confirmed):
                loud_accum += duration
            if not user_confirmed:
                if self.assistant_active:
                    if self.barge_in and loud_accum >= barge_s:
                        debug_log(f"[barge] CUT loud_accum={loud_accum:.3f} >= {barge_s:.3f}")
                        user_confirmed = True
                        self.cancel_assistant(announce=True)
                    elif (not loud and not voice_now) and (audio_clock - last_voice_audio >= (silence_s if not self.barge_in else 0.35)):
                        debug_log(f"[barge] abort unconfirmed utterance loud_accum={loud_accum:.3f}")
                        discard_utterance("interrupcao-nao-confirmada")
                        continue
                else:
                    user_confirmed = True

            if user_confirmed and audio_clock - last_voice_audio >= silence_s:
                if self.voice_gate is not None:
                    self.voice_gate.reset()
                # Finalize this utterance's own recognition stream. The next
                # turn will open a fresh stream instead of reusing this one.
                recognition.commit_turn(last_voice)
                if capture is not None:
                    capture.mark_commit()
                user_active = False
                user_confirmed = False
                loud_run = 0
                loud_run_time = 0.0
                voice_run = 0
                voice_seen = False
                barge_voice_confirmed = False
                loud_accum = 0.0
                pre_roll.clear()
                continue

    def shutdown(self):
        self.stop_event.set()
        capture = getattr(self, "capture", None)
        if capture is not None:
            try:
                capture.finish()
            except Exception:
                pass
        try:
            self.cancel_assistant(announce=False, join=True)
        except Exception:
            pass
        if self.mic is not None:
            try:
                self.mic.close()
            except Exception:
                pass
        if self.player is not None:
            try:
                self.player.close()
            except Exception:
                pass
        try:
            self.libra.close()
        except Exception:
            pass
        if self.nemotron is not None:
            try:
                self.nemotron.close()
            except Exception:
                pass
            self.nemotron = None
        if self.aec is not None:
            try:
                self.aec.close()
            except Exception:
                pass
            self.aec = None


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Worker de conversa por voz do opencode-to-speech.")
    parser.add_argument("--voice", default=os.environ.get("LIBRA_VOICE", "aliya"))
    parser.add_argument("--style", default=os.environ.get("LIBRA_STYLE", "light and cheerful"))
    parser.add_argument("--pace", default=None, choices=["slow", "fast"])
    parser.add_argument("--lang", default=os.environ.get("LIBRA_LANG", "pt"))
    parser.add_argument("--stt-lang", default=None)
    parser.add_argument("--temperature", type=float, default=0.5)
    parser.add_argument("--gap", type=float, default=0.3)
    parser.add_argument("--volume", type=float, default=1.0)
    parser.add_argument("--threshold-db", type=float, default=None)
    parser.add_argument("--silence-ms", type=int, default=800)
    parser.add_argument("--barge-in-ms", type=int, default=180)
    parser.add_argument("--initiative-ms", type=int, default=8000)
    parser.add_argument("--initiative-max", type=int, default=2)
    parser.add_argument("--echo-guard-db", type=float, default=6.0)
    barge = parser.add_mutually_exclusive_group()
    barge.add_argument("--no-barge-in", action="store_true")
    barge.add_argument("--barge-in", action="store_true")
    parser.add_argument("--no-aec", action="store_true")
    parser.add_argument("--no-vad", action="store_true")
    parser.add_argument("--mic-gain", type=float, default=1.0)
    parser.add_argument("--mic-device", default=None)
    parser.add_argument("--debug-stt", action="store_true")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if not 0.0 <= args.volume <= 1.0:
        log("--volume precisa estar entre 0 e 1.")
        return 2
    if args.mic_gain <= 0:
        log("--mic-gain precisa ser maior que zero.")
        return 2
    if args.style:
        styles, paces = libra_style_info()
        if styles:
            s = args.style.strip().lower()
            phrases = [ph.lower() for group in styles.values() for ph in group]
            if s not in styles and s not in phrases:
                emit("error", message=f"Estilo de voz desconhecido: {args.style!r}", fatal=True)
                return 2
        if args.pace and paces and args.pace not in paces:
            emit("error", message=f"Ritmo de voz desconhecido: {args.pace}", fatal=True)
            return 2
    elif args.pace:
        emit("error", message="O ritmo de voz precisa de um estilo.", fatal=True)
        return 2
    worker = ConversationWorker(args)
    try:
        worker.run()
    except Exception as error:
        log(f"Erro fatal: {error}")
        emit("error", message=str(error), fatal=True)
        return 1
    finally:
        worker.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
