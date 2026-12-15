#!/usr/bin/env bash
set -euo pipefail

here="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(mktemp -d "${TMPDIR:-/tmp/opencode}/tts-normalize-build.XXXXXXXX")"
revision="8bd39f25a505e43b37ad79c6ee4ce5dbe1f40922"

git clone --depth 1 --branch v0.1.6 https://github.com/paradoxe35/pocket-tts-server.git "$source_dir"
test "$(git -C "$source_dir" rev-parse HEAD)" = "$revision"
git -C "$source_dir" apply "$here/preserve-case.patch"
git -C "$source_dir" apply "$here/portuguese-time.patch"
git -C "$source_dir" apply "$here/clock-suffixes.patch"

cd "$source_dir"
cargo build -p tts-normalize-wasm --profile wasm --target wasm32-unknown-unknown --locked
cp target/wasm32-unknown-unknown/wasm/tts_normalize_wasm.wasm "$here/tts_normalize.wasm"
printf 'Built normalizer from %s; source retained at %s\n' "$revision" "$source_dir"
