"""Exercise the same model loader and stream options as desktop dictation."""
import sys
import wave
from pathlib import Path

import numpy as np

from dictate import clean_transcript, configure_stream, load, require_cuda


def main():
    model = Path(sys.argv[1])
    recognizer = load(model)
    stream = recognizer.create_stream()
    configure_stream(stream, "fr-FR")
    sample = Path(__file__).resolve().parent / "validation.wav"
    captured_audio = bytearray()
    with wave.open(str(sample), "rb") as audio:
        if audio.getnchannels() != 1 or audio.getsampwidth() != 2:
            raise RuntimeError("Áudio de validação Nemotron inválido.")
        rate = audio.getframerate()
        while pcm := audio.readframes(rate // 5):
            captured_audio.extend(pcm)
            stream.accept_waveform(rate, np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768)
            while recognizer.is_ready(stream):
                recognizer.decode_stream(stream)
    stream.input_finished()
    while recognizer.is_ready(stream):
        recognizer.decode_stream(stream)
    transcript = clean_transcript(
        recognizer.transcribe_offline(bytes(captured_audio), rate, "fr-FR"))
    if not transcript:
        raise RuntimeError("Nemotron não transcreveu o áudio de validação.")
    if sys.platform.startswith("linux"):
        require_cuda()
        recognizer.validate_cuda_assignment()
        print("Nemotron oficial (Transformers/PyTorch) validado offline com CUDA.")
    else:
        print("Nemotron oficial (Transformers/PyTorch) validado offline.")


if __name__ == "__main__":
    main()
