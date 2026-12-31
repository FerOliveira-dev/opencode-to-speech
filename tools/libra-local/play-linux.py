"""Linux audio playback with explicit pause/resume controls for the GUI."""
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import time


child = None
paused = False
stopped = False
lock = threading.Lock()


def emit(event, **data):
    print(json.dumps({"event": event, **data}), flush=True)


def signal_child(sig):
    with lock:
        current = child
        if current is None or current.poll() is not None:
            return
        try:
            os.kill(current.pid, sig)
        except ProcessLookupError:
            pass


def terminate(_signum=None, _frame=None):
    global stopped
    stopped = True
    signal_child(signal.SIGCONT)
    with lock:
        current = child
    if current is not None and current.poll() is None:
        current.terminate()


def controls():
    global paused, stopped
    for line in sys.stdin:
        try:
            command = json.loads(line).get("command")
        except (ValueError, AttributeError):
            continue
        if command == "pause":
            paused = True
            signal_child(signal.SIGSTOP)
        elif command == "resume":
            paused = False
            signal_child(signal.SIGCONT)
        elif command == "stop":
            terminate()
            return


def main():
    global child
    signal.signal(signal.SIGTERM, terminate)
    signal.signal(signal.SIGINT, terminate)

    if len(sys.argv) != 3:
        emit("error", message="Uso inválido do player Linux.")
        return 2
    ffplay = shutil.which("ffplay")
    if not ffplay:
        emit("error", message="O player pausável requer ffplay (FFmpeg) no Linux.")
        return 1
    try:
        volume = max(0, min(100, round(float(sys.argv[2]) * 100)))
    except ValueError:
        volume = 100

    threading.Thread(target=controls, daemon=True).start()
    try:
        child = subprocess.Popen(
            [ffplay, "-nodisp", "-autoexit", "-nostats", "-loglevel", "error",
             "-volume", str(volume), sys.argv[1]],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        if paused:
            signal_child(signal.SIGSTOP)
        emit("started")
        code = child.wait()
        if stopped:
            return 0
        if code:
            detail = (child.stderr.read() if child.stderr else "").strip()
            emit("error", message=detail or f"ffplay encerrou com código {code}.")
            return code
        emit("completed")
        return 0
    except Exception as error:
        emit("error", message=str(error))
        return 1
    finally:
        if child is not None and child.poll() is None:
            terminate()


if __name__ == "__main__":
    sys.exit(main())
