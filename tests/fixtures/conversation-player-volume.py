"""Offline PCM regression: no audio device, microphone or models are started."""
import collections
import struct
import sys
import threading
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools/conversation"))
from audio_io import Player


def player(channels):
    result = Player.__new__(Player)
    result.channels = channels
    result.lock = threading.Lock()
    result.current_gen = 1
    result.chunks = collections.deque()
    result.buffer = bytearray()
    result.last_output = 0.0
    result.level = 0.0
    result.volume = 1.0
    result._np = np
    return result


def output(p, frames):
    data = bytearray(frames * p.channels * 2)
    p._callback(data, frames, None, None)
    return struct.unpack("<" + "h" * (frames * p.channels), data)


samples = (10000, -10000, 30000, -30000)
pcm = struct.pack("<4h", *samples)
for channels in (1, 2):
    for volume in (0, 0.25, 0.5, 0.9, 1):
        p = player(channels)
        p.set_volume(volume)
        p.enqueue(pcm, 1)
        actual = output(p, 4)
        expected = tuple(int(sample * volume) for sample in samples for _ in range(channels))
        assert actual == expected, (channels, volume, actual, expected)
        if volume == 0:
            assert p.output_level() == 0
        else:
            assert p.output_level() > 0
    # Volume acts on playback, including PCM already waiting in the buffer.
    p = player(channels)
    p.enqueue(pcm, 1)
    assert output(p, 2) == tuple(x for x in samples[:2] for _ in range(channels))
    p.set_volume(0.25)
    assert output(p, 2) == tuple(int(x * 0.25) for x in samples[2:] for _ in range(channels))
    p.set_volume(0)
    p.enqueue(pcm, 1)
    assert output(p, 4) == (0,) * (4 * channels)

for invalid in (-1, 1.1, float("inf"), float("nan")):
    try:
        player(1).set_volume(invalid)
    except ValueError:
        pass
    else:
        raise AssertionError(f"invalid volume accepted: {invalid}")

print("PCM volume: mono/stereo, 0/25/50/90/100%, live buffered changes and invalid inputs passed.")
