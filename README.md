# OpenCode to Speech

An independent voice plugin for OpenCode. Initially based on [NakamuraIA/opencode-plugin-voice](https://github.com/NakamuraIA/opencode-plugin-voice), originally authored by NakamuraIA. Original copyright notices and the MIT license are preserved; see [project origins and architecture](PROJECT.md).

Offline Libra TTS with incremental playback, eight voices, styles, Portuguese normalization, shared reading queue, volume control and a configurable automatic-reading shortcut. Dictation supports local Whisper, OpenRouter, Groq and a configurable OpenAI-compatible transcription server.

**Libra is the only text-to-speech engine. The plugin package does not embed model weights; they are downloaded separately from the versioned release. No organization-specific integrations or credentials are included.**

## Installation

### Install and prepare everything

Run this single command in a terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh
```

The command asks OpenCode to install the plugin, locates the project files OpenCode downloaded, and runs setup from that exact package directory. It installs and validates Node.js 22 and Python 3.12 locally without `sudo`, then prepares **both Libra and Whisper**. You do not need to clone the project or install Node.js or Python first. Use OpenCode Desktop 2.x.

The setup supports **Apple Silicon Macs** and **Ubuntu/Linux x64 with NVIDIA**. It requires `curl`, `tar`, a SHA-256 utility and Git. Whisper uses a prebuilt runtime: no CMake, C/C++ compilation or CUDA Toolkit is required. Linux still needs a compatible NVIDIA driver (`nvidia-smi`) and the system C/C++ and OpenMP runtime libraries. Setup does not install drivers, Homebrew or system packages, and does not use `sudo`. Linux ARM64 has no supported prebuilt package and stops explicitly; there is no silent CPU or source-build fallback. The Mac package is selected from upstream but still needs end-to-end testing on Mac hardware.

To install only the local language runtimes without downloading models:

```sh
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh -s -- --bootstrap-only
```

You can run the full command again to resume setup. It registers `github:FerOliveira-dev/opencode-to-speech#main` and calls the supported `opencode plugin update` command for that target. Before handing off, it compares the installed lockfile's Git revision with `main`, checks the installer protocol, and logs the revision being executed. Old cache timestamps and “installed and added” messages are not proof of freshness. If revision verification or updating fails, setup stops without executing the old copy; cached files are not deleted by the script. Only obsolete registrations for this project are migrated. The Settings → Voice page only reports whether the required files are present.

The Python installer has its own environment, with explicit `truststore==0.10.5`, bootstrapped by uv with system certificates before Libra exists. Its HTTPS requests use an explicit verifying SSL context, without global SSL injection. Authorized certificate and proxy settings are forwarded through a small allowlist, including `SSL_CERT_FILE`, `SSL_CERT_DIR` and upper/lowercase proxy variables; unrelated credentials and TLS-bypass settings are not forwarded to installers. Explicit Python CA overrides replace default roots and must be valid. Node, Python, Libra/CUDA versions, model hashes and default installation paths are unchanged on Ubuntu.

For isolated validation of a checkout, without changing your existing voice installation or OpenCode plugin registrations, see [the Mac validation recipe](tests/README.md#isolated-mac-validation). `--destination DIRECTORY` isolates voice models and runtime activation; `VOICE_SETUP_RUNTIME_DIR` separately isolates Node, Python and the installer's environment.

Libra creates an isolated Python environment and downloads about 1 GB of model files. Whisper downloads the `large-v3-turbo-q5_0` model (about 547 MiB) and a pinned [OpenWhispr 0.0.12 runtime](https://github.com/OpenWhispr/whisper.cpp/releases/tag/0.0.12). The Linux CUDA archive is about 800 MB and includes its CUDA runtime libraries; the Mac Metal archive is about 1.3 MB. SHA-256 is checked before extraction, and setup tests model loading and offline inference before activating the runtime. Existing legacy servers are preserved. On Ubuntu, Libra also installs PyTorch with CUDA, which may require several additional GB. Downloads show percentage, transferred size and speed; verified files are reused and partial downloads can resume.

Files are stored in `~/.local/share/opencode/voice-models/`. Do not copy a `.venv` from another computer. The setup command prepares both components together: Libra for read-aloud and Whisper for local dictation.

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
npm run build:dist
```

Python installer and CUDA streaming tests require NumPy. OpenCode Desktop 2.x is required; the GUI API is experimental.
