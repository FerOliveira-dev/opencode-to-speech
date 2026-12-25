"""Cancelamento de eco do sistema via PipeWire (WebRTC).

O módulo libpipewire-module-echo-cancel cria um microfone virtual com o eco
dos alto-falantes removido (source) e uma saída virtual que toca nos alto-
falantes e serve de referência para o cancelamento (sink). Mantemos o
`pw-cli` que carregou o módulo vivo enquanto a conversa roda; ao fechar, o
módulo é descarregado e os dispositivos virtuais somem.
"""
import atexit
import ctypes
import os
import shutil
import signal
import subprocess
import time


def _set_parent_death_signal():
    """Pede ao Linux para encerrar o pw-cli se o processo pai morrer."""
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        pr_set_pdeathsig = 1
        libc.prctl(pr_set_pdeathsig, signal.SIGTERM)
    except Exception:
        pass


class EchoCanceller:
    """Carrega e mantém o módulo de cancelamento de eco do PipeWire."""

    def __init__(self, tag=None):
        suffix = str(tag) if tag is not None else str(os.getpid())
        self.capture_name = f"voz_aec_mic_{suffix}"
        self.source_name = f"voz_aec_source_{suffix}"
        self.sink_name = f"voz_aec_sink_{suffix}"
        self.playback_name = f"voz_aec_playback_{suffix}"
        self.process = None
        self._closed = False
        self._atexit_registered = False

    @property
    def active(self):
        return (not self._closed and self.process is not None
                and self.process.poll() is None)

    def _module_args(self):
        return (
            f'capture.props = {{ node.name = "{self.capture_name}" }} '
            f'source.props = {{ node.name = "{self.source_name}", '
            f'node.description = "Microfone com eco cancelado (Voz)" }} '
            f'sink.props = {{ node.name = "{self.sink_name}", '
            f'node.description = "Saída com eco cancelado (Voz)" }} '
            f'playback.props = {{ node.name = "{self.playback_name}" }}'
        )

    def _nodes_present(self):
        result = subprocess.run(
            ["pw-cli", "list-objects", "Node"],
            capture_output=True, text=True, timeout=3.0,
        )
        listing = result.stdout
        return (f'node.name = "{self.source_name}"' in listing
                and f'node.name = "{self.sink_name}"' in listing)

    def start(self):
        if not shutil.which("pw-cli"):
            raise RuntimeError("pw-cli não encontrado (instale o pacote pipewire-bin).")
        if self.active:
            return self
        self._closed = False
        self.process = subprocess.Popen(
            ["pw-cli"],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            text=True,
            bufsize=1,
            preexec_fn=_set_parent_death_signal,
        )
        command = f"load-module libpipewire-module-echo-cancel {self._module_args()}\n"
        try:
            self.process.stdin.write(command)
            self.process.stdin.flush()
            deadline = time.monotonic() + 4.0
            while time.monotonic() < deadline:
                if self.process.poll() is not None:
                    raise RuntimeError("o pw-cli encerrou sem carregar o módulo.")
                try:
                    if self._nodes_present():
                        break
                except Exception:
                    pass
                time.sleep(0.1)
            else:
                raise RuntimeError("os dispositivos virtuais de cancelamento de eco não apareceram.")
        except Exception:
            self.close()
            raise
        if not self._atexit_registered:
            atexit.register(self.close)
            self._atexit_registered = True
        return self

    def close(self):
        self._closed = True
        process = self.process
        self.process = None
        if process is None:
            return
        try:
            if process.stdin is not None and not process.stdin.closed:
                process.stdin.close()
        except Exception:
            pass
        try:
            process.wait(timeout=0.3)
            return
        except subprocess.TimeoutExpired:
            pass
        except Exception:
            pass
        try:
            process.terminate()
            process.wait(timeout=1.0)
            return
        except Exception:
            pass
        try:
            process.kill()
            process.wait(timeout=1.0)
        except Exception:
            pass
