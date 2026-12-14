# Tests & probes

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
filtering and independent truststore provisioning in both entrypoints. They do
not establish that a real OpenCode server installed a package.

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
sh ./setup.sh --installed --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/first.log"
sh ./setup.sh --installed --destination "$CHECK_ROOT/models" 2>&1 | tee "$CHECK_ROOT/repeat.log"
cat "$CHECK_ROOT/models/whisper-cpp/runtime.json"
printf 'Validation files and logs: %s\n' "$CHECK_ROOT"
```

`--installed` runs this checkout directly, so it does not change plugin
registrations and does not claim to test public cache resolution. After the
correction is published, test that path separately using the public curl command
with `sh -s -- --destination "$CHECK_ROOT/models"` and the same isolated
`VOICE_SETUP_RUNTIME_DIR`. The public command intentionally installs/updates
this plugin's OpenCode registration. A separate disposable OpenCode profile is
needed if those registrations also need to remain untouched.

Pending until performed on the corrected revision: clean Mac bootstrap, complete
real model/runtime downloads, Libra synthesis, Whisper Metal transcription,
real OpenCode cache handoff, and integrated read-aloud/dictation. Automated GPU
doubles or results supplied from an earlier in-memory correction do not count
as those validations. Linux CUDA hardware inference also requires a real GPU
test; do not run MLX/Metal on Linux.

## Existing service probes

Manual scripts, kept out of the plugin root. They run against the real
services (Edge TTS, OpenCode) and are not part of `npm run build:dist`.

Run from the plugin root:

```powershell
node --experimental-strip-types tests/split-smoke.mjs   # pure function check
node --experimental-strip-types tests/mp3-probe.mjs     # Edge TTS sanity
npx --yes tsx tests/smoke.mjs                           # crosses runtime imports
```

Scripts that pull runtime imports from `src/` (which uses bundler-style
extensionless specifiers) need `tsx`; plain `node` only resolves the pure ones.

| Script | What it checks |
|---|---|
| `split-smoke.mjs` | `splitForSpeech` / `cleanForSpeech` (no network) |
| `single-e2e.mjs` | one synthesis through `src/tts.ts` |
| `mp3-probe.mjs` | Edge TTS returns a valid MP3 |
| `stream-probe.mjs` | Edge TTS streaming chunks |
| `webm-e2e.mjs` | Edge TTS WebM output |
| `smoke.mjs` | settings, STT model lists, Edge TTS — writes `tests/out/smoke-tts.mp3` |
| `kitsune-official-e2e.mjs` | plugin → local Kitsune official server on `127.0.0.1:8092` |
| `chunk-e2e.mjs` | chunking through the plugin RPC |
| `emoji-e2e.mjs` | emoji cleaning + speech |
| `markdown-e2e.mjs` | markdown cleaning + speech |
| `full-speak-e2e.mjs` | full read-aloud flow |
| `http-e2e.mjs` | synthesized audio served over HTTP |
| `e2e.mjs` | base RPC end-to-end |

The `*-e2e.mjs` scripts talk to a running OpenCode service and take the service
password as the first argument:

```powershell
node --experimental-strip-types tests/e2e.mjs <service-password>
```
