"""Native-host supervised, local streaming dictation with automatic language."""
import json
import re
import secrets
import socketserver
import sys
import threading
from pathlib import Path

_LOCAL_MODULES = str(Path(__file__).resolve().parent)
if _LOCAL_MODULES not in sys.path:
    sys.path.insert(0, _LOCAL_MODULES)

LANGUAGE_TAG = re.compile(r"<[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,4})?>")


def clean_transcript(text):
    """Remove language tags and normalize whitespace in model output."""
    cleaned = LANGUAGE_TAG.sub("", str(text or ""))
    return re.sub(r"\s+", " ", cleaned).strip()

_output_lock = threading.Lock()
decode_lock = threading.Lock()


# NVIDIA cuDNN's libraries depend on each other; load dependencies first so
# PyTorch can resolve them without relying on the host LD_LIBRARY_PATH.
NVIDIA_LIBRARY_PATTERNS = (
    "cuda_nvrtc/lib/libnvrtc-builtins.so*",
    "cuda_nvrtc/lib/libnvrtc.so*",
    "nvjitlink/lib/libnvJitLink.so*",
    "cuda_runtime/lib/libcudart.so*",
    "cublas/lib/libcublasLt.so*",
    "cublas/lib/libcublas.so*",
    "curand/lib/libcurand.so*",
    "cufft/lib/libcufft.so*",
    "cudnn/lib/libcudnn*.so*",
)
CUDA_LIBRARY_MARKERS = (
    "libcudart.so", "libcublas.so", "libcublasLt.so", "libc10_cuda.so",
)


def emit(event):
    with _output_lock:
        print(json.dumps(event, ensure_ascii=False), flush=True)


def configure_cuda_libraries():
    if not sys.platform.startswith("linux"):
        return
    import ctypes
    from pathlib import Path
    site = Path(sys.prefix) / "lib" / f"python{sys.version_info.major}.{sys.version_info.minor}" / "site-packages"
    root = site / "nvidia"
    loaded = set()
    for pattern in NVIDIA_LIBRARY_PATTERNS:
        for library in sorted(path for path in root.glob(pattern) if path.is_file()):
            target = library.resolve()
            if target in loaded:
                continue
            loaded.add(target)
            try:
                ctypes.CDLL(str(target), mode=ctypes.RTLD_GLOBAL)
            except OSError as error:
                raise RuntimeError(
                    f"Não foi possível carregar a biblioteca CUDA do Nemotron ({library.name}): {error}") from error
    for required in ("cuda_runtime/lib/libcudart.so*", "cublas/lib/libcublas.so*", "cublas/lib/libcublasLt.so*"):
        if not any(path.is_file() for path in root.glob(required)):
            raise RuntimeError(
                "Bibliotecas CUDA do Nemotron ausentes no ambiente isolado. "
                "Reinstale o Nemotron pelo setup; fallback para CPU não será aceito.")


def require_cuda():
    import ctypes
    from pathlib import Path
    try:
        maps = Path("/proc/self/maps").read_text()
    except OSError as error:
        raise RuntimeError("Não foi possível confirmar o uso de CUDA pelo Nemotron.") from error
    missing = [marker for marker in CUDA_LIBRARY_MARKERS if marker not in maps]
    if missing:
        raise RuntimeError(
            "O Nemotron não carregou o provedor CUDA (faltam: " + ", ".join(missing) + "). "
            "Fallback para CPU não será aceito; reinstale com CUDA e confira o driver NVIDIA.")
    try:
        cuda = ctypes.CDLL("libcuda.so.1")
    except OSError as error:
        raise RuntimeError("Driver CUDA indisponível para validar o contexto do Nemotron.") from error
    context = ctypes.c_void_p()
    context_rc = cuda.cuCtxGetCurrent(ctypes.byref(context))
    flags = ctypes.c_uint()
    active = ctypes.c_int()
    primary_rc = cuda.cuDevicePrimaryCtxGetState(ctypes.c_int(0), ctypes.byref(flags), ctypes.byref(active))
    if context_rc != 0 or not context.value or primary_rc != 0 or not active.value:
        raise RuntimeError(
            "O Nemotron não inicializou um contexto CUDA ativo; fallback para CPU não será aceito. "
            "Confira o driver e o dispositivo NVIDIA selecionado.")


def load(model):
    emit({"event": "loading"})
    if sys.platform.startswith("linux"):
        configure_cuda_libraries()
    from official_streaming import load as load_official
    recognizer = load_official(model)
    if sys.platform.startswith("linux"):
        require_cuda()
    return recognizer


def configure_stream(stream, language="auto"):
    stream.set_option("language", language)
    # Kept for protocol compatibility; language tags are stripped by
    # clean_transcript because they are metadata, never dictated text.
    stream.set_option("keep_leading_punct", "1")


def open_stream(recognizer):
    return recognizer.create_stream()


class RecognizerRpcHandler(socketserver.StreamRequestHandler):
    """External streaming recognition for conversation mode on the resident model."""

    def _send(self, payload):
        self.wfile.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        self.wfile.flush()

    def handle(self):
        stream = None
        language = "auto"
        rate = 16000
        active = False
        captured = bytearray()
        recognizer = self.server.recognizer
        try:
            line = self.rfile.readline(4096)
            if not line:
                return
            auth = json.loads(line.decode("utf-8"))
            if auth.get("token") != self.server.token:
                self._send({"event": "error", "message": "token inválido"})
                return
            self._send({"event": "ready"})
            import numpy as np
            for raw in self.rfile:
                try:
                    message = json.loads(raw.decode("utf-8"))
                except Exception:
                    self._send({"event": "error", "message": "comando inválido"})
                    continue
                command = message.get("cmd")
                if command == "start":
                    control = self.server.control
                    if control is not None:
                        with control["lock"]:
                            if control["busy"]:
                                self._send({"event": "error", "message": "captura normal ocupada"})
                                continue
                    language = str(message.get("language") or "auto")
                    rate = int(message.get("rate") or 16000)
                    with decode_lock:
                        stream = open_stream(recognizer)
                        configure_stream(stream, language)
                    captured = bytearray()
                    active = True
                    self._send({"event": "ready"})
                elif command == "audio":
                    if not active or stream is None:
                        self._send({"event": "error", "message": "stream não iniciado"})
                        continue
                    pcm = bytes.fromhex(str(message.get("pcm") or ""))
                    with decode_lock:
                        samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
                        stream.accept_waveform(rate, samples)
                        while recognizer.is_ready(stream):
                            recognizer.decode_stream(stream)
                        text = clean_transcript(recognizer.get_result_all(stream).text)
                    captured.extend(pcm)
                    self._send({"event": "partial", "text": text})
                elif command == "finalize":
                    if not active or stream is None:
                        self._send({"event": "error", "message": "stream não iniciado"})
                        continue
                    with decode_lock:
                        stream.input_finished()
                        while recognizer.is_ready(stream):
                            recognizer.decode_stream(stream)
                        text = clean_transcript(recognizer.get_result_all(stream).text)
                        try:
                            offline = clean_transcript(recognizer.transcribe_offline(
                                bytes(captured), rate, language))
                            if offline:
                                text = offline
                        except Exception:
                            pass
                    active = False
                    stream = None
                    captured = bytearray()
                    self._send({"event": "final", "text": text})
                elif command == "cancel":
                    active = False
                    stream = None
                    captured = bytearray()
                    self._send({"event": "cancelled"})
                elif command == "close":
                    self._send({"event": "closed"})
                    return
                else:
                    self._send({"event": "error", "message": "comando desconhecido"})
        except (BrokenPipeError, ConnectionResetError, OSError):
            return
        except Exception as error:
            try:
                self._send({"event": "error", "message": str(error)})
            except Exception:
                pass


def start_rpc_server(recognizer, control=None):
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), RecognizerRpcHandler)
    server.daemon_threads = True
    server.allow_reuse_address = True
    server.recognizer = recognizer
    server.control = control
    server.token = secrets.token_hex(16)
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.2}, daemon=True).start()
    return {"host": "127.0.0.1", "port": int(server.server_address[1]), "token": server.token}, server


def recognize(recognizer, control=None, language="auto"):
    import numpy as np
    from microphone import Microphone
    stream = open_stream(recognizer)
    configure_stream(stream, language)
    last_text = ""
    captured_audio = bytearray()
    stopped = threading.Event()
    command_thread = None
    def stop_capture():
        if not stopped.is_set():
            stopped.set()
            emit({"event": "stop-forwarded"})
    if control is not None:
        with control["lock"]:
            control["stop"] = stop_capture
    try:
        def commands():
            for line in sys.stdin:
                if line.strip() == "stop":
                    break
            stop_capture()

        if control is None:
            command_thread = threading.Thread(target=commands, daemon=True)
            command_thread.start()
        def publish(final=False, final_text=None):
            nonlocal last_text
            with decode_lock:
                raw = recognizer.get_result_all(stream)
            partial = clean_transcript(raw.text if final_text is None else final_text)
            if not final and partial == last_text:
                return
            last_text = partial
            emit({"event": "transcript", "confirmed": partial if final else "",
                  "partial": "" if final else partial, "final": final})

        # One microphone and one recognition stream for the entire dictation.
        # Native audio callbacks feed this same stream directly; there are no
        # WAV snapshots, audio subprocesses, utterance cuts or repeated samples.
        with Microphone(stopped) as microphone:
            if stopped.is_set():
                return
            emit({"event": "started"})
            for pcm in microphone:
                if stopped.is_set():
                    break
                samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
                captured_audio.extend(pcm)
                with decode_lock:
                    stream.accept_waveform(microphone.rate, samples)
                    while recognizer.is_ready(stream) and not stopped.is_set():
                        recognizer.decode_stream(stream)
                if stopped.is_set():
                    break
                publish()
            # First drain the live stream, then run the official checkpoint on
            # the complete in-memory utterance. Its offline decoder restores
            # native punctuation and capitalization without another model.
            with decode_lock:
                stream.input_finished()
                while recognizer.is_ready(stream):
                    recognizer.decode_stream(stream)
            final_text = None
            try:
                with decode_lock:
                    offline_text = recognizer.transcribe_offline(
                        bytes(captured_audio), microphone.rate, stream.get_option("language"))
                if clean_transcript(offline_text):
                    final_text = offline_text
            except Exception:
                pass
            publish(final=True, final_text=final_text)
    finally:
        if control is not None:
            with control["lock"]:
                control["stop"] = None
        stopped.set()
        if command_thread is not None:
            command_thread.join(timeout=1)


if __name__ == "__main__":
    try:
        model = sys.argv[1]
        language = sys.argv[2] if len(sys.argv) > 2 else "auto"
        command = sys.stdin.readline().strip()
        if command == "warm":
            import queue
            commands_queue = queue.Queue()
            control = {"lock": threading.Lock(), "stop": None, "busy": True}
            def read_commands():
                for line in sys.stdin:
                    command = line.strip()
                    if command == "status":
                        with control["lock"]:
                            idle = not control["busy"]
                        if idle:
                            emit({"event": "ready"})
                        continue
                    if command == "start":
                        with control["lock"]:
                            control["busy"] = True
                    if command in ("stop", "shutdown"):
                        with control["lock"]:
                            stop = control["stop"]
                        if stop is not None:
                            stop()
                        if command == "stop":
                            continue
                    commands_queue.put(command)
                with control["lock"]:
                    stop = control["stop"]
                if stop is not None:
                    stop()
                commands_queue.put("shutdown")
            threading.Thread(target=read_commands, daemon=True).start()
            recognizer = load(model)
            with control["lock"]:
                control["busy"] = False
            rpc_info, rpc_server = start_rpc_server(recognizer, control)
            emit({"event": "ready", "rpc": rpc_info})
            while True:
                command = commands_queue.get()
                if command == "shutdown":
                    break
                if command == "start":
                    with control["lock"]:
                        control["busy"] = True
                    try:
                        recognize(recognizer, control, language)
                    finally:
                        with control["lock"]:
                            control["busy"] = False
                    emit({"event": "ready", "rpc": rpc_info})
        elif command == "start":
            recognize(load(model), language=language)
    except Exception as error:
        emit({"event": "error", "message": str(error)})
        sys.exit(1)
