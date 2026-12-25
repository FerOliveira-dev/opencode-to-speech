"""One continuous recognizer; turn boundaries never finish or reset its stream."""
import collections
import queue
import threading


def text_after_prefix(text, prefix):
    if not prefix:
        return text.strip()
    if text.startswith(prefix):
        return text[len(prefix):].lstrip(" \t\r\n.,!?;:…")
    # Delayed punctuation can revise the formatting at a delivered boundary.
    # Anchor on the preceding text rather than replaying the previous turn.
    anchor = prefix.rstrip(" \t\r\n.,!?;:…")
    anchor = anchor[-160:]
    position = text.find(anchor, max(0, len(prefix) - len(anchor) - 512)) if anchor else -1
    if position >= 0:
        return text[position + len(anchor):].lstrip(" \t\r\n.,!?;:…")
    if prefix.startswith(text):
        return ""
    raise RuntimeError("O reconhecimento revisou um trecho já enviado e não foi possível separar a nova fala com segurança.")


class ContinuousRecognizer:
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
            raise RuntimeError("O reconhecimento contínuo não acompanhou a captura. A conversa foi interrompida sem descartar áudio silenciosamente.")

    def feed(self, block):
        self._put(("audio", block))

    def open_turn(self, start_at, generation):
        self._put(("open", start_at, generation))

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
        try:
            self.client.start_stream(language=self.language, rate=self.rate)
            self.started.set()
            clock = 0.0
            text = ""
            committed = ""
            baseline = ""
            generation = None
            previous_partial = ""
            timeline = collections.deque([(0.0, "")])
            while not self.closed.is_set() and not self.stop_event.is_set():
                try:
                    job = self.jobs.get(timeout=0.05)
                except queue.Empty:
                    continue
                if job[0] == "audio":
                    block = job[1]
                    text = self.client.feed(block).strip() or text
                    clock += len(block) / (2 * self.rate)
                    timeline.append((clock, text))
                    # Keep a snapshot preceding the 1.5-second onset window.
                    while len(timeline) > 1 and timeline[1][0] < clock - 2.0:
                        timeline.popleft()
                    if generation is not None:
                        partial = text_after_prefix(text, baseline)
                        if partial and partial != previous_partial:
                            previous_partial = partial
                            self.on_partial(partial, generation)
                elif job[0] == "open":
                    before = ""
                    for at, snapshot in timeline:
                        if at > job[1]:
                            break
                        before = snapshot
                    # Already delivered/discarded text must never be repeated.
                    baseline = committed if len(committed) >= len(before) else before
                    generation = job[2]
                    previous_partial = ""
                elif job[0] == "commit":
                    if generation is not None:
                        turn = text_after_prefix(text, baseline)
                        self.results.put((turn or previous_partial, generation, job[1]))
                    committed = text
                    generation = None
                    previous_partial = ""
                elif job[0] == "discard":
                    committed = text
                    generation = None
                    previous_partial = ""
        except Exception as error:
            self.failure = error
        finally:
            self.started.set()
