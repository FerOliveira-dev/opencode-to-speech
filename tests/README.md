# Tests & probes

## Layout

Suites are grouped by the `src` domain they exercise; no hardware-dependent
check runs in the default suite:

- `tests/architecture/` — cross-domain contracts: module layout/asset depth,
  package identity and RPC surface metadata.
- `tests/speech/` — PT-BR speech preparation rules and the vendored WASM
  normalizer (`.ts` suites run through type stripping).
- `tests/reading/` — read-aloud queue/feed/auto-read, the resident Libra
  worker doubles and the CUDA streaming adapter contract (Python, needs
  numpy).
- `tests/dictation/` — Nemotron session/runtime/transport doubles, the
  dictation architecture gates and the continuous capture contract (Python,
  stdlib only).
- `tests/models/` — model status/installation and the local installer suite
  (Python: needs Python 3.11–3.13 with `truststore` and `openssl`).
- `tests/platform/` — owned/desktop processes, GPU discovery, model recovery.
- `tests/server/` — the RPC contract composition over stubbed engines.
- `tests/settings/` + `tests/sessions/` — settings normalization/persistence
  and message selection.
- `tests/ui/` — the native GUI half: controls, dictation UI, settings page,
  icons, audio, sounds and recording-level meter.
- `tests/hardware/` — opt-in hardware integration (macOS native PCM). The
  three tests skip unless `VOICE_NATIVE_PCM_TEST=1` on a Mac; they are
  discovered by `npm test` and report as skipped elsewhere.
- `tests/probes/` — manual probes, never discovered by `npm test`: the
  Libra-only CUDA probe and the native GUI runner.
- `tests/helpers/` + `tests/fixtures/` — shared build/isolation helpers and
  fixtures.

Run everything automated from the checkout root:

```sh
npm test   # node --experimental-strip-types --test --test-concurrency=1 "tests/**/*.test.{mjs,ts}"
```

The glob is expanded by the Node test runner itself (quoted, so no shell
globstar is involved) and recurses into every domain folder, including
`.ts` suites. A single suite: `node --experimental-strip-types --test
tests/<domain>/<file>.test.mjs` from the root.

Python suites are discovered per folder; the interpreter must match the
suite's dependencies (see each section below):

```sh
python3 -m unittest discover -s tests/models   -p '*_test.py'   # installer env (3.11–3.13 + truststore)
python3 -m unittest discover -s tests/dictation -p '*_test.py'   # stdlib only
<libra-venv>/bin/python -m unittest discover -s tests/reading -p '*_test.py'   # needs numpy
```

Package markers (`__init__.py`) exist in `tests/models`, `tests/dictation`
and `tests/reading` so `unittest discover` recurses into them; a whole-tree
run also works from the root with `python3 -m unittest discover -s tests -t .
-p '*_test.py'` when every interpreter requirement is satisfied.

## Speech rules: one canonical decision, documented scopes

`applySpeechRules` (the word-level helper), the classifier
(`classifySpeechToken`/`classifySpeechSource`) and the pipeline
(`cleanForSpeech`) take ONE lexical decision per token at the same priority
point: curated phrases are recognized on the preserved source first, then the
classifier identifies paths, markers, operators, letters and identifiers with
the `words` priority built in. No source-level mask, status pass or operator
reader runs before that decision, and no wrapper keeps a second detector of
its own. The word-level facades (`applyAcronyms`, `applyLowercaseLetterRules`)
delegate phrase priority to the same dictionary table before reading any run:
a curated phrase is never decomposed by them, so its pronunciation survives
the pass.

The helper's only legitimate difference from the pipeline is linguistic
scope: digits stay digits (the pipeline normalizes them afterwards). A
helper-vs-pipeline mismatch on a curated or structural case is a precedence
bug, never a scope difference — the parameterized comparisons in
`tests/speech/speech-curation.test.mjs` enforce exactly that.

Curated phrase readings are terminal under one shared mechanism
(`withRenderedPhrasesProtected`, the same definition in the pipeline and the
helper): the phrase table recognizes curated phrases on the preserved source,
their readings are rendered once behind letter- and number-free placeholders
and restored only after the whole preparation — classification, normalization,
the last dictionary and the separators sanitizer run against placeholders, so
a freshly rendered reading is never re-decomposed and never cascades into
another dictionary key; a `preserveCase` phrase keeps its exact source
curation. Validation uses the real pack readings; the cascade/preserveCase
cases are explicitly synthetic. No private-use marker leaks into any output.

The opt-in `httpStatus` option is a canonical classifier decision: the
reading comes from the ONE pack vocabulary (digit name + configured letter
name), it runs after the curated priority — an explicit reading always wins —
and the word-level facade reuses the same definition gated by the canonical
whole-word query. There is no hardcoded label. Under the single-vocabulary
contract: `applySpeechRules("2xx", { httpStatus: true })`
reads `dois chiz chiz` (the pack's `digits["2"]` + `letters.X`); a curated `2xx`
keeps its explicit reading.

The lexical engine is language-agnostic: the vowel inventory, candidate
alphabet, phonotactics (onsets/nucleus/codas), plural suffix and every run
parameter come from the selected pack's `lexical` section, and the
count-agreement vocabulary (numerals and their order, scales, connectives,
quantity modifiers, gender conversions, singular exceptions) and the
morphological rules (ordered suffix replacements, word-shape stripping,
feminine suffixes) come from its `agreement` section — the generic
algorithms (`agreement.ts`, `word-shape.ts`, the lexical pass) keep no
numeral, suffix, alphabet or fallback of their own, and the common engine
imports no language module (`lang/pt.ts` is gone; the gate is a pack
capability, never a language name). An uppercase mixed run takes the one
shared component decision, so a complete numeric component is never spelled
digit by digit (`Q25Q` reads `quê 25 quê` in the helpers, `quê vinte e
cinco quê` in the pipeline); lowercase mixed runs keep their structural
reading. `tests/speech/word-shape.test.mjs` proves the recognizer follows the pack
data; `tests/speech/lexical-pack-driven.test.mjs` proves the letter, agreement and
morphological decisions follow the selected pack — with real readings,
explicitly synthetic packs (vowels, run parameters, scale link, gender
table, exceptions, morphological rules replaced or removed in memory)
restored in `finally`, and an arbitrary-name pack running the full
preparation without any language branch.

## Native streaming PCM output (macOS)

Run `VOICE_NATIVE_PCM_TEST=1 node --test tests/hardware/native-pcm.test.mjs` on a Mac with
the managed Libra Python environment installed. `VOICE_NATIVE_PYTHON` can select
another Python executable. These tests use real Audio Queue output at zero volume
with synthetic PCM, and assert playback starts before the HTTP stream ends,
pause/resume succeeds, cancellation terminates promptly, and truncated frames fail.
They skip by default and do not establish real Libra inference or desktop UI wiring.
`tests/ui/ui-player.test.mjs` separately checks the native GUI's process protocol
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
  --experimental-strip-types --test tests/models/local-setup.test.mjs
```

Python tests require the `openssl` command and a Python with `truststore`
available (the provisioned installer environment above, or any system Python
3.11–3.13 with `truststore` installed). They exercise actual local HTTPS
handshakes for the manifest and asset paths: trusted certificates succeed;
expired certificates, hostname mismatches and untrusted issuers fail. No public
bad-certificate site is needed. The GPU-related contracts (driver checks
without toolkit, PortAudio, Python 3.12 on Linux/CUDA, CUDA availability
assertions) run against controlled process doubles, not real inference; real
CUDA synthesis is only exercised by the manual `tests/probes/cuda-e2e.mjs` probe,
which does not validate Nemotron. They also cover pinned digests/sizes,
staged downloads, preservation of modified files, Nemotron two-part checkpoint
reassembly, notices, and runtime activation (capture.json) only after offline
validation.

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

The resolver follows OpenCode's documented `plugin update <target>` command
and its `Npm.installedRevision` metadata: latest numeric, non-rejected generation,
root or hidden npm lockfile, resolved Git SHA. References:
[plugin management](https://opencode.ai/docs/plugins#manage) and
[upstream cache implementation](https://github.com/anomalyco/opencode/blob/dev/packages/util/src/npm.ts).
If the cache format changes, setup deliberately fails closed rather than guessing.

## Isolated Mac validation

Run this in Bash on an Apple Silicon Mac, **from the checkout**. Nothing needs
to be published first. It downloads all models and
runs the actual Libra synthesis and Nemotron transcription smoke tests.
Expect several GB of disk/network usage. The second pass checks reuse and
integrity. The temporary directory and logs are retained for inspection.

```bash
set -euo pipefail
CHECK_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/voice-setup-mac.XXXXXX")
export VOICE_SETUP_RUNTIME_DIR="$CHECK_ROOT/languages"
sh ./setup.sh --installed --component all --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/first.log"
sh ./setup.sh --installed --component all --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/repeat.log"
cat "$CHECK_ROOT/models/nemotron/capture.json"
printf 'Validation files and logs: %s\n' "$CHECK_ROOT"
```

For Nemotron alone on Apple Silicon or Linux x64, use `--component nemotron`. The setup
uses Python/sounddevice on both systems, without Swift or Xcode, and downloads
NVIDIA's pinned official checkpoint from the component's pinned GitHub Release,
then runs PyTorch/Transformers offline validation. Linux needs a compatible NVIDIA
driver and the system PortAudio library (`libportaudio2` on Ubuntu); it validates
actual CUDA inference. Apple Silicon uses MPS when available, otherwise CPU.
Setup installs Libra and Nemotron. It transcribes bundled French
sample audio using the same model loader and stream options as dictation, without
opening the microphone. Linux records the validated CUDA runtime and model
identity in `nemotron/capture.json`. The validation checks a nonempty transcript
and CUDA inference, not an accuracy threshold. Repeating the command verifies
existing model files against pinned sizes and SHA-256 values and preserves
modified files on failure. Models are isolated under
`$CHECK_ROOT/models`. Live microphone capture, permissions and native
composer delivery still require manual testing in OpenCode on both platforms; a
successful offline smoke test does not prove that integration.

Continuous microphone/recognition tests use controlled audio callbacks and need
no audio hardware or third-party capture packages:

```sh
python3 -m unittest discover -s tests/dictation -p capture_stream_test.py
```

They assert one microphone stream, one recognizer session, live text before
capture ends, each sample consumed once, cancellation, device failures and visible
overruns. They do not establish real microphone permissions or hardware behavior.

`--installed` runs this checkout directly, so it does not change plugin
registrations and does not claim to test public cache resolution. The public
bootstrap resolves and installs **main**, even if `setup.sh` itself was downloaded
from another branch. Downloading the branch's script without `--installed` does
not establish that the branch's package was executed.

### Public Mac validation

Run the following in Bash on an Apple Silicon Mac on the current main
revision. It uses fresh directories for Node, Python, the installer's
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
cat "$CHECK_ROOT/models/nemotron/capture.json"
printf 'Validation files and logs: %s\n' "$CHECK_ROOT"
```

Confirm the logged executed revision is the intended main revision,
both runs finish successfully, and the second reuses verified files. This is
the public cache-handoff test, not a test of integrated OpenCode voice use.

## Existing manual probes

Only two manual scripts exist in this checkout; neither is part of the
automated test suite, and neither validates both engines.

`tests/probes/cuda-e2e.mjs` runs the real resident Libra worker against the installed
runtime (`~/.local/share/opencode/voice-models`): WAV output, worker reuse,
incremental PCM streaming, mid-stream cancellation with drain, and clean
shutdown. It does NOT validate Nemotron/dictation — this product has no
Nemotron probe here. It requires free VRAM. Run from the checkout root:

```sh
node --experimental-strip-types tests/probes/cuda-e2e.mjs
```

The hardware-free counterpart of the same worker flows (reuse, streaming,
cancellation, recovery and shutdown) is covered with a synthetic Python worker
in `tests/reading/libra.test.mjs`, which runs without model weights as part of
`npm test`. `tests/probes/ui-native.mjs` is the native GUI runner described in the
next section.

Sources under `src/` use explicit `.ts` specifiers and run directly under
`node --experimental-strip-types`. The automated suite bundles them with esbuild
through `tests/helpers/build-module.mjs` so test doubles and coverage mapping
stay deterministic.
# Native dictation UI

Run `node tests/probes/ui-native.mjs` on Linux with OpenCode Desktop installed, or set
`OPENCODE_NATIVE_BINARY` to its executable. `NATIVE_SCENE=draft` exercises a new
chat; `NATIVE_SIZE=800x700` exercises a narrower window.

This opens an isolated, offscreen instance of the actual native renderer with
its own temporary configuration. It uses the real microphone, pointer input,
composer and plugin VM. Transcription and prompt endpoints are deterministic
fixtures: no message is sent to a real model. It checks recording, cancellation,
text insertion, sending, retry, focus and native layout, and saves screenshots.
The Enter command's guards are covered separately by `tests/ui/ui-enter.test.mjs`;
the native scene runner does not register the live application's keymap.

Rebuild the installed desktop entry with `npm run build:gui`.

