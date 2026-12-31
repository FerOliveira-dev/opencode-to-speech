"""One continuous microphone stream, shared by macOS and Linux."""
import queue
import threading


class Microphone:
    def __init__(self, stopped, backend=None, max_seconds=600):
        self.stopped = stopped
        self.backend = backend
        self.max_seconds = max_seconds
        self.audio = queue.Queue(maxsize=64)
        self.finished = threading.Event()
        self.failure = None
        self.stream = None
        self.rate = 0

    def callback(self, data, frames, _time, status):
        # Never run recognition, encode audio or write files on the audio thread.
        if self.stopped.is_set():
            return
        if status:
            self.failure = RuntimeError("A captura perdeu amostras de áudio. Verifique o microfone e tente novamente.")
            raise self.backend.CallbackAbort
        try:
            self.audio.put_nowait(bytes(data))
        except queue.Full:
            self.failure = RuntimeError("O reconhecimento não acompanhou o microfone. A captura foi interrompida sem descartar áudio silenciosamente.")
            raise self.backend.CallbackAbort

    def __enter__(self):
        if self.stopped.is_set():
            return self
        if self.backend is None:
            try:
                import sounddevice
                self.backend = sounddevice
            except (ImportError, OSError) as error:
                raise RuntimeError("Captura de áudio indisponível. Reinstale o runtime Nemotron e confira o PortAudio no Linux.") from error
        try:
            device = self.backend.query_devices(kind="input")
        except Exception as error:
            raise RuntimeError("Microfone padrão indisponível. Confira o dispositivo de entrada e o serviço de áudio do sistema.") from error
        self.rate = int(device["default_samplerate"])
        if device["max_input_channels"] < 1 or not 8000 <= self.rate <= 192000:
            raise RuntimeError("O dispositivo padrão não possui uma entrada de microfone válida.")
        try:
            self.stream = self.backend.RawInputStream(
                samplerate=self.rate, channels=1, dtype="int16", blocksize=0,
                callback=self.callback, finished_callback=self.finished.set,
            )
            self.stream.start()
        except Exception as error:
            if self.stream is not None:
                self.stream.close()
            raise RuntimeError("Não foi possível abrir o microfone. Confira o dispositivo padrão e a permissão de áudio do aplicativo.") from error
        return self

    def __iter__(self):
        received = 0
        limit = self.rate * self.max_seconds
        while not self.stopped.is_set() and received < limit:
            if self.failure is not None:
                raise self.failure
            try:
                data = self.audio.get(timeout=0.1)
            except queue.Empty:
                if self.finished.is_set() or not self.stream.active:
                    raise RuntimeError("O microfone encerrou a captura inesperadamente.")
                continue
            if self.stopped.is_set():
                return
            if not data or len(data) % 2:
                raise RuntimeError("A captura enviou amostras PCM16 inválidas.")
            # A duration limit ends the recording, never splits recognition into utterances.
            data = data[:max(0, limit - received) * 2]
            received += len(data) // 2
            yield data

    def __exit__(self, *_error):
        self.stopped.set()
        if self.stream is None:
            return
        try:
            self.stream.stop()
        finally:
            self.stream.close()
