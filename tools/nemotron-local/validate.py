"""Exercise the same model loader and stream options as desktop dictation."""
import sys
import wave
from pathlib import Path

import numpy as np

from dictate import configure_stream, load


def main():
    model = Path(sys.argv[1])
    recognizer = load(model)
    stream = recognizer.create_stream()
    configure_stream(stream)
    with wave.open(str(model / "test_wavs/fr.wav"), "rb") as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise RuntimeError("Áudio de validação Nemotron inválido.")
        rate = audio.getframerate()
        while pcm := audio.readframes(rate // 5):
            stream.accept_waveform(rate, np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768)
            while recognizer.is_ready(stream):
                recognizer.decode_stream(stream)
    stream.accept_waveform(rate, np.zeros(rate, dtype=np.float32))
    stream.input_finished()
    while recognizer.is_ready(stream):
        recognizer.decode_stream(stream)
    if not recognizer.get_result_all(stream).text.strip():
        raise RuntimeError("Nemotron não transcreveu o áudio de validação.")
    print("Nemotron validado offline.")


if __name__ == "__main__":
    main()
