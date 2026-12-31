import argparse
import io
import json
import os
import sys
import struct
import time
import wave
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--model", type=Path, required=True)
parser.add_argument("--engine", choices=["libra"])
args = parser.parse_args()
(args.model / "worker.pid").write_text(str(os.getpid()))
starts = args.model / "worker.starts"
starts.write_text(str(int(starts.read_text()) + 1 if starts.exists() else 1))
(args.model / "cuda.txt").write_text(os.environ.get("CUDA_VISIBLE_DEVICES", ""))
(args.model / "cuda-order.txt").write_text(os.environ.get("CUDA_DEVICE_ORDER", ""))
assert os.environ["HF_HUB_OFFLINE"] == "1"
assert os.environ["TRANSFORMERS_OFFLINE"] == "1"
assert "OPENAI_API_KEY" not in os.environ
output = io.BytesIO()
with wave.open(output, "wb") as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(24000)
    audio.writeframes(b"\x01\x00" * 2400)
audio = output.getvalue()
for line in sys.stdin:
    request = json.loads(line)
    if args.engine == "libra":
        (args.model / "request.json").write_text(json.dumps(request))
    mode = "warm" if request.get("warm") else request["chunks"][0]
    if mode == "warm":
        failures = args.model / "warm.failures"
        remaining = int(failures.read_text()) if failures.exists() else 0
        if remaining:
            failures.write_text(str(remaining - 1))
            sys.exit(1)
    attempt = 0
    if mode.startswith("retry-"):
        attempts = args.model / "retry.attempts"
        attempt = int(attempts.read_text()) + 1 if attempts.exists() else 1
        attempts.write_text(str(attempt))
        if mode in ("retry-once", "retry-always") and (attempt == 1 or mode == "retry-always"):
            print("VOICE_ERROR: falha transitória sintética", file=sys.stderr)
            sys.exit(1)
    if request.get("stream"):
        if request["chunks"][0] == "invalid-stream":
            sys.stdout.buffer.write(struct.pack("<I", 3))
            sys.stdout.buffer.flush()
            continue
        size = (200 if attempt == 1 else 400 if attempt == 2 else 100) if mode == "retry-partial-stream" else 200
        for index, part in enumerate([audio[44:44 + size], audio[44 + size:]]):
            sys.stdout.buffer.write(struct.pack("<I", len(part)) + part)
            sys.stdout.buffer.flush()
            if mode == "retry-partial-stream" and attempt <= 2 and index == 0:
                # Include a fragmented header: only complete frames may be resumed.
                sys.stdout.buffer.write(b"\x10\x00")
                sys.stdout.buffer.flush()
                sys.exit(1)
            if request["chunks"][0] == "hang-stream":
                time.sleep(60)
            time.sleep(0.1)
        if mode == "retry-eof" and attempt == 1:
            sys.exit(1)
        sys.stdout.buffer.write(b"\x00" * 4)
        sys.stdout.buffer.flush()
        continue
    if args.engine == "libra":
        (args.model / "style.txt").write_text(request.get("style", ""))
        (args.model / "voice.txt").write_text(request.get("voice", ""))
    mode = "warm" if request.get("warm") else request["chunks"][0]
    if mode == "warm":
        time.sleep(0.1)
    if mode == "hang":
        time.sleep(60)
    if mode == "slow":
        time.sleep(0.25)
    if mode == "fail":
        print("VOICE_ERROR: falha sintética", file=sys.stderr)
        sys.exit(1)
    if mode == "invalid":
        sys.stdout.buffer.write(struct.pack("<I", 100) + b"x" * 100)
        sys.stdout.buffer.flush()
        continue
    if mode == "oversized":
        sys.stdout.buffer.write(struct.pack("<I", 129 * 1024 * 1024))
        sys.stdout.buffer.flush()
        continue
    if mode == "truncated":
        sys.stdout.buffer.write(struct.pack("<I", len(audio)) + audio[:20])
        sys.exit(0)
    if mode == "exit":
        sys.exit(0)
    header = struct.pack("<I", len(audio))
    if mode == "fragmented":
        for part in [header[:1], header[1:3], header[3:], audio[:20], audio[20:]]:
            sys.stdout.buffer.write(part)
            sys.stdout.buffer.flush()
            time.sleep(0.01)
        continue
    sys.stdout.buffer.write(header + audio)
    sys.stdout.buffer.flush()
