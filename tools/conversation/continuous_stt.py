"""Per-turn streaming recognizer following the conversation POC.

Every user utterance owns a fresh recognition stream: the stream is opened
only after local VAD/energy confirmation, receives the buffered pre-roll and
the utterance audio, is finalized at the end of the turn and is discarded
(never reused) when the utterance is not confirmed.
"""
import queue
import threading


def text_after_prefix(text, prefix):
    """Legacy helper kept for callers/tests of the previous continuous mode."""
    if not prefix:
        return text.strip()
    if text.startswith(prefix):
        return text[len(prefix):].lstrip(" \t\r\n.,!?;:…")
    anchor = prefix.rstrip(" \t\r\n.,!?;:…")
    anchor = anchor[-160:]
    position = text.find(anchor, max(0, len(prefix) - len(anchor) - 512)) if anchor else -1
    if position >= 0:
        return text[position + len(anchor):].lstrip(" \t\r\n.,!?;:…")
    if prefix.startswith(text):
        return ""
    raise RuntimeError("O reconhecimento revisou um trecho já enviado e não foi possível separar a nova fala com segurança.")


class TurnRecognizer:
    def __init__(self, client, rate, language, stop_event, on_partial=None):
        self.client = client
        self.rate = rate
        self.language = language
        self.stop_event = stop_event
        self.on_partial = on_partial or (lambda text, generation: None)
        self.jobs = queue.Queue(maxsize=512)
        self.results = queue.Queue()
        self.started = threading.Event()
        self.closed = threading.Event()
        self.failure = None
        self.thread = threading.Thread(target=self._run, daemon=True)

    def start(self):
        self.thread.start()
        while not self.started.wait(0.05):
            if self.stop_event.is_set():
                self.check()
                return
        self.check()

    def check(self):
        if self.failure is not None:
            raise self.failure

    def _put(self, job):
        self.check()
        try:
            self.jobs.put_nowait(job)
        except queue.Full:
            raise RuntimeError("O reconhecimento da conversa não acompanhou a captura. A conversa foi interrompida sem descartar áudio silenciosamente.")

    def feed(self, block):
        self._put(("audio", block))

    def open_turn(self, blocks, generation):
        """Open a fresh stream for this utterance with its buffered pre-roll."""
        buffered = [bytes(block) for block in blocks if block]
        self._put(("open", buffered, generation))

    def commit_turn(self, last_voice):
        self._put(("commit", last_voice))

    def discard(self):
        self._put(("discard",))

    def completed(self):
        self.check()
        try:
            return self.results.get_nowait()
        except queue.Empty:
            return None

    def close(self):
        self.closed.set()
        self.thread.join(timeout=0.5)

    def _run(self):
        active = False
        text = ""
        previous_partial = ""
        generation = None
        try:
            self.started.set()
            while not self.closed.is_set() and not self.stop_event.is_set():
                try:
                    job = self.jobs.get(timeout=0.05)
                except queue.Empty:
                    continue
                if job[0] == "open":
                    if active:
                        try:
                            self.client.cancel()
                        except Exception:
                            pass
                    self.client.start_stream(language=self.language, rate=self.rate)
                    active = True
                    text = ""
                    previous_partial = ""
                    generation = job[2]
                    for block in job[1]:
                        text = self.client.feed(block).strip() or text
                        partial = text.strip()
                        if partial and partial != previous_partial:
                            previous_partial = partial
                            self.on_partial(partial, generation)
                elif job[0] == "audio":
                    if not active:
                        continue
                    text = self.client.feed(job[1]).strip() or text
                    partial = text.strip()
                    if partial and partial != previous_partial:
                        previous_partial = partial
                        self.on_partial(partial, generation)
                elif job[0] == "commit":
                    if not active:
                        continue
                    final = self.client.finalize().strip()
                    turn = final or previous_partial or text.strip()
                    self.results.put((turn, generation, job[1]))
                    active = False
                    text = ""
                    previous_partial = ""
                    generation = None
                elif job[0] == "discard":
                    if active:
                        self.client.cancel()
                    active = False
                    text = ""
                    previous_partial = ""
                    generation = None
        except Exception as error:
            self.failure = error
        finally:
            self.started.set()
            if active:
                try:
                    self.client.cancel()
                except Exception:
                    pass


# Backwards-compatible name: the conversation recognizer is now per-turn.
ContinuousRecognizer = TurnRecognizer
