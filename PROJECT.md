# Project origins and architecture

OpenCode to Speech is an independently maintained project, initially based on
[NakamuraIA/opencode-plugin-voice](https://github.com/NakamuraIA/opencode-plugin-voice),
originally authored by NakamuraIA. Its current direction is local Libra synthesis,
Portuguese speech preparation, recoverable dictation and native desktop controls.
The original MIT copyright notice remains in [LICENSE](LICENSE), alongside the
notice for this project's contributions. Independent maintenance does not remove
the original authorship or third-party licensing obligations.

## Capabilities

- Uses Libra as its only text-to-speech engine, with an offline resident worker on Apple Silicon (MLX) and experimental Ubuntu/Linux NVIDIA (CUDA).
- Streams incremental PCM from a single synthesis request, with cancellation and pause/resume.
- Provides eight Libra voices and controls for style, language, pace, seed, temperature and utterance gap.
- Adds Portuguese speech normalization for numbers, dates, money, units, abbreviations, versions, HTTP, operators, developer terms and acronyms.
- Uses one shared FIFO for manual and automatic reading across open sessions, with dictation hold.
- Adds a native header toggle for automatic reading and a configurable shortcut.
- Adds plugin volume control from 0 to 100 percent.
- Integrates local Whisper and Nemotron streaming dictation plus recoverable long dictation with audio checkpoints.

## Runtime and interfaces

- `src/index.ts` hosts the plugin service and speech RPC handlers.
- `src/libra.ts` manages the resident offline Python worker, prewarming,
  cancellation and synthesis retries. `tools/libra-local/` contains its Python code.
- `src/tts.ts` and `src/speech/` prepare text and stream synthesized audio.
- `src/stt/whisper/` manages local Whisper dictation; `src/stt/registry.ts`
  selects engines and `src/stt/remote/` handles the optional transcription servers.
- `src/stt/nemotron/` and `tools/nemotron-local/` keep one continuous
  microphone stream in a resident Python worker for Nemotron dictation. On
  Linux x64 and Apple Silicon the worker loads NVIDIA's pinned official
  `nvidia/nemotron-3.5-asr-streaming-0.6b` checkpoint through Transformers
  and PyTorch, using CUDA on Linux and MPS/CPU on Apple Silicon. It uses the
  checkpoint's cache-aware streaming processor and encoder/decoder caches;
  Linux setup validates that model weights and inference are actually on CUDA.
  Both backends publish streaming drafts, then rerun the captured utterance
  through the same official checkpoint in offline mode at stop so its native
  punctuation and capitalization are used in the final transcript.
  `src/stt/nemotron/runtime.ts` forwards the selected GPU and NVIDIA library
  path to the worker.
- `src/gui-ps/` builds the native desktop entry `gui/init.js`; shared reading
  and recording helpers remain in `src/gui/`.
- Native macOS reading uses `tools/libra-local/play-stream.py`, a desktop-supervised
  helper feeding incremental PCM16 to Audio Queue. It opens the stream once and
  starts output before synthesis finishes, without buffering a complete WAV.
  Its eight 100 ms output buffers are bounded; pause/resume and cancellation
  control the same helper. Only macOS selects this backend; Linux retains its
  existing native WAV URL playback. Libra/CUDA and Whisper are unchanged.
- `setup.sh` and `tools/voice-setup-cli/` prepare language runtimes and models.

Default model/runtime storage is `~/.local/share/opencode/voice-models/`.
Libra uses `libra-tts/` there, with its own Python environment; Whisper uses
`whisper-cpp/`. Model weights are downloaded separately, not embedded in the plugin.
See the installation guides for overrides and platform requirements.

## Privacy

Libra synthesis runs locally and offline after setup. Managed Whisper dictation
also runs locally. Selecting OpenRouter, Groq or a configurable transcription
server sends recorded audio to the selected service; local dictation is the default.
Downloads during setup still require network access.

API keys entered in settings are stored in plain text in plugin storage.
Treat that storage and any recording checkpoints as sensitive.
The player can write diagnostics to
`~/.local/share/opencode/log/voice-player.log`; Libra worker diagnostics use
`libra-worker.log` in the same directory. Review logs before sharing them.

## Compatibility retained intentionally

The installer still recognizes this project's former `opencode-plugin-voice`
registrations so existing users can migrate without deleting unrelated plugins.
The historical `opencode-to-speech.pocket-worker` internal shared-state key remains
so hot-reloaded service locations reuse the same worker and ownership state.
Neither reference enables a former TTS engine.

References to `pocket-tts-server` in the vendored text normalizer identify its
actual upstream source, not an additional synthesis engine.

## Validation

Run `npm run typecheck`, `npm test`, `node tests/smoke.mjs` and
`npm run build:gui` from a checkout.
The automated Libra, Whisper and Nemotron tests use synthetic audio and controlled processes;
they do not prove real GPU inference. See [tests/README.md](tests/README.md) for
hardware, installer and integrated desktop validation, including known limitations.

## Licensing

The plugin is distributed under [MIT](LICENSE), preserving the notices for
NakamuraIA and FerOliveira.
The vendored `tts-normalize` code has its own [MIT notice](tools/tts-normalize/LICENSE)
and [source/data attribution](tools/tts-normalize/README.md), including Tatoeba data.
Downloaded models, Python packages and native runtimes retain their own licenses;
the plugin's MIT license does not relicense those assets.
The Whisper installer preserves the pinned upstream runtime license and, for CUDA,
the license included in the runtime archive. The Nemotron runtime uses NVIDIA's
official checkpoint and the OpenMDW-1.1 license, with PyTorch and Transformers;
the model provenance is recorded in `tools/nemotron-local/NOTICE.md`.
Check each model/runtime distribution's terms before redistributing it.
