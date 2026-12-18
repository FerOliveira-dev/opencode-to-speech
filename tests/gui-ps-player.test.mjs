import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/player.ts"], bundle: true, platform: "node", format: "cjs",
  external: ["@opencode/plugin", "@opencode/ui"], write: false,
})
const flush = () => new Promise(setImmediate)

function fixture() {
  const module = { exports: {} }
  runInNewContext(bundle.outputFiles[0].text, {
    module, exports: module.exports, require: () => ({}), AbortController,
    task: { spawn: (fn) => fn(), wait: () => new Promise(() => {}) },
  })
  const calls = []
  const errors = []
  let endPlayback
  const rt = {
    settings: { tts: { volume: 90 } }, refresh() {},
    toastError: (message) => errors.push(message),
    rpc: async (method, input) => {
      calls.push({ method, input })
      if (method === "speakPrepare") return { id: "stream", url: "http://127.0.0.1/voice?token=test" }
      if (method === "speakCancel") return {}
      throw new Error(`Unexpected buffered RPC: ${method}`)
    },
    S: { Audio: {
      PlayFileAsync: (url, options) => {
        calls.push({ method: "play-url", url, options })
        return new Promise((resolve) => { endPlayback = resolve })
      },
      PlayBytesAsync: () => { throw new Error("Must not buffer an audio file in the GUI") },
      Stop: () => endPlayback?.(false), Pause() {}, Resume() {},
    } },
  }
  return { player: module.exports.createPlayer(rt), calls, errors, finish: (ok = true) => endPlayback(ok) }
}

test("desktop read-aloud opens the native stream URL without speakPlan or Base64 audio", async () => {
  const { player, calls, errors, finish } = fixture()
  const playing = player.play("Primeiro bloco.")
  await flush()
  assert.equal(calls[0].method, "speakPrepare")
  assert.equal(calls[0].input.format, "wav")
  assert.equal(calls[0].input.text, "Primeiro bloco.")
  assert.equal(calls[1].method, "play-url")
  assert.equal(calls[1].options.volume, 0.9)
  assert.equal(player.state.phase, "speaking")
  finish()
  await playing
  assert.equal(calls[2].method, "speakCancel")
  assert.equal(player.state.phase, "idle")
  assert.deepEqual(errors, [])
})

test("stop cancels the native stream and releases its server request", async () => {
  const { player, calls, errors } = fixture()
  const playing = player.play("Um bloco que será interrompido.")
  await flush()
  player.stop()
  await playing
  assert.equal(player.state.phase, "idle")
  assert.equal(calls.filter((call) => call.method === "speakCancel").length, 1)
  assert.deepEqual(errors, [])
})

test("a native streaming failure is visible and does not silently replay buffered audio", async () => {
  const { player, calls, errors, finish } = fixture()
  const playing = player.play("Um bloco.")
  await flush()
  finish(false)
  await playing
  assert.equal(calls.filter((call) => call.method === "play-url").length, 1)
  assert.equal(player.state.phase, "error")
  assert.match(errors[0], /streaming/)
})
