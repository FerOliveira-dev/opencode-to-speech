# Tests & probes

## Native streaming PCM output (macOS)

Run `VOICE_NATIVE_PCM_TEST=1 node --test tests/native-pcm.test.mjs` on a Mac with
the managed Libra Python environment installed. `VOICE_NATIVE_PYTHON` can select
another Python executable. These tests use real Audio Queue output at zero volume
with synthetic PCM, and assert playback starts before the HTTP stream ends,
pause/resume succeeds, cancellation terminates promptly, and truncated frames fail.
They skip by default and do not establish real Libra inference or desktop UI wiring.
`tests/gui-ps-player.test.mjs` separately checks the native GUI's process protocol
and prevents fallback to complete WAVs or the media URL player on macOS.
It also verifies Linux retains WAV URL streaming and native pause/resume/stop,
without launching the macOS helper. Linux checks use host doubles; they do not
prove actual playback on Linux hardware.

## Installer regression tests

From a checkout, provision only the language runtimes and explicit installer
dependency into a temporary directory, without changing existing voice models,
runtime activation, or OpenCode plugin registrations:

```sh
CHECK_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/voice-setup-check.XXXXXX")
VOICE_SETUP_RUNTIME_DIR="$CHECK_ROOT/languages" sh ./setup.sh --installed-bootstrap-only
"$CHECK_ROOT/languages/installer-py3.12.12-truststore-0.10.5/bin/python" \
  -m unittest discover -s tests -p local_setup_test.py
"$CHECK_ROOT/languages/node-v22.22.3/bin/node" \
  --experimental-strip-types --test tests/local-setup.test.mjs
```

Python tests require the `openssl` command. They exercise actual local HTTPS
handshakes for the manifest and asset paths: trusted certificates succeed;
expired certificates, hostname mismatches and untrusted issuers fail. No public
bad-certificate site is needed. GPU tests use controlled process/HTTP doubles,
not real inference. They cover MTL0, other MTL indices, Metal, CUDA, and rejection
of discovery-only/CPU diagnostics, plus runtime activation only after validation.

JavaScript bootstrap tests run the piped public entrypoint with controlled
OpenCode/Git/runtime doubles. They verify revision metadata before handoff,
rejection of stale/incompatible caches, preservation of old files, environment
filtering and independent truststore provisioning in both entrypoints. They also
cover a running OpenCode service that reports a newly added plugin as not
configured: setup proceeds only when the cache already proves the expected
revision, and otherwise stops with restart guidance. They do not establish that a
real OpenCode server installed a package. The full public
entrypoint case also runs through a directory symlink, reproducing logical
versus physical temporary paths without relying on macOS or a customized
`TMPDIR`. Only the installer script path is compared with `realpathSync`; the
other arguments, including the destination value, must still match exactly.
The symlink case skips explicitly if the environment forbids directory symlinks.

The resolver follows OpenCode V2's documented `plugin update <target>` command
and its `Npm.installedRevision` metadata: latest numeric, non-rejected generation,
root or hidden npm lockfile, resolved Git SHA. References:
[plugin management](https://opencode.ai/docs/plugins#manage) and
[upstream cache implementation](https://github.com/anomalyco/opencode/blob/dev/packages/util/src/npm.ts).
If the cache format changes, setup deliberately fails closed rather than guessing.

## Isolated Mac validation

Run this in Bash on an Apple Silicon Mac, **from the checkout containing the
correction**. Nothing needs to be published first. It downloads all models and
runs the actual Libra synthesis and Whisper Metal transcription smoke tests.
Expect several GB of disk/network usage. The second pass checks reuse and
integrity. The temporary directory and logs are retained for inspection.

```bash
set -euo pipefail
CHECK_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/voice-setup-mac.XXXXXX")
export VOICE_SETUP_RUNTIME_DIR="$CHECK_ROOT/languages"
sh ./setup.sh --installed --stt whisper --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/first.log"
sh ./setup.sh --installed --stt whisper --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/repeat.log"
cat "$CHECK_ROOT/models/whisper-cpp/runtime.json"
printf 'Validation files and logs: %s\n' "$CHECK_ROOT"
```

For Nemotron on Apple Silicon or Linux x64, use `--stt nemotron` instead. The setup
uses Python/sounddevice on both systems, without Swift or Xcode, and downloads
NVIDIA's pinned official checkpoint from the component's pinned GitHub Release,
then runs PyTorch/Transformers offline validation. Linux needs a compatible NVIDIA
driver and the system PortAudio library (`libportaudio2` on Ubuntu); it validates
actual CUDA inference. Apple Silicon uses MPS when available, otherwise CPU.
Setup installs Libra plus Nemotron, not Whisper. It transcribes bundled French
sample audio using the same model loader and stream options as dictation, without
opening the microphone. Linux records the validated CUDA runtime and model
identity in `nemotron/capture.json`. The validation checks a nonempty transcript
and CUDA inference, not an accuracy threshold. Repeating the command verifies
existing model files against pinned sizes and SHA-256 values and preserves
modified files on failure. The selected default is isolated in
`$CHECK_ROOT/models/stt.json`. Live microphone capture, permissions and native
composer delivery still require manual testing in OpenCode on both platforms; a
successful offline smoke test does not prove that integration.

Continuous microphone/recognition tests use controlled audio callbacks and need
no audio hardware or third-party capture packages:

```sh
python3 -m unittest discover -s tests -p capture_stream_test.py
```

They assert one microphone stream, one recognizer session, live text before
capture ends, each sample consumed once, cancellation, device failures and visible
overruns. They do not establish real microphone permissions or hardware behavior.

`--installed` runs this checkout directly, so it does not change plugin
registrations and does not claim to test public cache resolution. The public
bootstrap resolves and installs **main**, even if `setup.sh` itself was downloaded
from another branch. Downloading the branch's script without `--installed` does
not establish that the branch's package was executed.

### Supplied Mac validation evidence

The following results were **provided from another session**, not executed or
independently verified in this Linux session. The tested checkout was commit
`c596ad4334ffa0efd1fa9fb938ebe503c07b7e94` (`c596ad4`) on an Apple Silicon Mac
with an Apple M2 GPU. It used `--installed`, a new `VOICE_SETUP_RUNTIME_DIR` and
a new `--destination`, with no wrappers, manual SSL injection or in-memory edits.

- Clean isolated bootstrap prepared Node, Python and the installer's environment
  with explicit `truststore==0.10.5`.
- Complete Libra/Whisper model, runtime and licence downloads passed size and
  pinned SHA-256 verification.
- Offline Libra synthesis and Whisper silence transcription with GPU validation
  passed; setup reported that both components were prepared and validated.
- A second execution reused files, checked integrity and passed again. The
  user's default voice installation was preserved.
- All 32 Python installer tests passed. The 19 JavaScript installer tests passed
  with canonicalized `TMPDIR`; with macOS's default logical temporary path they
  had 18 passes and the one path-spelling assertion failure addressed by the
  symlink regression above. Automated GPU test scenarios use doubles, unlike
  the supplied real synthesis/transcription runs.

These are real hardware results supplied for that exact commit, not earlier
in-memory workaround results. Later changes require proportional revalidation;
the current follow-up changes only tests and documentation, not the installer.

Still pending: the real public OpenCode install/update/cache handoff, integrated
OpenCode read-aloud/dictation, and inference on Linux/CUDA hardware. Neither
`--installed` checkout validation nor controlled CLI/GPU doubles establish those
results. Do not run MLX/Metal on Linux.

### Public Mac validation after the correction reaches main

Run the following in Bash on an Apple Silicon Mac **only after the correction
is in main**. It uses fresh directories for Node, Python, the installer's
environment, voice models and runtime activation, and retains logs. It does
**change this plugin's OpenCode registration and update its OpenCode-managed
package cache**. It does not isolate OpenCode's own configuration/cache; use a
separately prepared disposable OpenCode profile if those must remain untouched.
OpenCode must be available as `opencode` in the terminal's `PATH`.

```bash
set -euo pipefail
CHECK_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/voice-setup-public.XXXXXX")
export VOICE_SETUP_RUNTIME_DIR="$CHECK_ROOT/languages"
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh \
  | sh -s -- --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/first.log"
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh \
  | sh -s -- --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/repeat.log"
cat "$CHECK_ROOT/models/whisper-cpp/runtime.json"
printf 'Validation files and logs: %s\n' "$CHECK_ROOT"
```

Confirm the logged executed revision is the intended corrected main revision,
both runs finish successfully, and the second reuses verified files. This is
the public cache-handoff test, not a test of integrated OpenCode voice use.

## Existing service probes

Manual scripts, kept out of the plugin root. The default smoke is offline;
real synthesis requires an installed Libra runtime. RPC probes require a running
OpenCode service. None of these probes are part of the automated test suite.

Run from the plugin root:

```sh
node --experimental-strip-types tests/split-smoke.mjs   # pure function check
node tests/smoke.mjs                                  # offline, bundles its own imports
node tests/smoke.mjs --synthesize                     # actual installed Libra, writes WAV
```

Other scripts that pull runtime imports from `src/` (which uses bundler-style
extensionless specifiers) need a compatible TypeScript bundler/runner.
The smoke script uses the checkout's existing build tooling directly.
`npm run test:libra` runs the synthetic worker regression suite without model weights.

| Script | What it checks |
|---|---|
| `split-smoke.mjs` | `splitForSpeech` / `cleanForSpeech` (no network) |
| `single-e2e.mjs` | one local Libra synthesis through `src/tts.ts` |
| `smoke.mjs` | offline settings, Libra voice presets and speech preparation; optional real WAV synthesis |
| `cuda-e2e.mjs` | actual installed Libra/Whisper CUDA workers, including streaming and cancellation |
| `chunk-e2e.mjs` | chunking through the plugin RPC |
| `emoji-e2e.mjs` | emoji cleaning + speech |
| `markdown-e2e.mjs` | markdown cleaning + speech |
| `full-speak-e2e.mjs` | full read-aloud flow |
| `http-e2e.mjs` | synthesized audio served over HTTP |
| `e2e.mjs` | base RPC end-to-end |

The RPC probes (such as `e2e.mjs`) talk to a running OpenCode service and take
the service password as the first argument. Direct synthesis probes such as
`single-e2e.mjs` and `cuda-e2e.mjs` use local runtimes instead:

```powershell
node --experimental-strip-types tests/e2e.mjs <service-password>
```
# Native dictation UI

Run `npm run test:gui-native` on Linux with OpenCode Desktop installed, or set
`OPENCODE_NATIVE_BINARY` to its executable. `NATIVE_SCENE=draft` exercises a new
chat; `NATIVE_SIZE=800x700` exercises a narrower window.

This opens an isolated, offscreen instance of the actual native renderer with
its own temporary configuration. It uses the real microphone, pointer input,
composer and plugin VM. Transcription and prompt endpoints are deterministic
fixtures: no message is sent to a real model. It checks recording, cancellation,
text insertion, sending, retry, focus and native layout, and saves screenshots.
The Enter command's guards are covered separately by `gui-ps-enter.test.mjs`;
the native scene runner does not register the live application's keymap.

Rebuild the installed desktop entry with `npm run build:gui`.

