"""Native-host supervised, local streaming dictation with automatic language."""
import json
import sys
import threading

_output_lock = threading.Lock()


def emit(event):
    with _output_lock:
        print(json.dumps(event, ensure_ascii=False), flush=True)


def load(model):
    emit({"event": "loading"})
    import numpy as np
    import sherpa_onnx
    from pathlib import Path
    model = Path(model)
    recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
        encoder=str(model / "encoder.int8.onnx"),
        decoder=str(model / "decoder.int8.onnx"),
        joiner=str(model / "joiner.int8.onnx"), tokens=str(model / "tokens.txt"),
        num_threads=4, enable_endpoint_detection=False)
    return recognizer


def configure_stream(stream):
    # The installed model's forced pt-BR prompt suppresses punctuation on
    # paired Portuguese samples; auto restores marks with the same graphs.
    stream.set_option("language", "auto")
    # Preserve delayed punctuation emitted at the start of a new segment.
    stream.set_option("keep_leading_punct", "1")


def log_punctuation(data):
    # Local diagnostics contain counts and runtime identity, never speech text.
    from datetime import datetime, timezone
    from pathlib import Path
    import os
    try:
        path = Path.home() / ".local/share/opencode/log/nemotron-punctuation.log"
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a") as log:
            log.write(json.dumps({"at": datetime.now(timezone.utc).isoformat(),
                                  "pid": os.getpid(), **data}) + "\n")
    except OSError:
        pass


def recognize(recognizer, control=None):
    import numpy as np
    from microphone import Microphone
    stream = recognizer.create_stream()
    configure_stream(stream)
    counts = {"periods": 0, "commas": 0, "questions": 0}
    removed = 0
    updates = 0
    last_text = ""
    endpoints = 0
    raw_linebreaks = 0
    stripped_linebreaks = 0
    log_punctuation({"event": "capture-start", "language": stream.get_option("language"),
                     "keep_leading_punct": stream.get_option("keep_leading_punct")})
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
        def publish(final=False):
            nonlocal updates, last_text, removed, raw_linebreaks, stripped_linebreaks
            raw = recognizer.get_result_all(stream)
            partial = raw.text.strip()
            if not final and partial == last_text:
                return
            last_text = partial
            raw_break_count = raw.text.count("\n") + raw.text.count("\r")
            raw_linebreaks = max(raw_linebreaks, raw_break_count)
            stripped_linebreaks = max(stripped_linebreaks, raw_break_count - partial.count("\n") - partial.count("\r"))
            updates += 1
            token_text = "".join(raw.tokens)
            removed += max(0, sum(token_text.count(mark) - partial.count(mark) for mark in ".,?"))
            for name, mark in (("periods", "."), ("commas", ","), ("questions", "?")):
                counts[name] = max(counts[name], token_text.count(mark))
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
                stream.accept_waveform(microphone.rate, samples)
                while recognizer.is_ready(stream) and not stopped.is_set():
                    recognizer.decode_stream(stream)
                if stopped.is_set():
                    break
                publish()
            if control is None:
                stream.accept_waveform(microphone.rate, np.zeros(int(microphone.rate * 0.66), dtype=np.float32))
                stream.input_finished()
                while recognizer.is_ready(stream):
                    recognizer.decode_stream(stream)
                publish(final=True)
    finally:
        log_punctuation({"event": "capture-end", "updates": updates, "endpoints": endpoints,
                         "maximum_token_counts": counts, "removed_marks": removed,
                         "maximum_raw_linebreaks": raw_linebreaks,
                         "maximum_stripped_linebreaks": stripped_linebreaks,
                         "stopped_before_final": stopped.is_set()})
        if control is not None:
            with control["lock"]:
                control["stop"] = None
        stopped.set()
        if command_thread is not None:
            command_thread.join(timeout=1)


if __name__ == "__main__":
    try:
        model = sys.argv[1]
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
            emit({"event": "ready"})
            while True:
                command = commands_queue.get()
                if command == "shutdown":
                    break
                if command == "start":
                    with control["lock"]:
                        control["busy"] = True
                    try:
                        recognize(recognizer, control)
                    finally:
                        with control["lock"]:
                            control["busy"] = False
                    emit({"event": "ready"})
        elif command == "start":
            recognize(load(model))
    except Exception as error:
        emit({"event": "error", "message": str(error)})
        sys.exit(1)
