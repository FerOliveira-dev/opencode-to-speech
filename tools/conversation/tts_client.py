"""Cliente de fala em streaming para o Libra residente do backend.

O worker de conversa não carrega nem inicia o Libra. Ele pede o áudio ao
servidor local do plugin, que usa o mesmo processo residente já aquecido pela
leitura em voz alta. O corpo da resposta usa blocos PCM16 precedidos por um
tamanho de 4 bytes little-endian, no mesmo formato do worker do Libra.
"""
import json
import os
import threading
import urllib.parse
import urllib.request
from pathlib import Path


def libra_style_info(base_dir=None):
    """Lê do config do modelo os estilos e ritmos aceitos pelo Libra."""
    base = Path(base_dir or os.environ.get("LIBRA_BASE") or str(
        Path.home() / ".local/share/opencode/voice-models/libra-tts"
    )).expanduser()
    try:
        cfg = json.loads((base / "model" / "config.json").read_text(encoding="utf-8"))
        return cfg.get("styles", {}), list(cfg.get("paces", {}))
    except Exception:
        return {}, []


class ResidentTtsClient:
    def __init__(self, base_url, token, voice="aliya", lang="pt", temperature=0.5,
                 gap=0.2, style=None, pace=None):
        self.base_url = (base_url or "").rstrip("/")
        self.token = token or ""
        self.voice = voice
        self.lang = lang
        self.temperature = temperature
        self.gap = gap
        self.style = style
        self.pace = pace
        self.sample_rate = 24000
        self._lock = threading.RLock()
        self._synthesis_lock = threading.Lock()
        self._response = None
        self._cancelled = False
        self._closed = False

    def start(self, stop_event=None):
        if not self.base_url or not self.token:
            raise RuntimeError("O Libra residente não está disponível para a conversa.")
        return True

    def _read_exact(self, response, size):
        parts = []
        remaining = size
        while remaining > 0:
            if self._cancelled:
                return b""
            part = response.read(min(remaining, 65536))
            if not part:
                return b""
            parts.append(part)
            remaining -= len(part)
        return b"".join(parts)

    def synthesize(self, text, on_audio, lang=None):
        # A cancelled HTTP request can still be unwinding when the next turn
        # arrives. Never let its cleanup or cancel flag affect the new turn.
        with self._synthesis_lock:
            return self._synthesize(text, on_audio, lang)

    def _synthesize(self, text, on_audio, lang=None):
        if self._closed:
            raise RuntimeError("O cliente do Libra residente foi encerrado.")
        with self._lock:
            self._cancelled = False
        url = f"{self.base_url}/conversation/tts?token={urllib.parse.quote(self.token)}"
        body = json.dumps({"text": text, "lang": lang or self.lang}, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}, method="POST",
        )
        response = urllib.request.urlopen(request, timeout=120)
        with self._lock:
            self._response = response
        try:
            while not self._cancelled:
                header = self._read_exact(response, 4)
                if not header:
                    break
                if len(header) != 4:
                    raise RuntimeError("O Libra residente devolveu um cabeçalho inválido.")
                size = int.from_bytes(header, "little")
                if size == 0:
                    break
                if size > 16 * 1024 * 1024:
                    raise RuntimeError("O Libra residente devolveu um bloco de áudio inválido.")
                chunk = self._read_exact(response, size)
                if self._cancelled:
                    break
                if len(chunk) != size:
                    raise RuntimeError("O Libra residente encerrou o áudio antes do fim.")
                on_audio(chunk)
        finally:
            with self._lock:
                if self._response is response:
                    self._response = None
            try:
                response.close()
            except Exception:
                pass

    def cancel(self):
        with self._lock:
            self._cancelled = True
            response = self._response
        if response is not None:
            try:
                response.close()
            except Exception:
                pass

    def close(self):
        self._closed = True
        self.cancel()
