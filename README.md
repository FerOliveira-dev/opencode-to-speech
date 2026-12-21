# OpenCode to Speech

An independent voice plugin for OpenCode. Initially based on [NakamuraIA/opencode-plugin-voice](https://github.com/NakamuraIA/opencode-plugin-voice), originally authored by NakamuraIA. Original copyright notices and the MIT license are preserved; see [project origins and architecture](PROJECT.md).

Offline Libra TTS with incremental playback, eight voices, styles, Portuguese normalization, shared reading queue, volume control and a configurable automatic-reading shortcut. Dictation supports local Whisper, continuous Nemotron streaming on native Mac/Linux, OpenRouter, Groq and a configurable OpenAI-compatible transcription server.

**Libra is the only text-to-speech engine. The plugin package does not embed model weights; they are downloaded separately from the versioned release. No organization-specific integrations or credentials are included.**

## Installation

### Install and prepare everything

Run this single command in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh
```

The command asks OpenCode to install the plugin, locates the project files OpenCode downloaded, and runs setup from that exact package directory. It installs and validates Node.js 22 and Python 3.12 locally without `sudo`, then prepares **Libra and your selected dictation engine**. On supported Mac/Linux hosts it asks which dictation engine to install: Nemotron (recommended, continuous streaming) or Whisper (stable, recorded audio). Pressing Enter selects the recommended Nemotron; without an interactive terminal, Whisper is used as the stable fallback. You do not need to clone the project or install Node.js or Python first. Use OpenCode Desktop 2.x.

To select explicitly (also works when piping the installer):

```sh
# Stable recorded-audio engine:
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh -s -- --stt whisper
# Recommended continuous streaming engine on Apple Silicon or Linux x64:
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh -s -- --stt nemotron
```

Nemotron uses the same Python/sounddevice microphone capture on native macOS and Linux; it does not require Swift or Xcode. Linux requires the system PortAudio library (`libportaudio2` on Ubuntu); setup checks this dependency before downloading the model and never installs OS packages. Libra is installed for read-aloud in either case; the unselected dictation engine is not downloaded, and existing installations are not removed.

The microphone remains open for each dictation and feeds one continuously maintained recognition stream directly in memory. There are no WAV snapshots, recorded utterances, audio encoding or audio helper subprocesses in this path. Text revisions are published as recognition changes, without waiting for recording to finish. Silence does not reset the recognizer. Audio overrun is reported explicitly instead of silently losing speech.

The setup supports **Apple Silicon Macs** and **Ubuntu/Linux x64 with NVIDIA**. It requires `curl`, `tar`, a SHA-256 utility and Git. Whisper uses a prebuilt runtime: no CMake, C/C++ compilation or CUDA Toolkit is required. Linux still needs a compatible NVIDIA driver (`nvidia-smi`) and the system C/C++ and OpenMP runtime libraries. Setup does not install drivers, Homebrew or system packages, and does not use `sudo`. Linux ARM64 has no supported prebuilt package and stops explicitly; there is no silent CPU or source-build fallback. The Mac package is selected from upstream but still needs end-to-end testing on Mac hardware.

To install only the local language runtimes without downloading models:

```sh
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh -s -- --bootstrap-only
```

You can run the full command again to resume setup. It registers `github:FerOliveira-dev/opencode-to-speech#main` and calls the supported `opencode plugin update` command for that target. Before handing off, it compares the installed lockfile's Git revision with `main`, checks the installer protocol, and logs the revision being executed. If an already-running OpenCode service has not reloaded the newly added registration, `plugin update` may report that the plugin is not configured; setup does not treat that as proof of success and continues only if the cache already contains the exact expected revision and protocol. Otherwise it stops without executing the old copy and asks you to restart OpenCode and rerun. Old cache timestamps and “installed and added” messages are not proof of freshness. Cached files are not deleted by the script, and only obsolete registrations for this project are migrated.

### Install models from Settings → Voice

After installing the plugin, no terminal command is needed to add a model:
Select Whisper or Nemotron in **Speech to Text**: only the selected engine's
**Install model** action appears. Remote providers show no local installation
control. Libra has its action inside **Text to Speech**. There is no separate setup menu.
Each action installs only that component, shows progress and optional diagnostics,
and supports cancellation and retry. Change the provider selector to choose a
different dictation engine; the installation control follows that selection.

The server runs the installed package's setup with a fixed component, preparing
its pinned language runtimes if needed. Installation happens on the connected
OpenCode server, not necessarily the computer showing the window. It requires
network access, disk space, Git for Libra, a compatible NVIDIA driver for Linux,
and PortAudio for Nemotron on Linux. It never installs OS packages or runs
`sudo`. Concurrent model writes are blocked with an installer lock; closing the
settings page does not cancel the job, while unloading its server plugin does.

The Python installer has its own environment, with explicit `truststore==0.10.5`, bootstrapped by uv with system certificates before Libra exists. Its HTTPS requests use an explicit verifying SSL context, without global SSL injection. Authorized certificate and proxy settings are forwarded through a small allowlist, including `SSL_CERT_FILE`, `SSL_CERT_DIR` and upper/lowercase proxy variables; unrelated credentials and TLS-bypass settings are not forwarded to installers. Explicit Python CA overrides replace default roots and must be valid. Node, Python, Libra/CUDA versions, model hashes and default installation paths are unchanged on Ubuntu.

For isolated validation of a checkout, without changing your existing voice installation or OpenCode plugin registrations, see [the Mac validation recipe](tests/README.md#isolated-mac-validation). `--destination DIRECTORY` isolates voice models and runtime activation; `VOICE_SETUP_RUNTIME_DIR` separately isolates Node, Python and the installer's environment.

Libra creates an isolated Python environment and downloads about 1 GB of model files. Whisper downloads the `large-v3-turbo-q5_0` model (about 547 MiB) and a pinned [OpenWhispr 0.0.12 runtime](https://github.com/OpenWhispr/whisper.cpp/releases/tag/0.0.12). The Linux CUDA archive is about 800 MB and includes its CUDA runtime libraries; the Mac Metal archive is about 1.3 MB. SHA-256 is checked before extraction, and setup tests model loading and offline inference before activating the runtime. Existing legacy servers are preserved. On Ubuntu, Libra also installs PyTorch with CUDA, which may require several additional GB. Downloads show percentage, transferred size and speed; verified files are reused and partial downloads can resume.

Files are stored in `~/.local/share/opencode/voice-models/`. Do not copy a `.venv` from another computer. Nemotron uses its own `nemotron/.venv`, pinned sherpa-onnx 2.0.4 (CPU), sounddevice 0.5.6, and the multilingual 0.6B int8 160 ms package (about 453 MiB compressed). Setup verifies the archive's pinned size and SHA-256, safely stages the model, validates the audio dependency without opening the microphone, and transcribes bundled test audio offline. It does not test live microphone capture. Older experimental installations without `nemotron/capture.json` are shown as needing installation so the shared capture dependency can be prepared; existing model files are reused, not deleted.

The successful selection is saved in `stt.json` under the model directory and supplies the default on a fresh OpenCode plugin configuration. Existing saved provider settings are preserved: choose Whisper or Nemotron under Settings → Voice to change an existing configuration. `--destination DIRECTORY` keeps this selection isolated too.

The Nemotron archive, license, notices and `nemotron-manifest.json` are added to `voice-models-v1` without replacing the original `manifest.json`, whose pinned checksum remains compatible with older installers. Model origin and license are documented in `tools/nemotron-local/NOTICE.md`.

### Dictation shortcut (Desktop 2.6.6)

Use **Ctrl+Alt+S** to start dictation in an empty composer, then press it again
to transcribe and send. This is the plugin's default shortcut: no manual
configuration is required.

Plain **Enter** and **Ctrl+Enter** keep their native behavior. The plugin
does not change your shortcut settings automatically.

### Network access required

The bootstrap script comes from `raw.githubusercontent.com`; OpenCode obtains the plugin from GitHub and its JavaScript dependencies from the npm registry. Setup downloads Node.js from the official distribution, uv and its managed Python runtime, Python dependencies from PyPI, and on Ubuntu the PyTorch CUDA index. Model files and their pinned checksums come from the versioned [GitHub Release](https://github.com/FerOliveira-dev/opencode-to-speech/releases/tag/voice-models-v1). Model downloads and checksums do not use Hugging Face. GitHub assets redirect to `release-assets.githubusercontent.com`; access to that host must be tested on restricted networks. Do not bypass organizational network controls; ask your administrator to allow the required domains.

### Ubuntu notes

- Setup checks the NVIDIA driver with `nvidia-smi`; no `nvcc` or CUDA Toolkit is needed.
- The prebuilt runtime bundles CUDA libraries, not the NVIDIA driver. Its offline smoke test must confirm CUDA use; an incompatible GPU/driver raises an error instead of falling back to CPU.
- Linux x64 CUDA installation and transcription were tested on an RTX 4070; this is not a guarantee for every distribution or GPU.
- The prebuilt server uses a dynamic TCP port on `127.0.0.1`, a random route prefix and an empty private static-file directory. It is not exposed to the LAN, but this is not authentication against other local processes/users. Legacy servers keep their Unix-socket transport.

For privacy, worker details, tests and runtime layout, see [PROJECT.md](PROJECT.md). Runtime and model files have their own licenses; see [Licensing](PROJECT.md#licensing). The Brazilian Portuguese guide is also available in [README.pt-BR.md](README.pt-BR.md).

```sh
npm install
npm run typecheck
npm test
npm run build:gui
```

Python installer and CUDA streaming tests require NumPy. OpenCode Desktop 2.x is required; the GUI API is experimental.
