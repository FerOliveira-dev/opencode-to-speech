import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "../helpers/build-module.mjs"
import { interfaceI18n } from "../helpers/i18n.mjs"
import { readFileSync } from "node:fs"

const prepared = await prepareCommonJs({ entryPoints: ["src/ui/reading/player.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })
const flush = () => new Promise(setImmediate)

test("the shipped desktop manifest declares the supervised PCM process capability", () => {
  const manifest = readFileSync(new URL("../../gui/plugin.toml", import.meta.url), "utf8")
  assert.match(manifest, /^capabilities\s*=\s*\[[^\]\n]*"process"[^\]\n]*\]/m)
})

function fixture(platform = "darwin") {
  const module = { exports: prepared.run({
    require: () => ({}), AbortController,
    task: { spawn: (fn) => fn(), wait: () => new Promise(() => {}) },
  }) }
  const calls = []
  const errors = []
  let endPlayback
  let notify
  const rt = {
    settings: { tts: { volume: 90 } }, refresh() {},
    i18n: interfaceI18n("en"),
    toastError: (message) => errors.push(message),
    rpc: async (method, input, opts) => {
      calls.push({ method, input, opts })
      if (method === "openReplyStream") return { streamID: "stream", streamURL: "http://127.0.0.1/voice?token=test" }
      if (method === "closeReplyStream") return {}
      if (method === "playbackRuntime") return { platform, program: "/python",
        script: platform === "linux" ? "/play-linux.py" : "/play-stream.py" }
      throw new Error(`Unexpected buffered RPC: ${method}`)
    },
    S: { Process: { Spawn: (spec) => {
      calls.push({ method: "spawn-pcm", spec })
      const done = new Promise(resolve => { endPlayback = resolve })
      return {
        Output: { Connect(fn) { notify = fn; return { Disconnect() {} } } },
        WaitAsync: () => done,
        Write: (line) => { calls.push({ method: "control", input: JSON.parse(line) }); return true },
        Kill: () => endPlayback({ killed: true }),
      }
    } }, Audio: {
      PlayFileAsync: (url, options) => {
        if (platform === "darwin") throw new Error("Must not use a media URL player on macOS")
        calls.push({ method: "play-url", url, options })
        return new Promise(resolve => { endPlayback = resolve })
      },
      PlayBytesAsync: () => { throw new Error("Must not buffer an audio file in the GUI") },
      Stop: () => { calls.push({ method: "native-stop" }); endPlayback?.(false) },
      Pause: () => calls.push({ method: "native-pause" }),
      Resume: () => calls.push({ method: "native-resume" }),
    } },
  }
  return { player: module.exports.createPlayer(rt), calls, errors,
    start: () => notify("stdout", JSON.stringify({ event: "started" })),
    finish: (ok = true) => {
      if (platform === "windows") { endPlayback(ok); return }
      notify("stdout", JSON.stringify(ok ? { event: "completed" } : { event: "error", message: "Falha no streaming PCM" })); endPlayback({ code: ok ? 0 : 1 })
    },
  }
}

test("desktop starts PCM playback before synthesis completes without WAV buffering", async () => {
  const { player, calls, errors, start, finish } = fixture()
  const playing = player.play("Primeiro bloco.")
  await flush()
  const prepare = calls.find(call => call.method === "openReplyStream")
  assert.equal(prepare.input.container, undefined)
  assert.equal(prepare.input.content, "Primeiro bloco.")
  const spawn = calls.find(call => call.method === "spawn-pcm")
  assert.equal(spawn.spec.args[2], "0.9")
  assert.equal(spawn.spec.keepStdin, true)
  assert.equal(player.state.phase, "planning")
  start()
  assert.equal(player.state.phase, "speaking")
  finish()
  await playing
  assert.equal(calls.at(-1).method, "closeReplyStream")
  assert.equal(player.state.phase, "idle")
  assert.deepEqual(errors, [])
})

test("Linux uses the controllable helper so dictation can pause and resume read-aloud", async () => {
  const { player, calls, errors, start, finish } = fixture("linux")
  const playing = player.play("Primeiro bloco.")
  await flush()
  assert.equal(calls.find(call => call.method === "openReplyStream").input.container, "wav")
  const spawn = calls.find(call => call.method === "spawn-pcm")
  assert.equal(spawn.spec.args[0], "/play-linux.py")
  assert.equal(spawn.spec.args[2], "0.9")
  assert.ok(!calls.some(call => call.method === "play-url"))
  start()
  assert.equal(player.state.phase, "speaking")
  player.hold(true)
  assert.deepEqual(calls.filter(call => call.method === "control").at(-1).input, { command: "pause" })
  player.hold(false)
  assert.deepEqual(calls.filter(call => call.method === "control").at(-1).input, { command: "resume" })
  finish()
  await playing
  assert.equal(player.state.phase, "idle")
  assert.deepEqual(errors, [])
})

test("Linux stop releases helper playback and cancels its server stream", async () => {
  const { player, calls, errors } = fixture("linux")
  const playing = player.play("Um bloco.")
  await flush()
  player.stop()
  await playing
  assert.ok(calls.some(call => call.method === "control" && call.input.command === "stop"))
  assert.equal(calls.filter(call => call.method === "closeReplyStream").length, 1)
  assert.ok(calls.some(call => call.method === "spawn-pcm" && call.spec.args[0] === "/play-linux.py"))
  assert.deepEqual(errors, [])
})

test("Linux native streaming failure stays visible without PCM fallback", async () => {
  const { player, calls, errors, finish } = fixture("linux")
  const playing = player.play("Um bloco.")
  await flush()
  finish(false)
  await playing
  assert.equal(player.state.phase, "error")
  assert.match(errors[0], /Falha no streaming PCM/)
  assert.equal(calls.filter(call => call.method === "spawn-pcm").length, 1)
})

test("stop cancels the native stream and releases its server request", async () => {
  const { player, calls, errors } = fixture()
  const playing = player.play("Um bloco que será interrompido.")
  await flush()
  player.stop()
  await playing
  assert.equal(player.state.phase, "idle")
  assert.equal(calls.filter((call) => call.method === "closeReplyStream").length, 1)
  assert.deepEqual(errors, [])
})

test("a native streaming failure is visible and does not silently replay buffered audio", async () => {
  const { player, calls, errors, finish } = fixture()
  const playing = player.play("Um bloco.")
  await flush()
  finish(false)
  await playing
  assert.equal(calls.filter((call) => call.method === "spawn-pcm").length, 1)
  assert.equal(player.state.phase, "error")
  assert.match(errors[0], /streaming/)
})

test("pause, resume and dictation hold control the same streaming process", async () => {
  const { player, calls, start, finish } = fixture()
  const playing = player.play("Um bloco.")
  await flush()
  start()
  player.togglePause()
  player.hold(true)
  player.hold(false)
  assert.equal(calls.at(-1).input.command, "pause")
  player.togglePause()
  assert.equal(calls.at(-1).input.command, "resume")
  finish()
  await playing
})

test("reading RPCs target the session's own server, not the window's tab", async () => {
  const { player, calls, errors } = fixture()
  const playing = player.play("Um bloco local.", { messageID: "m1", sessionKey: "local|ses_abc" })
  await flush()
  // Options are built inside the player's VM realm; compare as plain records.
  assert.deepEqual({ ...calls.find(call => call.method === "playbackRuntime").opts }, { server: "local" })
  assert.deepEqual({ ...calls.find(call => call.method === "openReplyStream").opts }, { server: "local", timeout: 20 })
  player.stop()
  await playing
  assert.deepEqual({ ...calls.filter(call => call.method === "closeReplyStream").at(-1).opts }, { server: "local" })
  assert.deepEqual(errors, [])
})

test("a reading bound to a remote session keeps its server in the call options", async () => {
  const { player, calls } = fixture()
  const playing = player.play("Um bloco remoto.", { messageID: "m2", sessionKey: "http://dev.example:4096|ses_xyz" })
  await flush()
  assert.deepEqual({ ...calls.find(call => call.method === "openReplyStream").opts }, { server: "http://dev.example:4096", timeout: 20 })
  player.stop()
  await playing
})

test("dictation hold during synthesis preparation pauses PCM output before its first samples", async () => {
  const { player, calls, finish } = fixture()
  const playing = player.play("Um bloco.")
  await flush()
  assert.equal(player.state.phase, "planning")
  player.hold(true)
  assert.equal(calls.at(-1).input.command, "pause")
  player.hold(false)
  assert.equal(calls.at(-1).input.command, "resume")
  finish()
  await playing
})
