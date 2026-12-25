import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { installedSttProvider, setupStatus, setupSupported } from "../src/local-setup.ts"

const REQUIRED = [
  "libra-tts/.venv/bin/python",
  "libra-tts/source/libra_tts/api.py",
  "libra-tts/model/config.json",
  "libra-tts/model/tokenizer.json",
  "libra-tts/model/model.safetensors",
  "libra-tts/model/codec.safetensors",
  "libra-tts/model/frontend/en_lexicon.tsv",
  "libra-tts/model/frontend/en_acronyms.txt",
  "libra-tts/model/frontend/zh_rare_tokens.json",
  "whisper-cpp/bin/whisper-server",
  "whisper-cpp/ggml-large-v3-turbo-q5_0.bin",
]

test("supported platforms are restricted to Apple Silicon and Linux NVIDIA architectures", () => {
  assert.equal(setupSupported("darwin", "arm64"), true)
  assert.equal(setupSupported("linux", "x64"), true)
  assert.equal(setupSupported("linux", "arm64"), false)
  assert.equal(setupSupported("darwin", "x64"), false)
  assert.equal(setupSupported("win32", "x64"), false)
  assert.equal(setupSupported("linux", "ia32"), false)
})

test("setup status only marks models ready when every required local file is non-empty", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-setup-status-"))
  try {
    assert.equal(setupStatus(root).libraReady, false)
    assert.equal(setupStatus(root).whisperReady, false)
    for (const relative of REQUIRED) {
      const file = join(root, relative)
      mkdirSync(join(file, ".."), { recursive: true })
      writeFileSync(file, "ready")
    }
    assert.equal(setupStatus(root).libraReady, true)
    assert.equal(setupStatus(root).whisperReady, true)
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
    const readyMetadata = {
      cuda,
      runtime: "transformers",
      model: "nemotron-3.5-asr-streaming-0.6b",
    }
    writeFileSync(capture, JSON.stringify(readyMetadata))
    const modelFiles = ["config.json", "generation_config.json", "processor_config.json",
      "tokenizer.json", "tokenizer_config.json", "model.safetensors"]
    const requiredFiles = [
      ...modelFiles.map(name => join(model, name)),
    ]
    for (const file of [join(root, "nemotron/.venv/bin/python"), ...requiredFiles]) {
      mkdirSync(join(file, ".."), { recursive: true })
      writeFileSync(file, "fixture")
    }
    assert.equal(setupStatus(root).nemotronReady, true)
    const emptyFile = join(model, modelFiles[modelFiles.length - 1])
    writeFileSync(emptyFile, "")
    assert.equal(setupStatus(root).nemotronReady, false)
    writeFileSync(emptyFile, "fixture")
    assert.equal(setupStatus(root).nemotronReady, true)
    if (cuda) {
      writeFileSync(capture, JSON.stringify({ cuda: false }))
      assert.equal(setupStatus(root).nemotronReady, false)
      writeFileSync(capture, "invalid")
      assert.equal(setupStatus(root).nemotronReady, false)
      writeFileSync(capture, JSON.stringify(readyMetadata))
      assert.equal(setupStatus(root).nemotronReady, true)
    }
    assert.equal(setupStatus(root).whisperReady, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("installed selection is isolated, validated and never enables Nemotron on unsupported hosts", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-stt-selection-"))
  try {
    assert.equal(installedSttProvider(root), "whisper")
    for (const content of ["invalid json", '{"provider":"remote"}', '{"provider":"whisper"}']) {
      writeFileSync(join(root, "stt.json"), content)
      assert.equal(installedSttProvider(root), "whisper")
    }
    writeFileSync(join(root, "stt.json"), '{"provider":"nemotron"}')
    assert.equal(installedSttProvider(root), setupSupported(process.platform, process.arch) ? "nemotron" : "whisper")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("setup rejects invalid STT choices before provisioning runtimes", () => {
  for (const args of [["--stt"], ["--stt", "unknown"]]) {
    const result = spawnSync("sh", ["setup.sh", ...args], { encoding: "utf8" })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /--stt exige whisper ou nemotron/)
  }
})

const realPython = spawnSync(process.env.TEST_PYTHON || "python3", ["-c", "import sys; print(sys.executable)"], { encoding: "utf8" }).stdout.trim()

test("setup asks which dictation to install, recommending Nemotron and keeping Whisper as stable", () => {
  const source = readFileSync("setup.sh", "utf8").split("\nMODE=")[0]
  const root = mkdtempSync(join(tmpdir(), "voice-stt-prompt-"))
  const run = (inputFile, variables) => spawnSync("sh", ["-s"], {
    encoding: "utf8",
    input: `${source}
HOME_DIR=${JSON.stringify(root)}
PYTHON_BIN=${JSON.stringify(realPython)}
${variables}
choose_stt ${JSON.stringify(inputFile)} /dev/null
printf 'STT=%s\\n' "$STT"
`,
  })
  try {
    let index = 0
    for (const [input, expected] of [["\n", "nemotron"], ["1\n", "nemotron"], ["nemotron\n", "nemotron"], ["2\n", "whisper"], ["whisper\n", "whisper"]]) {
      const choice = join(root, `choice-${index++}`)
      writeFileSync(choice, input)
      const result = run(choice, 'COMPONENT=all\nNODE_PLATFORM=darwin-arm64\nSTT=""')
      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, /Nemotron \(recommended\)/)
      assert.match(result.stdout, /Whisper \(stable\)/)
      assert.match(result.stdout, /Sem resposta em 30 s, usa Nemotron/)
      assert.ok(result.stdout.includes(`STT=${expected}`), result.stdout)
    }

    const invalidChoice = join(root, "invalid-choice")
    writeFileSync(invalidChoice, "3\n")
    const invalid = run(invalidChoice, 'COMPONENT=all\nNODE_PLATFORM=linux-x64\nSTT=""')
    assert.notEqual(invalid.status, 0)
    assert.match(invalid.stderr, /opção inválida/)

    const explicit = run(join(root, "missing-tty"), 'COMPONENT=all\nNODE_PLATFORM=darwin-arm64\nSTT="nemotron"')
    assert.equal(explicit.status, 0, explicit.stderr)
    assert.match(explicit.stdout, /STT=nemotron/)
    assert.doesNotMatch(explicit.stdout, /Escolha o ditado/)

    const noTerminal = run(join(root, "missing-tty"), 'COMPONENT=all\nNODE_PLATFORM=linux-x64\nSTT=""')
    assert.equal(noTerminal.status, 0, noTerminal.stderr)
    assert.match(noTerminal.stdout, /Sem terminal interativo; usando Whisper \(stable\)/)
    assert.match(noTerminal.stdout, /STT=whisper/)

    const unsupported = run(join(root, "missing-tty"), 'COMPONENT=all\nNODE_PLATFORM=linux-arm64\nSTT=""')
    assert.equal(unsupported.status, 0, unsupported.stderr)
    assert.match(unsupported.stdout, /Nemotron não é suportado nesta plataforma; usando Whisper \(stable\)/)
    assert.match(unsupported.stdout, /STT=whisper/)

    const singleComponent = run(join(root, "missing-tty"), 'COMPONENT=whisper\nNODE_PLATFORM=darwin-arm64\nSTT=""')
    assert.equal(singleComponent.status, 0, singleComponent.stderr)
    assert.match(singleComponent.stdout, /STT=\n/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("setup choice times out and selects Nemotron instead of hanging", () => {
  const source = readFileSync("setup.sh", "utf8").split("\nMODE=")[0]
  const root = mkdtempSync(join(tmpdir(), "voice-stt-timeout-"))
  const script = join(root, "choice-timeout.sh")
  const fifo = join(root, "choice.fifo")
  writeFileSync(script, `${source}
HOME_DIR=${JSON.stringify(root)}
PYTHON_BIN=${JSON.stringify(realPython)}
COMPONENT=all
NODE_PLATFORM=linux-x64
STT=""
VOICE_SETUP_CHOICE_TIMEOUT=1
mkfifo ${JSON.stringify(fifo)}
exec 3<>${JSON.stringify(fifo)}
choose_stt ${JSON.stringify(fifo)} /dev/null
printf 'STT=%s\\n' "$STT"
`)
  try {
    const result = spawnSync("sh", [script], { encoding: "utf8" })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /Tempo esgotado sem resposta; usando Nemotron \(recommended\)/)
    assert.ok(result.stdout.includes("STT=nemotron"), result.stdout)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test("voice-setup help explains the explicit all-model setup command", () => {
  const result = spawnSync(process.execPath, ["tools/voice-setup-cli/bin/voice-setup.js", "--help"], { encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /\.\/setup/)
  assert.match(result.stdout, /selected dictation model/)
  assert.match(result.stdout, /--stt whisper\|nemotron/)
  assert.match(result.stdout, /Nemotron \(recommended, streaming\)/)
  assert.match(result.stdout, /Whisper \(stable, recorded audio\)/)
})

test("root setup help documents the one-command bootstrap", () => {
  const result = spawnSync("sh", ["./setup.sh", "--help"], { encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /opencode plugin add/)
  assert.match(result.stdout, /setup\.sh/)
  assert.match(result.stdout, /--bootstrap-only/)
  assert.match(result.stdout, /Nemotron \(recommended, streaming contínuo\)/)
  assert.match(result.stdout, /Whisper \(stable, áudio gravado\)/)
})

test("setup selects branches by OpenCode version without requiring a 2.0 tag", () => {
  const source = readFileSync("setup.sh", "utf8").split("\nMODE=")[0]
  const revision = "a".repeat(40)
  for (const [version, branch] of [["2.0", "2.0"], ["2.5", "2.0"], ["2.6", "main"], ["3.0", "main"]]) {
    for (const explicit of [false, true]) {
      const result = spawnSync("sh", ["-s"], {
        encoding: "utf8",
        input: `${source}
OPENCODE_VERSION_ARG="${explicit ? version : ""}"
mock_opencode() { printf '%s\\n' '${version}'; }
OPENCODE_BIN=mock_opencode
clean_env() {
  [ "$1" = git ] && [ "$2" = ls-remote ] || exit 90
  [ "$4" = "refs/heads/${branch}" ] || exit 91
  printf '%s\\t%s\\n' '${revision}' "$4"
}
resolve_plugin_revision
[ "$PLUGIN_SPEC" = "$PLUGIN_BASE#${branch}" ] || exit 92
[ "$EXPECTED_REVISION" = "${revision}" ] || exit 93
`,
      })
      assert.equal(result.status, 0, `${version}, explicit=${explicit}: ${result.stdout}${result.stderr}`)
    }
  }
})

test("root setup explicitly uses system certificates when installing Python", () => {
  const setup = readFileSync(new URL("../setup.sh", import.meta.url), "utf8")
  assert.ok(setup.includes('"$UV_BIN" --system-certs python install "$PYTHON_VERSION"'))
})

test("OpenCode package ships its setup files without a Git preparation build script", () => {
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
  assert.ok(packageJson.files.includes("setup.sh"))
  assert.ok(packageJson.files.includes("tools/voice-setup-cli/install.py"))
  assert.ok(packageJson.files.includes("tools/nemotron-local/*.wav"))
  assert.ok(existsSync(new URL("../tools/nemotron-local/validation.wav", import.meta.url)))
  assert.equal(packageJson.exports["./gui-experimental"], "./gui/plugin.toml")
  assert.ok(existsSync(new URL("../gui/plugin.toml", import.meta.url)))
  assert.equal(packageJson.scripts.build, undefined)
  assert.equal(typeof packageJson.scripts["build:gui"], "string")
  assert.equal(packageJson.scripts["build:dist"], undefined)
})

const REVISION = "b".repeat(40)
const SPEC = "github:FerOliveira-dev/opencode-to-speech#main"

function runtimeFixture(root) {
  const runtime = join(root, "runtime with spaces")
  const bin = join(root, "bin")
  mkdirSync(bin)
  mkdirSync(join(runtime, "bin"), { recursive: true })
  mkdirSync(join(runtime, "node-v22.22.3/bin"), { recursive: true })
  const events = join(root, "events.jsonl")
  writeFileSync(join(runtime, "node-v22.22.3/bin/node"), '#!/bin/sh\necho v22.22.3\n', { mode: 0o755 })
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
  return { runtime, bin, events, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, VOICE_SETUP_RUNTIME_DIR: runtime } }
}

for (const linked of [false, true]) {
  test(`full public entrypoint reaches corrected cached setup and isolated Python installer${linked ? " through a directory symlink" : ""}`, (t) => {
    const temporaryRoot = mkdtempSync(join(tmpdir(), "voice-public-full-"))
    let root = temporaryRoot
    try {
      if (linked) {
        const physical = join(temporaryRoot, "physical")
        mkdirSync(physical)
        root = join(temporaryRoot, "logical")
        try {
          symlinkSync(realpathSync(physical), root, "dir")
        } catch (error) {
          if (!["EPERM", "EACCES", "ENOSYS", "ENOTSUP"].includes(error.code)) throw error
          t.skip(`Directory symlinks are unavailable: ${error.code}`)
          return
        }
      }
      const { env, bin, events, runtime } = runtimeFixture(root)
      const cache = join(root, "cache")
      const old = cachedPackage(cache, "branch", "100", SPEC, "a".repeat(40), false)
      const staged = cachedPackage(join(root, "staging"), "branch", "200", SPEC, REVISION)
      const pkg = join(cache, "npm/branch/200/node_modules/opencode-to-speech")
      writeFileSync(join(staged, "setup.sh"), readFileSync(new URL("../setup.sh", import.meta.url)))
      writeFileSync(join(bin, "git"), `#!/bin/sh\nprintf '${REVISION}\\trefs/heads/main\\n'\n`, { mode: 0o755 })
      writeFileSync(join(bin, "opencode"), `#!/bin/sh
case "$1 $2" in
  'plugin add') printf 'installed and added\\n'; exit 0 ;;
  'plugin update') cp -R ${JSON.stringify(join(staged, "../.."))} ${JSON.stringify(join(cache, "npm/branch/200"))} ;;
  'plugin remove') exit 0 ;;
  'debug paths') printf 'cache %s\\n' ${JSON.stringify(cache)} ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 })
      const destination = join(root, "isolated models")
      const result = spawnSync("sh", ["-s", "--", "--destination", destination, "--stt", "whisper"], {
        input: readFileSync(new URL("../setup.sh", import.meta.url)),
        encoding: "utf8", env, cwd: root,
      })
      assert.equal(result.status, 0, result.stderr)
      const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
      assert.equal(calls.length, 2)
      assert.equal(calls[0].args.at(-1), "truststore==0.10.5")
      const expectedInstaller = join(pkg, "tools/voice-setup-cli/install.py")
      // setup.sh uses pwd -P; the fixture may be reached through a symlink.
      if (linked) assert.notEqual(calls[1].args[0], expectedInstaller)
      assert.equal(realpathSync(calls[1].args[0]), realpathSync(expectedInstaller))
      assert.deepEqual(calls[1].args.slice(1), ["all", "--confirm", "--stt", "whisper", "--destination", destination])
      assert.equal(calls[1].env.TMPDIR, join(runtime, "tmp"))
      assert.ok(existsSync(join(runtime, "installer-py3.12.12-truststore-0.10.5/bin/python")))
      assert.ok(existsSync(join(old, "setup.sh")))
      assert.match(result.stdout, new RegExp(`Executando revisão ${REVISION}`))
    } finally {
      rmSync(temporaryRoot, { recursive: true, force: true })
    }
  })
}

test("the installed Apple Silicon setup forwards explicit Nemotron selection to the installer", () => {
  const root = mkdtempSync(join(tmpdir(), "voice-nemotron-selection-"))
  try {
    const { env, bin, events } = runtimeFixture(root)
    writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 1 ;; esac\n', { mode: 0o755 })
    const result = spawnSync("sh", ["setup.sh", "--installed", "--stt", "nemotron", "--destination", join(root, "models")], { encoding: "utf8", env })
    assert.equal(result.status, 0, result.stderr)
    const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
    assert.deepEqual(calls[1].args.slice(1), ["all", "--confirm", "--stt", "nemotron", "--destination", join(root, "models")])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

for (const component of ["libra", "whisper", "nemotron"]) {
  test(`model actions install only ${component}, without prompting or installing both components`, () => {
    const root = mkdtempSync(join(tmpdir(), "voice-single-model-"))
    try {
      const { env, bin, events } = runtimeFixture(root)
      writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 1 ;; esac\n', { mode: 0o755 })
      const destination = join(root, "models")
      const result = spawnSync("sh", ["setup.sh", "--installed", "--component", component, "--destination", destination], { encoding: "utf8", env })
      assert.equal(result.status, 0, result.stderr)
      const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
      assert.deepEqual(calls[1].args.slice(1), [component, "--confirm", "--destination", destination])
      assert.ok(!result.stdout.includes("Escolha o ditado"))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}

test("truststore bootstrap failure stops before running Python installer", () => {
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

function cachedPackage(cache, bucket, generation, spec, revision, protocol = true) {
  const root = join(cache, "npm", bucket, generation)
  const name = spec.includes("opencode-plugin-voice") ? "opencode-plugin-voice" : "opencode-to-speech"
  const pkg = join(root, "node_modules", name)
  mkdirSync(join(pkg, "tools/voice-setup-cli"), { recursive: true })
  writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies: { [name]: spec } }))
  writeFileSync(join(root, "package-lock.json"), JSON.stringify({ packages: { [`node_modules/${name}`]: { resolved: `git+https://github.com/FerOliveira-dev/${name}.git#${revision}` } } }))
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name }))
  writeFileSync(join(pkg, "tools/voice-setup-cli/install.py"), "# fixture")
  writeFileSync(join(pkg, "setup.sh"), `#!/bin/sh\n${protocol ? 'SETUP_PROTOCOL="3"\n' : ''}printf 'HANDOFF %s\\n' "$0" "$@"\n`)
  return pkg
}

for (const scenario of ["updated", "hidden-lock", "malformed-lock", "stale", "wrong-lock", "missing-protocol", "update-fails", "not-configured", "not-configured-stale", "cleanup-fails", "rejected"]) {
  test(`public piped bootstrap proves revision before cache handoff: ${scenario}`, () => {
    const root = mkdtempSync(join(tmpdir(), "voice-bootstrap-"))
    try {
      const { bin, env } = runtimeFixture(root)
      const cache = join(root, "cache with spaces")
      const log = join(root, "calls")
      writeFileSync(join(bin, "opencode"), `#!/bin/sh
if [ "$1" = "--version" ]; then printf '2.6.6\\n'; exit 0; fi
printf '%s %s' "$1" "$2" >> "$MOCK_LOG"
if [ -n "$3" ]; then printf ' %s' "$3" >> "$MOCK_LOG"; fi
printf '\\n' >> "$MOCK_LOG"
case "$1 $2" in
  'plugin add') printf 'installed and added\\n'; exit 0 ;;
  'plugin update')
    case ${JSON.stringify(scenario)} in
      update-fails) exit 1 ;;
      not-configured|not-configured-stale)
        printf 'Error: Plugin is not configured: %s\\n' "$3" >&2
        exit 1 ;;
      *) exit 0 ;;
    esac ;;
  'plugin remove')
    if ${scenario === "cleanup-fails" ? 'true' : 'false'}; then exit 1; fi
    case "$3" in
      *opencode-plugin-voice*) printf 'Plugin "%s" is not configured\\n' "$3" ;;
      *) printf 'Plugin "%s" removed\\n' "$3" ;;
    esac
    exit 0 ;;
  'debug paths') printf 'cache       %s\\n' "$MOCK_CACHE" ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 })
      writeFileSync(join(bin, "git"), `#!/bin/sh\nprintf '${REVISION}\\trefs/heads/main\\n'\n`, { mode: 0o755 })
      const old = cachedPackage(cache, "branch", "100", SPEC, "a".repeat(40), false)
      cachedPackage(cache, "floating", "999", "github:FerOliveira-dev/opencode-to-speech", REVISION)
      cachedPackage(cache, "pinned", "999", `github:FerOliveira-dev/opencode-to-speech#${"a".repeat(40)}`, "a".repeat(40))
      cachedPackage(cache, "legacy", "999", "github:FerOliveira-dev/opencode-plugin-voice", "a".repeat(40))
      cachedPackage(cache, "other", "999", "github:other/opencode-to-speech", REVISION)
      let newest
      if (!["stale", "not-configured-stale"].includes(scenario)) {
        newest = cachedPackage(cache, "branch", "200", SPEC, scenario === "wrong-lock" ? "c".repeat(40) : REVISION, scenario !== "missing-protocol")
      }
      if (["hidden-lock", "malformed-lock"].includes(scenario)) {
        const lock = join(newest, "../../package-lock.json")
        writeFileSync(join(newest, "../.package-lock.json"), readFileSync(lock))
        if (scenario === "hidden-lock") rmSync(lock)
        else writeFileSync(lock, "invalid JSON")
      }
      if (scenario === "rejected") {
        cachedPackage(cache, "branch", "300", SPEC, "c".repeat(40))
        writeFileSync(join(cache, "npm/branch/300.rejected"), "")
      }
      const result = spawnSync("sh", ["-s", "--", "--bootstrap-only", "--destination", join(root, "models isolated")], {
        input: readFileSync(new URL("../setup.sh", import.meta.url)),
        encoding: "utf8",
        cwd: root,
        env: { ...env, MOCK_CACHE: cache, MOCK_LOG: log },
      })
      assert.ok(existsSync(log), result.stderr)
      const calls = readFileSync(log, "utf8").trim().split("\n")
      assert.equal(calls[0], `plugin add ${SPEC}`)
      assert.equal(calls[1], `plugin update ${SPEC}`)
      if (!["updated", "hidden-lock", "malformed-lock", "rejected", "not-configured"].includes(scenario)) {
        assert.notEqual(result.status, 0)
        assert.doesNotMatch(result.stdout, /HANDOFF/)
        if (scenario === "not-configured-stale") assert.match(result.stderr, /reinicie-o e execute o setup novamente/)
      } else {
        assert.equal(calls[2], "debug paths")
        assert.deepEqual(calls.slice(3).sort(), [
          "plugin remove github:FerOliveira-dev/opencode-to-speech",
          "plugin remove github:FerOliveira-dev/opencode-to-speech#aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "plugin remove github:FerOliveira-dev/opencode-plugin-voice",
        ].sort())
        assert.equal(result.status, 0, result.stderr)
        assert.doesNotMatch(result.stdout, /is not configured/)
        if (scenario === "not-configured") assert.match(result.stdout, /ainda não reconheceu o plugin adicionado/)
        assert.ok(result.stdout.includes(`HANDOFF ${newest}/setup.sh`), result.stdout)
        assert.match(result.stdout, /HANDOFF --installed-bootstrap-only/)
        assert.ok(result.stdout.includes(`HANDOFF ${join(root, "models isolated")}`))
        assert.ok(result.stdout.includes(`Executando revisão ${REVISION}`))
      }
      assert.ok(existsSync(join(old, "setup.sh")), "old cached files must be preserved")
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
}

for (const entrypoint of ["shell", "javascript"]) {
  test(`${entrypoint} entrypoint bootstraps truststore independently and forwards only authorized network settings`, () => {
    const root = mkdtempSync(join(tmpdir(), "voice-entrypoint-"))
    try {
      const { runtime, env, events } = runtimeFixture(root)
      const destination = join(root, "models with spaces")
      const command = entrypoint === "shell" ? "sh" : process.execPath
      const args = entrypoint === "shell" ? ["setup.sh", "--installed"] : ["tools/voice-setup-cli/bin/voice-setup.js"]
      const result = spawnSync(command, [...args, "--stt", "whisper", "--destination", destination], {
        encoding: "utf8",
        env: { ...env, XDG_RUNTIME_DIR: "/run/user/audio-session", SSL_CERT_FILE: "/authorized/ca.pem", SSL_CERT_DIR: "/authorized/certs", HTTPS_PROXY: "http://proxy.test:3128", NO_PROXY: "localhost", SECRET_TOKEN: "private", PIP_TRUSTED_HOST: "unsafe.test" },
      })
      assert.equal(result.status, 0, result.stderr)
      const calls = readFileSync(events, "utf8").trim().split("\n").map(JSON.parse)
      assert.deepEqual(calls[0].args, ["--system-certs", "pip", "install", "--python", join(runtime, "installer-py3.12.12-truststore-0.10.5/bin/python"), "truststore==0.10.5"])
      assert.deepEqual(calls[1].args.slice(1), ["all", "--confirm", "--stt", "whisper", "--destination", destination])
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
