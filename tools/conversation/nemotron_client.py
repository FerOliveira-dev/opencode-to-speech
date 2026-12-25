"""Cliente do Nemotron residente do OpenCode para a conversa por voz.

O processo residente (tools/nemotron-local/dictate.py) já mantém o modelo
carregado. A conversa reutiliza esse mesmo processo através do serviço local
autenticado anunciado no evento `ready`, sem carregar outro Nemotron.
"""
import json
import socket
import threading


class NemotronClient:
    def __init__(self, endpoint, timeout=20.0):
        if isinstance(endpoint, str):
            endpoint = json.loads(endpoint)
        if not isinstance(endpoint, dict):
            raise RuntimeError("O serviço do Nemotron residente não foi informado.")
        host = str(endpoint.get("host") or "127.0.0.1")
        port = int(endpoint.get("port") or 0)
        token = str(endpoint.get("token") or "")
        if not port or not token:
            raise RuntimeError("O serviço do Nemotron residente está incompleto.")
        self._lock = threading.RLock()
        self._sock = socket.create_connection((host, port), timeout=10.0)
        self._sock.settimeout(timeout)
        self._file = self._sock.makefile("rwb")
        self._closed = False
        self._request_raw({"token": token})
        ready = self._read()
        if ready.get("event") != "ready":
            raise RuntimeError(ready.get("message") or "O Nemotron residente não respondeu.")

    def _read(self):
        raw = self._file.readline()
        if not raw:
            raise RuntimeError("O Nemotron residente encerrou a conexão.")
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception as error:
            raise RuntimeError("Resposta inválida do Nemotron residente.") from error

    def _request_raw(self, payload):
        line = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
        self._file.write(line)
        self._file.flush()

    def _request(self, payload):
        with self._lock:
            if self._closed:
                raise RuntimeError("O Nemotron residente foi encerrado.")
            self._request_raw(payload)
            event = self._read()
        if event.get("event") == "error":
            raise RuntimeError(event.get("message") or "Erro no Nemotron residente.")
        return event

    def start_stream(self, language="auto", rate=16000):
        self._request({"cmd": "start", "language": language or "auto", "rate": int(rate)})

    def feed(self, pcm):
        event = self._request({"cmd": "audio", "pcm": bytes(pcm).hex()})
        return str(event.get("text") or "").strip()

    def finalize(self):
        event = self._request({"cmd": "finalize"})
        return str(event.get("text") or "").strip()

    def cancel(self):
        try:
            self._request({"cmd": "cancel"})
        except Exception:
            pass

    def close(self):
        with self._lock:
            if self._closed:
                return
            self._closed = True
            try:
                self._request_raw({"cmd": "close"})
            except Exception:
                pass
            try:
                self._file.close()
            except Exception:
                pass
            try:
                self._sock.close()
            except Exception:
                pass
