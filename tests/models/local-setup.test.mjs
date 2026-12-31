import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { setupStatus, setupSupported } from "../../src/models/status.ts"

const realPython = spawnSync(process.env.TEST_PYTHON || "python3", ["-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).stdout.trim()

test("supported platforms are restricted to Apple Silicon and Linux x64", () => {
  assert.equal(setupSupported("darwin", "arm64"), true)
  assert.equal(setupSupported("linux", "x64"), true)
  assert.equal(setupSupported("linux", "arm64"), false)
  assert.equal(setupSupported("darwin", "x64"), false)
  assert.equal(setupSupported("win32", "x64"), false)
  assert.equal(setupSupported("linux", "ia32"), false)
})

test("setup status only marks Libra ready when every required local file is non-empty", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-setup-status-"))
  try {
    assert.equal(setupStatus(root).libraReady, false)
    const required = [
      "libra-tts/.venv/bin/python",
      "libra-tts/source/libra_tts/api.py",
      "libra-tts/model/config.json",
      "libra-tts/model/tokenizer.json",
      "libra-tts/model/model.safetensors",
      "libra-tts/model/codec.safetensors",
      "libra-tts/model/frontend/en_lexicon.tsv",
      "libra-tts/model/frontend/en_acronyms.txt",
      "libra-tts/model/frontend/zh_rare_tokens.json",
    ]
    for (const relative of required) {
      const file = join(root, relative)
      mkdirSync(join(file, ".."), { recursive: true })
      writeFileSync(file, "ready")
    }
    assert.equal(setupStatus(root).libraReady, true)
    writeFileSync(join(root, "libra-tts/model/frontend/zh_rare_tokens.json"), "")
    assert.equal(setupStatus(root).libraReady, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("Nemotron setup status requires its isolated Python and the official checkpoint files", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-nemotron-status-"))
  try {
    const cuda = process.platform === "linux"
    const model = join(root, "nemotron", "nemotron-3.5-asr-streaming-0.6b")
    const capture = join(root, "nemotron/capture.json")
    assert.equal(setupStatus(root).nemotronReady, false)
    mkdirSync(join(capture, ".."), { recursive: true })
    const readyMetadata = { cuda, runtime: "transformers", model: "nemotron-3.5-asr-streaming-0.6b" }
    writeFileSync(capture, JSON.stringify(readyMetadata))
    const modelFiles = ["config.json", "generation_config.json", "processor_config.json",
      "tokenizer.json", "tokenizer_config.json", "model.safetensors"]
    for (const file of [join(root, "nemotron/.venv/bin/python"), ...modelFiles.map((name) => join(model, name))]) {
      mkdirSync(join(file, ".."), { recursive: true })
      writeFileSync(file, "fixture")
    }
    assert.equal(setupStatus(root).nemotronReady, true)
    const emptyFile = join(model, modelFiles.at(-1))
    writeFileSync(emptyFile, "")
    assert.equal(setupStatus(root).nemotronReady, false)
    writeFileSync(emptyFile, "fixture")
    if (cuda) {
      writeFileSync(capture, JSON.stringify({ cuda: false }))
      assert.equal(setupStatus(root).nemotronReady, false)
      writeFileSync(capture, "invalid")
      assert.equal(setupStatus(root).nemotronReady, false)
      writeFileSync(capture, JSON.stringify(readyMetadata))
    }
    assert.equal(setupStatus(root).nemotronReady, true)
    assert.equal("whisperReady" in setupStatus(root), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("setup rejects invalid component choices before provisioning runtimes", () => {
  for (const args of [["--component"], ["--component", "whisper"], ["--component", "unknown"]]) {
    const result = spawnSync("sh", ["setup.sh", ...args], { encoding: "utf8" })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /--component exige libra, nemotron ou all/)
  }
})

test("voice-setup help explains the local two-engine setup", () => {
  const result = spawnSync(process.execPath, ["tools/voice-setup-cli/bin/voice-setup.js", "--help"], { encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /--component libra\|nemotron\|all/)
  assert.match(result.stdout, /--bootstrap-only/)
  assert.match(result.stdout, /Libra TTS/)
  assert.match(result.stdout, /Nemotron/)
  assert.doesNotMatch(result.stdout, /whisper|--stt/i)
})

test("root setup help documents the local models and bootstrap", () => {
  const result = spawnSync("sh", ["./setup.sh", "--help"], { encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /--component libra\|nemotron\|all/)
  assert.match(result.stdout, /--bootstrap-only/)
  assert.match(result.stdout, /--destination/)
  assert.match(result.stdout, /Libra TTS/)
  assert.match(result.stdout, /Nemotron/)
  assert.doesNotMatch(result.stdout, /whisper|--stt/i)
})

test("root setup explicitly uses system certificates when installing Python", () => {
  const setup = readFileSync(new URL("../../setup.sh", import.meta.url), "utf8")
  assert.ok(setup.includes('"$UV_BIN" --system-certs python install "$PYTHON_VERSION"'))
})

test("OpenCode package ships its setup files without a Git preparation build script", () => {
  const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"))
  assert.ok(packageJson.files.includes("setup.sh"))
  assert.ok(packageJson.files.includes("tools/voice-setup-cli/install.py"))
  assert.ok(packageJson.files.includes("tools/nemotron-local/*.wav"))
  assert.ok(existsSync(new URL("../../tools/nemotron-local/validation.wav", import.meta.url)))
  assert.equal(packageJson.exports["./gui-experimental"], "./gui/plugin.toml")
  assert.ok(existsSync(new URL("../../gui/plugin.toml", import.meta.url)))
  assert.equal(packageJson.scripts.build, undefined)
  assert.equal(typeof packageJson.scripts["build:gui"], "string")
  assert.equal(packageJson.scripts["build:dist"], undefined)
})

function runtimeFixture(root) {
  const runtime = join(root, "runtime with spaces")
  const bin = join(root, "bin")
  mkdirSync(bin)
  mkdirSync(join(runtime, "bin"), { recursive: true })
  mkdirSync(join(runtime, "node-v22.22.3/bin"), { recursive: true })
  const events = join(root, "events.jsonl")
  writeFileSync(join(runtime, "node-v22.22.3/bin/node"), "#!/bin/sh\necho v22.22.3\n", { mode: 0o755 })
  writeFileSync(join(runtime, "bin/python3.12"), `#!${realPython}
import json, os, pathlib, shutil, sys
args = sys.argv[1:]
if args[0] == '-c':
    if 'platform.python_version' in args[1]: print('3.12.12')
elif args[:2] == ['-m', 'venv']:
    target = pathlib.Path(args[2]) / 'bin/python'
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(__file__, target)
    target.chmod(0o755)
elif args[0] == '-':
    sys.argv = sys.argv[1:]
    exec(compile(sys.stdin.read(), '<cache-selector>', 'exec'))
else:
    with open(${JSON.stringify(events)}, 'a') as log:
        log.write(json.dumps({'args': args, 'env': dict(os.environ)}) + '\\n')
`, { mode: 0o755 })
  writeFileSync(join(runtime, "bin/uv"), `#!${realPython}
import json, os, pathlib, sys
if sys.argv[1:] == ['--version']:
    print('uv 0.13.14')
else:
    if pathlib.Path(${JSON.stringify(join(root, "uv-failure"))}).exists(): sys.exit(7)
    with open(${JSON.stringify(events)}, 'a') as log:
        log.write(json.dumps({'args': sys.argv[1:], 'env': dict(os.environ)}) + '\\n')
`, { mode: 0o755 })
  writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Linux ;; -m) echo x86_64 ;; *) exit 1 ;; esac\n', { mode: 0o755 })
  return {
    runtime, bin, events,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, VOICE_SETUP_RUNTIME_DIR: runtime },
  }
}

test("piped remote setup installs the renamed package and forwards model selection", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-remote-setup-"))
  try {
    const { env, bin } = runtimeFixture(root)
    const cache = join(root, "cache with spaces")
    const pkg = join(cache, "npm/current/node_modules/opencode-to-speech")
    mkdirSync(pkg, { recursive: true })
    writeFileSync(join(pkg, "setup.sh"), '#!/bin/sh\nprintf "HANDOFF %s\\n" "$@"\n')
    const log = join(root, "commands.log")
    writeFileSync(join(bin, "git"), "#!/bin/sh\nexit 0\n", { mode: 0o755 })
    writeFileSync(join(bin, "opencode"), `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
case "$1 $2" in
  'plugin add'|'plugin update') exit 0 ;;
  'debug paths') printf 'cache %s\\n' ${JSON.stringify(cache)} ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 })
    const destination = join(root, "isolated models")
    const result = spawnSync("sh", ["-s", "--", "--component", "nemotron", "--destination", destination], {
      input: readFileSync(new URL("../../setup.sh", import.meta.url), "utf8"),
      encoding: "utf8", env, cwd: root,
    })
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), [
      "plugin add github:FerOliveira-dev/opencode-to-speech#main",
      "plugin update github:FerOliveira-dev/opencode-to-speech#main",
      "debug paths",
    ])
    assert.ok(result.stdout.includes("HANDOFF --installed"))
    assert.ok(result.stdout.includes(`HANDOFF ${destination}`))
    assert.ok(result.stdout.includes("HANDOFF --component\nHANDOFF nemotron"))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

for (const component of ["libra", "nemotron", "all"]) {
  test(`installed setup forwards --component ${component} to the local installer`, () => {
    const root = mkdtempSync(join(tmpdir(), "voice-installed-component-"))
    try {
      const { env, events } = runtimeFixture(root)
      const destination = join(root, "models with spaces")
      const result = spawnSync("sh", ["setup.sh", "--installed", "--component", component, "--destination", destination], {
        encoding: "utf8", env,
      })
      assert.equal(result.status, 0, result.stderr)
      const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
      assert.equal(calls.length, 2)
      assert.deepEqual(calls[0].args.slice(0, 4), ["--system-certs", "pip", "install", "--python"])
      assert.equal(calls[0].args.at(-1), "truststore==0.10.5")
      assert.equal(existsSync(calls[1].args[0]), true)
      assert.ok(calls[1].args[0].endsWith("tools/voice-setup-cli/install.py"))
      assert.deepEqual(calls[1].args.slice(1), [component, "--confirm", "--destination", destination])
      assert.equal(calls[1].env.TMPDIR, join(root, "runtime with spaces", "tmp"))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}

test("bootstrap-only installs the pinned runtime dependency without downloading models", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-bootstrap-only-"))
  try {
    const { env, events } = runtimeFixture(root)
    const result = spawnSync("sh", ["setup.sh", "--installed", "--bootstrap-only"], { encoding: "utf8", env })
    assert.equal(result.status, 0, result.stderr)
    const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].args.at(-1), "truststore==0.10.5")
    assert.match(result.stdout, /Nenhum modelo foi baixado/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("truststore bootstrap failure stops before running the Python installer", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-dependency-failure-"))
  try {
    const { env, events } = runtimeFixture(root)
    writeFileSync(join(root, "uv-failure"), "controlled failure")
    const result = spawnSync("sh", ["setup.sh", "--installed"], { encoding: "utf8", env })
    assert.notEqual(result.status, 0)
    assert.equal(existsSync(events), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

for (const entrypoint of ["shell", "javascript"]) {
  test(`${entrypoint} entrypoint bootstraps truststore and forwards only authorized network settings`, () => {
    const root = mkdtempSync(join(tmpdir(), "voice-entrypoint-"))
    try {
      const { runtime, env, events } = runtimeFixture(root)
      const destination = join(root, "models with spaces")
      const command = entrypoint === "shell" ? "sh" : process.execPath
      const args = entrypoint === "shell"
        ? ["setup.sh", "--installed", "--component", "libra"]
        : ["tools/voice-setup-cli/bin/voice-setup.js", "--component", "libra"]
      const result = spawnSync(command, [...args, "--destination", destination], {
        encoding: "utf8",
        env: {
          ...env,
          XDG_RUNTIME_DIR: "/run/user/audio-session",
          SSL_CERT_FILE: "/authorized/ca.pem",
          SSL_CERT_DIR: "/authorized/certs",
          HTTPS_PROXY: "http://proxy.test:3128",
          NO_PROXY: "localhost",
          SECRET_TOKEN: "private",
          PIP_TRUSTED_HOST: "unsafe.test",
        },
      })
      assert.equal(result.status, 0, result.stderr)
      const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
      assert.deepEqual(calls[1].args.slice(1), ["libra", "--confirm", "--destination", destination])
      for (const call of calls) {
        assert.equal(call.env.XDG_RUNTIME_DIR, "/run/user/audio-session")
        assert.equal(call.env.SSL_CERT_FILE, "/authorized/ca.pem")
        assert.equal(call.env.SSL_CERT_DIR, "/authorized/certs")
        assert.equal(call.env.HTTPS_PROXY, "http://proxy.test:3128")
        assert.equal(call.env.NO_PROXY, "localhost")
        assert.equal(call.env.SECRET_TOKEN, undefined)
        assert.equal(call.env.PIP_TRUSTED_HOST, undefined)
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}
