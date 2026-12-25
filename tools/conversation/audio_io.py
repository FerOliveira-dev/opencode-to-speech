"""Microfone contínuo e saída de áudio PCM para a prova de conceito."""
import collections
import queue
import threading
import time


def list_input_devices():
    """Nomes e índices dos dispositivos de entrada disponíveis no sistema."""
    import sounddevice as sd
    result = []
    for index, device in enumerate(sd.query_devices()):
        if device["max_input_channels"] > 0:
            result.append((index, device["name"]))
    return result


class Microphone:
    """Captura contínua em blocos PCM16 mono pelo dispositivo padrão (ou um escolhido)."""

    def __init__(self, blocksize=512, gain=1.0, device=None):
        self.blocksize = blocksize
        self.gain = float(gain)
        self.device = device  # None: dispositivo padrão; texto: busca por trecho do nome
        self.queue = queue.Queue(maxsize=256)
        self.failure = None
        self.stream = None
        self.rate = 0

    def _resolve_device(self, sd):
        if self.device is None:
            return None
        all_matches = [(index, name) for index, name in list_input_devices()
                       if self.device.lower() in name.lower()]
        if not all_matches:
            available = ", ".join(name for _, name in list_input_devices())
            raise RuntimeError(
                f"Microfone não encontrado: {self.device!r}. Dispositivos disponíveis: {available}")
        # Nome exato (ex.: microfone virtual do cancelamento de eco) tem prioridade.
        exact = [(index, name) for index, name in all_matches if name == self.device]
        if len(exact) == 1:
            return exact[0][0]
        # Prefere dispositivos diretos (hwapi/ALSA) em vez de nós do PipeWire/Pulse.
        raw = [(index, name) for index, name in all_matches
               if not name.lower().startswith(("alsa_", "pulse", "pipewire"))]
        matches = raw or all_matches
        if len(matches) > 1:
            names = ", ".join(f"[{index}] {name}" for index, name in matches)
            raise RuntimeError(f"--mic-device corresponde a mais de um dispositivo: {names}.")
        return matches[0][0]

    def _callback(self, data, _frames, _time, status):
        if status:
            self.failure = RuntimeError(f"Falha na captura de áudio: {status}")
        samples = bytes(data)
        if self.gain != 1.0:
            import numpy as np
            amplified = np.frombuffer(samples, dtype="<i2").astype(np.float32) * self.gain
            samples = np.clip(amplified, -32768.0, 32767.0).astype("<i2", copy=False).tobytes()
        try:
            self.queue.put_nowait(samples)
        except queue.Full:
            self.failure = self.failure or RuntimeError("A captura atrasou e perdeu áudio.")

    def start(self, preferred_rate=16000):
        """Abre o microfone; tenta a taxa preferida (padrão do modelo) e recorre à taxa do dispositivo."""
        import sounddevice as sd
        device_index = self._resolve_device(sd)  # erros de seleção passam sem máscara
        if device_index is None:
            try:
                device = sd.query_devices(kind="input")
            except Exception as error:
                raise RuntimeError("Microfone padrão indisponível. Confira o dispositivo de entrada.") from error
        else:
            device = sd.query_devices(device=device_index)
        if device["max_input_channels"] < 1:
            raise RuntimeError(f"O dispositivo {device['name']!r} não possui entrada de microfone válida.")
        candidates = []
        for rate in (preferred_rate, int(device["default_samplerate"])):
            if 8000 <= rate <= 192000 and rate not in candidates:
                candidates.append(rate)
        if not candidates:
            raise RuntimeError("O dispositivo padrão não possui uma taxa de amostragem válida.")
        last_error = None
        for rate in candidates:
            try:
                self.stream = sd.RawInputStream(
                    samplerate=rate, channels=1, dtype="int16", blocksize=self.blocksize,
                    latency="low", callback=self._callback, device=device_index,
                )
                self.stream.start()
                self.rate = rate
                return self
            except Exception as error:
                last_error = error
                if self.stream is not None:
                    try:
                        self.stream.close()
                    finally:
                        self.stream = None
        raise RuntimeError(f"Não foi possível abrir o microfone: {last_error}") from last_error

    def read(self, timeout=0.05):
        if self.failure is not None:
            raise self.failure
        try:
            return self.queue.get(timeout=timeout)
        except queue.Empty:
            return None

    def close(self):
        if self.stream is None:
            return
        try:
            self.stream.stop()
        finally:
            self.stream.close()
            self.stream = None


def resolve_output_device(sd, wanted):
    """Índice de um dispositivo de saída por nome exato ou trecho do nome."""
    matches = [(index, device["name"]) for index, device in enumerate(sd.query_devices())
               if device["max_output_channels"] > 0]
    exact = [(index, name) for index, name in matches if name == wanted]
    if len(exact) == 1:
        return exact[0][0]
    partial = [(index, name) for index, name in matches
               if wanted.lower() in name.lower()]
    if len(partial) == 1:
        return partial[0][0]
    if not partial:
        available = ", ".join(name for _, name in matches)
        raise RuntimeError(f"Saída de áudio não encontrada: {wanted!r}. Disponíveis: {available}")
    names = ", ".join(f"[{index}] {name}" for index, name in partial)
    raise RuntimeError(f"Saída de áudio ambígua para {wanted!r}: {names}.")


class Player:
    """Fila de áudio PCM16 24 kHz com corte imediato para interrupção."""

    def __init__(self, rate=24000, blocksize=512, device=None, volume=1.0):
        import sounddevice as sd
        self.rate = rate
        self.device = device
        self.lock = threading.Lock()
        self.volume = 1.0
        self.set_volume(volume)
        self.current_gen = -1
        self.chunks = collections.deque()
        self.buffer = bytearray()
        self.last_output = 0.0
        self.level = 0.0
        device_index = resolve_output_device(sd, device) if device else None
        if device_index is None:
            max_channels = sd.query_devices(kind="output")["max_output_channels"]
        else:
            max_channels = sd.query_devices(device_index)["max_output_channels"]
        # O TTS é mono. Abrir a saída em estéreo e duplicar o sinal evita que o
        # PipeWire ligue o fluxo só na porta esquerda (áudio em um lado só).
        self.channels = 2 if max_channels >= 2 else 1
        import numpy as np
        self._np = np
        self.stream = sd.RawOutputStream(
            samplerate=rate, channels=self.channels, dtype="int16", blocksize=blocksize,
            latency="low", callback=self._callback, device=device_index,
        )
        self.stream.start()

    def begin_generation(self, gen):
        with self.lock:
            self.current_gen = gen
            self.chunks.clear()
            self.buffer.clear()
            self.level = 0.0

    def enqueue(self, pcm, gen):
        if not pcm:
            return False
        with self.lock:
            if gen != self.current_gen:
                return False
            self.chunks.append(bytes(pcm))
            return True

    def stop(self):
        with self.lock:
            self.current_gen = -1
            self.chunks.clear()
            self.buffer.clear()
            self.level = 0.0

    def output_level(self):
        with self.lock:
            return self.level

    def set_volume(self, volume):
        volume = float(volume)
        if not 0.0 <= volume <= 1.0:
            raise ValueError("O volume precisa estar entre 0 e 1.")
        with self.lock:
            self.volume = volume

    def is_idle(self):
        with self.lock:
            empty = not self.buffer and not self.chunks
        return empty and (time.monotonic() - self.last_output > 0.08)

    def is_busy(self):
        """True enquanto há áudio enfileirado ou tocando neste momento."""
        with self.lock:
            return bool(self.buffer or self.chunks)

    def _callback(self, outdata, frames, _time, _status):
        bytes_per_frame = 2 * self.channels
        needed = frames * bytes_per_frame
        with self.lock:
            available = len(self.buffer) // 2
            while available < frames and self.chunks:
                self.buffer.extend(self.chunks.popleft())
                available = len(self.buffer) // 2
            take = min(frames, available)
            if take:
                raw = bytes(self.buffer[:take * 2])
                if self.volume != 1.0:
                    samples = self._np.frombuffer(raw, dtype="<i2").astype(self._np.float32)
                    raw = (samples * self.volume).astype("<i2").tobytes()
                samples_for_level = self._np.frombuffer(raw, dtype="<i2").astype(self._np.float32) / 32768.0
                rms = float(self._np.sqrt(self._np.mean(samples_for_level * samples_for_level)))
                self.level = min(1.0, max(rms * 5.0, self.level * 0.72))
                del self.buffer[:take * 2]
                if self.channels == 1:
                    outdata[:take * 2] = raw
                else:
                    samples = self._np.frombuffer(raw, dtype="<i2")
                    stereo = self._np.repeat(samples, self.channels)
                    outdata[:take * bytes_per_frame] = stereo.astype("<i2", copy=False).tobytes()
                if take < frames:
                    outdata[take * bytes_per_frame:] = bytes((frames - take) * bytes_per_frame)
                self.last_output = time.monotonic()
            else:
                outdata[:] = bytes(needed)
                self.level *= 0.5
                if self.level < 0.005:
                    self.level = 0.0

    def close(self):
        if self.stream is None:
            return
        try:
            self.stream.stop()
        finally:
            self.stream.close()
            self.stream = None
