"""Official NVIDIA Nemotron 3.5 ASR Streaming 0.6B backend.

Uses the checkpoint ``nvidia/nemotron-3.5-asr-streaming-0.6b`` exactly as
published (Transformers ``AutoProcessor`` + ``AutoModelForRNNT``), including
its official cache-aware streaming processor and stateful encoder/decoder
caches. No third-party ONNX conversion or sherpa-onnx graphs are involved.
"""
import sys
from pathlib import Path


SAMPLE_RATE = 16000
DEFAULT_LANGUAGE = "auto"
# Official default lookahead for this checkpoint: 320 ms streaming latency.
DEFAULT_LOOKAHEAD = 3
# Zero-audio chunks appended at input_finished so the last real audio frames
# receive their lookahead and any pending RNNT symbols are emitted.
FLUSH_CHUNKS = 2


class Result:
    def __init__(self, text, tokens):
        self.text = text
        self.tokens = tokens


class Streaming:
    """Push-based stream over the official processor/model caches."""

    def __init__(self, recognizer):
        import numpy as np
        self.recognizer = recognizer
        self.np = np
        self.options = {"language": recognizer.default_language, "keep_leading_punct": "1"}
        self.language = recognizer.default_language
        self.resampler = None
        self.source_rate = None
        self.samples_received = 0
        self.buffer = np.empty(0, dtype=np.float32)
        self.buffer_start = 0
        self.chunk_index = 0
        self.pending_flush = 0
        self.finished = False
        self.encoder_cache = None
        self.padding_cache = None
        self.decoder_cache = recognizer.new_decoder_cache()
        self.last_token = recognizer.blank_token
        self.tokens = []
        self._text = ""
        self._pieces = []
        self._decoded_tokens = 0

    def set_option(self, key, value):
        if key == "language":
            language = self.recognizer.resolve_language(value)
            self.language = language
            self.options[key] = language
            return
        self.options[key] = value

    def get_option(self, key):
        return self.options[key]

    def _append_resampled(self, chunk):
        if not chunk.size:
            return
        chunk = chunk.astype(self.np.float32, copy=False)
        self.buffer = self.np.concatenate((self.buffer, chunk))
        self.samples_received += int(chunk.size)

    def accept_waveform(self, sample_rate, samples):
        if self.finished:
            raise RuntimeError("A captura Nemotron já foi finalizada.")
        if self.source_rate is None:
            self.source_rate = int(sample_rate)
            if self.source_rate != SAMPLE_RATE:
                import soxr
                self.resampler = soxr.ResampleStream(
                    self.source_rate, SAMPLE_RATE, 1, dtype="float32", quality="HQ")
        elif self.source_rate != int(sample_rate):
            raise RuntimeError("A taxa de amostragem do microfone mudou durante a captura.")
        samples = self.np.asarray(samples, dtype=self.np.float32)
        chunk = self.resampler.resample_chunk(samples) if self.resampler else samples
        self._append_resampled(chunk)

    def input_finished(self):
        if self.finished:
            return
        if self.resampler:
            remaining = self.resampler.resample_chunk(
                self.np.empty(0, dtype=self.np.float32), last=True)
            self._append_resampled(remaining)
        self.finished = True
        if self.samples_received:
            self.pending_flush = self._chunks_needed_for_remaining_audio() + FLUSH_CHUNKS
        else:
            self.pending_flush = 0

    def _chunk_range(self, index):
        proc = self.recognizer.processor
        hop = proc.feature_extractor.hop_length
        n_fft = proc.feature_extractor.n_fft
        n_mel_first = proc.num_mel_frames_first_audio_chunk
        n_mel_chunk = proc.num_mel_frames_per_audio_chunk
        if index == 0:
            return 0, proc.num_samples_first_audio_chunk, True
        mel_index = n_mel_first + (index - 1) * n_mel_chunk
        start = mel_index * hop - n_fft // 2
        return start, start + proc.num_samples_per_audio_chunk, False

    def _chunks_needed_for_remaining_audio(self):
        count = 0
        index = self.chunk_index
        while True:
            start, _end, _first = self._chunk_range(index)
            if start >= self.samples_received:
                break
            count += 1
            index += 1
        return count

    def is_ready(self):
        if not self.finished:
            _start, end, _first = self._chunk_range(self.chunk_index)
            return self.samples_received >= end
        return self.pending_flush > 0

    def _take_segment(self, start, end):
        segment = self.np.zeros(end - start, dtype=self.np.float32)
        left = max(start, self.buffer_start)
        right = min(end, self.samples_received)
        if right > left:
            source = self.buffer[left - self.buffer_start:right - self.buffer_start]
            segment[left - start:right - start] = source
        return segment

    def _trim_buffer(self, next_start):
        # Keep only samples still needed by the next overlapping STFT window.
        if next_start > self.buffer_start:
            drop = min(next_start - self.buffer_start, len(self.buffer))
            if drop > 0:
                self.buffer = self.buffer[drop:]
                self.buffer_start += drop

    def decode(self):
        if not self.is_ready():
            return
        start, end, first = self._chunk_range(self.chunk_index)
        segment = self._take_segment(start, end)
        self.recognizer.decode_chunk(self, segment, first)
        self.chunk_index += 1
        if self.finished:
            self.pending_flush -= 1
        else:
            next_start, _next_end, _next_first = self._chunk_range(self.chunk_index)
            self._trim_buffer(next_start)

    def result(self):
        if len(self.tokens) != self._decoded_tokens:
            recognizer = self.recognizer
            self._text = recognizer.processor.decode(
                self.tokens, skip_special_tokens=True)
            self._pieces = recognizer.token_pieces(self.tokens)
            self._decoded_tokens = len(self.tokens)
        return Result(self._text, list(self._pieces))


class Recognizer:
    def __init__(self, model, processor, torch_model, device, dtype, lookahead, default_language="auto"):
        import numpy as np
        self.processor = processor
        self.model = torch_model
        self.device = device
        self.dtype = dtype
        self.lookahead = lookahead
        self.default_language = self.resolve_language(default_language)
        self.blank_token = int(self.model.config.blank_token_id)
        # The official decoder/generation uses model.config.blank_token_id.
        self.max_symbols = int(self.model.max_symbols_per_step)
        self._empty = type("EncoderOutputs", (), {
            "pooler_output": None, "cache": None, "padding_cache": None,
            "last_hidden_state": None, "hidden_states": None, "attentions": None,
        })

    def resolve_language(self, language):
        language = str(language or "auto").strip()
        if language in self.processor.prompt_dictionary:
            return language
        return "auto"

    def new_decoder_cache(self):
        from transformers.models.nemotron3_5_asr.generation_nemotron3_5_asr import (
            Nemotron3_5AsrRNNTDecoderCache,
        )
        return Nemotron3_5AsrRNNTDecoderCache(self.model.config)

    def token_pieces(self, tokens):
        vocabulary = self.processor.tokenizer
        pieces = []
        for token in tokens:
            piece = vocabulary.convert_ids_to_tokens(int(token))
            if piece is None:
                piece = ""
            pieces.append(piece.replace("\u2581", " "))
        return pieces

    def create_stream(self):
        return Streaming(self)

    def decode_chunk(self, stream, audio, first):
        import torch
        proc = self.processor
        n_mel = (proc.num_mel_frames_first_audio_chunk if first
                 else proc.num_mel_frames_per_audio_chunk)
        inputs = proc(
            audio,
            sampling_rate=SAMPLE_RATE,
            is_streaming=True,
            is_first_audio_chunk=first,
            language=stream.language,
            return_tensors="pt",
        )
        features = inputs.input_features[:, :n_mel, :].to(self.device, dtype=self.dtype)
        prompt_ids = inputs.prompt_ids.to(self.device)
        model = self.model
        with torch.inference_mode():
            encoded = model.get_audio_features(
                input_features=features,
                prompt_ids=prompt_ids,
                cache=stream.encoder_cache,
                padding_cache=stream.padding_cache,
                num_lookahead_tokens=self.lookahead,
                use_cache=True,
                output_attention_mask=False,
            )
            stream.encoder_cache = encoded.cache
            stream.padding_cache = encoded.padding_cache
            for frame in encoded.pooler_output[0]:
                self.decode_frame(stream, frame)

    def decode_frame(self, stream, frame):
        import torch
        model = self.model
        self._empty.pooler_output = frame[None, None, :]
        for _ in range(self.max_symbols):
            ids = torch.tensor([[stream.last_token]], dtype=torch.long, device=self.device)
            outputs = model(
                encoder_outputs=self._empty,
                decoder_input_ids=ids,
                decoder_cache=stream.decoder_cache,
                use_decoder_cache=True,
            )
            stream.decoder_cache = outputs.decoder_cache
            token = int(outputs.logits[0, -1].argmax())
            if token == self.blank_token:
                stream.last_token = self.blank_token
                break
            stream.tokens.append(token)
            stream.last_token = token

    def warmup(self):
        """Initialize CUDA kernels and caches before opening the microphone."""
        import numpy as np
        stream = self.create_stream()
        stream.set_option("language", self.default_language)
        # Two complete chunks plus tail are enough to exercise encoder and
        # decoder caches through the official streaming processor.
        samples = np.zeros(
            self.processor.num_samples_first_audio_chunk +
            self.processor.num_samples_per_audio_chunk * 2,
            dtype=np.float32)
        stream.accept_waveform(SAMPLE_RATE, samples)
        stream.input_finished()
        while self.is_ready(stream):
            self.decode_stream(stream)

    def is_ready(self, stream):
        return stream.is_ready()

    def decode_stream(self, stream):
        stream.decode()

    def get_result_all(self, stream):
        return stream.result()

    def transcribe_offline(self, pcm, sample_rate, language):
        """Run the official checkpoint on the complete utterance for final PnC."""
        import numpy as np
        import torch

        audio = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        if sample_rate != SAMPLE_RATE:
            import soxr
            resampler = soxr.ResampleStream(
                int(sample_rate), SAMPLE_RATE, 1, dtype="float32", quality="HQ")
            first = resampler.resample_chunk(audio)
            last = resampler.resample_chunk(
                np.empty(0, dtype=np.float32), last=True)
            audio = np.concatenate((first, last))
        if not audio.size:
            return ""

        inputs = self.processor(
            audio,
            sampling_rate=SAMPLE_RATE,
            language=self.resolve_language(language),
            return_tensors="pt",
        )
        inputs = inputs.to(self.device, dtype=self.dtype)
        with torch.inference_mode():
            output = self.model.generate(**inputs, return_dict_in_generate=True)
        text = self.processor.decode(output.sequences, skip_special_tokens=True)
        if isinstance(text, (list, tuple)):
            text = text[0] if text else ""
        return str(text).strip()

    def validate_cuda_assignment(self):
        import torch
        if self.device.type != "cuda":
            return
        if not torch.cuda.is_available():
            raise RuntimeError("O PyTorch não disponibilizou CUDA para o Nemotron.")
        with torch.inference_mode():
            probe = torch.ones(16, device=self.device, dtype=self.dtype)
            value = (probe @ probe).item()
        torch.cuda.synchronize(self.device)
        if not value:
            raise RuntimeError("O teste CUDA do Nemotron não produziu resultado válido.")
        parameters = self.model.parameters()
        first = next(parameters)
        if first.device.type != "cuda":
            raise RuntimeError("Os pesos do Nemotron não estão na CUDA.")


def _select_device():
    import torch
    if torch.cuda.is_available():
        device = torch.device("cuda:0")
        return device, torch.float16
    if sys.platform == "darwin":
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return torch.device("mps"), torch.float16
        return torch.device("cpu"), torch.float32
    raise RuntimeError(
        "O Nemotron oficial exige CUDA no Linux; fallback para CPU não será aceito. "
        "Instale pelo setup com driver NVIDIA e CUDA disponíveis.")


def load(model, language=DEFAULT_LANGUAGE, lookahead=DEFAULT_LOOKAHEAD):
    import torch
    from transformers import AutoModelForRNNT, AutoProcessor

    model = Path(model)
    required = ("config.json", "model.safetensors", "processor_config.json",
                "tokenizer.json", "tokenizer_config.json")
    missing = [name for name in required if not (model / name).is_file()]
    if missing:
        raise RuntimeError(
            "Checkpoint oficial do Nemotron incompleto em "
            f"{model}: {', '.join(missing)}. Reinstale o Nemotron pelo setup.")
    device, dtype = _select_device()
    processor = AutoProcessor.from_pretrained(str(model), local_files_only=True)
    processor.set_num_lookahead_tokens(int(lookahead))
    torch_model = AutoModelForRNNT.from_pretrained(
        str(model), local_files_only=True, dtype=dtype)
    torch_model.to(device)
    torch_model.eval()
    recognizer = Recognizer(
        model, processor, torch_model, device, dtype, int(lookahead), language)
    recognizer.validate_cuda_assignment()
    recognizer.warmup()
    return recognizer
