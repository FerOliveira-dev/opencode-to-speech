import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { importBuild } from "./helpers/build-module.mjs"

const source = new URL("../src/local-model-install.ts", import.meta.url)
const { createLocalModelInstaller } = await importBuild(
  { entryPoints: [fileURLToPath(source)] },
  (code) => code.replaceAll("import.meta.url", JSON.stringify(source.href)),
)

function fixture(t, platform = "darwin", arch = "arm64") {
  const calls = []
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.kill = signal => { calls.push({ signal }); return true }
  const manager = createLocalModelInstaller({
    platform, arch,
    status: () => ({ supported: true, libraReady: false, whisperReady: false, nemotronReady: false }),
    spawn: (...args) => { calls.push(args); return child },
  })
  t.after(() => manager.dispose())
  return { calls, child, manager }
}

test("model installation only invokes the installed checkout with a fixed component and safe environment", t => {
  const { manager, calls, child } = fixture(t)
  const key = "VOICE_INSTALL_TEST_SECRET"
  process.env[key] = "never-forward"
  t.after(() => delete process.env[key])
  const previousRuntime = process.env.XDG_RUNTIME_DIR
  process.env.XDG_RUNTIME_DIR = "/run/user/audio-session"
  t.after(() => {
    if (previousRuntime === undefined) delete process.env.XDG_RUNTIME_DIR
    else process.env.XDG_RUNTIME_DIR = previousRuntime
  })
  assert.equal(manager.start("nemotron").job.phase, "running")
  const [program, args, options] = calls[0]
  assert.equal(program, "/bin/sh")
  assert.equal(args[0], fileURLToPath(new URL("../setup.sh", import.meta.url)))
  assert.deepEqual(args.slice(1), ["--installed", "--component", "nemotron", "--confirm"])
  assert.equal(options.env[key], undefined)
  assert.equal(options.env.NODE_OPTIONS, undefined)
  assert.equal(options.env.GH_TOKEN, undefined)
  assert.equal(options.env.XDG_RUNTIME_DIR, "/run/user/audio-session")
  assert.equal(options.shell, undefined)
  assert.deepEqual(options.stdio, ["ignore", "pipe", "pipe"])
  assert.equal(options.detached, true)
  assert.throws(() => manager.start("libra"), /andamento/)
  child.emit("close", 0)
  assert.equal(manager.snapshot().job.phase, "completed")
})

test("progress and diagnostic output stay bounded, including partial lines", t => {
  const { manager, child } = fixture(t)
  manager.start("whisper")
  child.stdout.emit("data", Buffer.from("Baixando modelo: 50.0% — 100 MiB\n"))
  assert.match(manager.snapshot().job.message, /50\.0%/)
  child.stderr.emit("data", "\u001b[31m" + "x".repeat(50_000))
  assert.ok(manager.snapshot().job.details.length <= 4000)
  assert.ok(!manager.snapshot().job.details.includes("\u001b"))
  child.stderr.emit("data", "\nFalha de checksum\n")
  child.emit("close", 1)
  assert.equal(manager.snapshot().job.phase, "failed")
  assert.match(manager.snapshot().job.message, /checksum/)
  manager.start("whisper")
  assert.equal(manager.snapshot().job.details, "")
  child.emit("close", 0)
})

test("Linux supports Nemotron and invalid components never launch a process", t => {
  const { manager, calls } = fixture(t, "linux", "x64")
  for (const value of ["../libra", "libra;echo unsafe", "", undefined]) {
    assert.throws(() => manager.start(value))
  }
  assert.equal(calls.length, 0)
  assert.equal(manager.snapshot().nemotronSupported, true)
  assert.equal(manager.start("nemotron").job.phase, "running")
  const unsupported = fixture(t, "win32", "x64")
  assert.throws(() => unsupported.manager.start("whisper"), /não suportada/)
  assert.equal(unsupported.calls.length, 0)
})

test("cancel waits for process exit before allowing another installation", t => {
  const { manager, calls, child } = fixture(t)
  manager.start("libra")
  assert.equal(manager.cancel().job.phase, "cancelling")
  assert.deepEqual(calls.at(-1), { signal: "SIGTERM" })
  assert.throws(() => manager.start("whisper"), /andamento/)
  child.emit("close", null)
  assert.equal(manager.snapshot().job.phase, "cancelled")
  assert.equal(manager.start("whisper").job.phase, "running")
  child.emit("close", 0)
})

test("spawn errors remain visible and plugin disposal terminates its installer", t => {
  const { manager, child, calls } = fixture(t)
  manager.start("whisper")
  child.emit("error", new Error("processo indisponível"))
  child.emit("close", -1)
  assert.equal(manager.snapshot().job.phase, "failed")
  assert.equal(manager.snapshot().job.message, "processo indisponível")
  manager.start("libra")
  manager.dispose()
  assert.deepEqual(calls.at(-1), { signal: "SIGKILL" })
  assert.throws(() => manager.start("whisper"), /encerrado/)
})
