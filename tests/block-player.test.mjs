import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { build } from "esbuild"
import ts from "typescript"
import { PcmFrames } from "../src/gui/pcm-stream.ts"
import { SpeechFeed } from "../src/gui/speech-feed.ts"

const bundle = await build({ entryPoints: ["src/speech/blocks.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { speechBlocks } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)
const source = (await readFile(new URL("../src/gui/player.ts", import.meta.url), "utf8")).replace(/^import[^\r\n]*[\r\n]+/gm, "")
const flush = () => new Promise(setImmediate)

async function harness(run, options = {}) {
  const keys = ["window", "AudioContext", "fetch", "requestAnimationFrame", "__blockTest"]
  const original = Object.fromEntries(keys.map((key) => [key, globalThis[key]]))
  const state = { nodes: [], contexts: [], requests: [], cancels: [], errors: [], ticks: [], holds: undefined, reads: 0 }
  class AudioContext {
    currentTime = 0
    state = "suspended"
    destination = {}
    constructor() { state.contexts.push(this) }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} } }
    async suspend() { this.state = "suspended" }
    async resume() { this.state = "running" }
    async close() { this.state = "closed" }
    createBuffer(_channels, length, rate) { return { duration: length / rate, getChannelData: () => new Float32Array(length) } }
    createBufferSource() {
      const node = { connect() {}, disconnect() {}, start(at) { this.at = at }, stop() { this.stopped = true } }
      state.nodes.push(node)
      return node
    }
  }
  const api = {
    PcmFrames, speechBlocks,
    playbackHold: () => state.holds,
    speakPrepare: async (_ctx, text) => {
      state.requests.push(text)
      return { id: String(state.requests.length), url: String(state.requests.length), empty: options.empty?.(text) }
    },
    speakCancel: async (_ctx, id) => { state.cancels.push(id); return {} },
  }
  globalThis.__blockTest = api
  globalThis.window = { setInterval: () => 1, clearInterval() {} }
  globalThis.AudioContext = AudioContext
  globalThis.requestAnimationFrame = (tick) => { state.ticks.push(tick); return 1 }
  globalThis.fetch = async (url) => {
    let read = 0
    const pcm = Buffer.alloc(4 + 48000 * (options.seconds ?? 1) + 4)
    pcm.writeUInt32LE(pcm.length - 8)
    return { ok: true, body: { getReader: () => ({
      read: async () => {
        state.reads++
        if (read++ === 0) return { done: false, value: options.broken === Number(url) ? pcm.subarray(0, -4) : pcm }
        if (options.eof) await options.eof(Number(url))
        return { done: true }
      }, releaseLock() {},
    }) } }
  }
  const helpers = `
    const { PcmFrames, speechBlocks, playbackHold, speakPrepare, speakCancel } = globalThis.__blockTest;
    const createEffect = (effect) => effect();
    const createSignal = (initial) => { let value = initial; return [() => value, (next) => value = next] };
    const readSettings = () => ({tts:{engine:"libra",volume:50}});
    const withDeadline = async (operation, _ms, _message, signal) => operation(signal);
    const debugLog = async () => ({});
  `
  let player
  try {
    const output = ts.transpileModule(helpers + source + `\n// ${Math.random()}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
    player = await import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`)
    const ctx = { toast: { show: (toast) => state.errors.push(toast.title) } }
    await run({ state, player, ctx, flush, tick: () => state.ticks.splice(0).forEach((tick) => tick()) })
  } finally { player?.stop(); Object.assign(globalThis, original) }
}

test("finished responses generate the next block while the first block is playing", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  let ended = false
  const reading = player.play(ctx, "Primeiro.\n\nSegundo.").then(() => { ended = true })
  await flush()
  assert.deepEqual(state.requests, ["Primeiro.\n\n", "Segundo."])
  assert.equal(state.nodes.length, 2)
  assert.ok(state.nodes[1].at >= state.nodes[0].at + state.nodes[0].buffer.duration)
  assert.equal(ended, false)
  state.nodes[0].onended()
  assert.equal(ended, false)
  state.nodes[1].onended()
  await reading
  assert.equal(player.playerPhase(), "idle")
}))

test("a live response keeps its player open between blocks and finishes only after input and audio end", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const feed = new SpeechFeed()
  const reading = player.play(ctx, feed)
  feed.push("Primeiro.")
  await flush()
  state.nodes[0].onended()
  assert.equal(player.playerPhase(), "speaking")
  assert.equal(player.playerTotal(), null)
  feed.push("Segundo.")
  await flush()
  assert.equal(state.requests.length, 2)
  feed.close()
  await flush()
  assert.notEqual(player.playerTotal(), null)
  state.nodes[1].onended()
  await reading
  assert.equal(player.playerPhase(), "idle")
}))

test("stop interrupts an input waiting for its first block and late blocks cannot restart it", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const feed = new SpeechFeed()
  const reading = player.play(ctx, feed)
  await flush()
  player.stop()
  await reading
  feed.push("Muito tarde.")
  await flush()
  assert.equal(feed.cancelled, true)
  assert.deepEqual(state.requests, [])
  assert.equal(player.playerPhase(), "idle")
}))

test("pause and the audio reserve prevent unbounded block synthesis", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const reading = player.play(ctx, "Primeiro.\n\nSegundo.\n\nTerceiro.")
  await flush()
  assert.equal(state.requests.length, 1)
  player.togglePause()
  await flush()
  const context = state.contexts.at(-1)
  context.currentTime = 12
  state.nodes[0].onended()
  await flush()
  assert.equal(state.requests.length, 1)
  player.togglePause()
  await flush()
  assert.equal(state.requests.length, 2)
  context.currentTime = 25
  state.nodes[1].onended()
  await flush()
  assert.equal(state.requests.length, 3)
  state.nodes[2].onended()
  await reading
}, { seconds: 12 }))

test("stop immediately after play closes live input before generation starts", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const feed = new SpeechFeed()
  const reading = player.play(ctx, feed)
  player.stop()
  assert.equal(feed.cancelled, true)
  await reading
  feed.push("Muito tarde.")
  await flush()
  assert.deepEqual(state.requests, [])
  assert.equal(player.playerPhase(), "idle")
}))

for (const rejected of [false, true]) test(`late pause ${rejected ? "failure" : "completion"} cannot change a new reading`, { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const first = player.play(ctx, "Primeiro.")
  await flush()
  let settle
  state.contexts.at(-1).suspend = () => new Promise((resolve, reject) => { settle = rejected ? reject : resolve })
  player.togglePause()
  player.stop()
  await first
  const second = player.play(ctx, "Segundo.")
  await flush()
  assert.equal(player.playerPhase(), "speaking")
  settle(rejected ? new Error("pausa antiga") : undefined)
  await flush()
  assert.equal(player.playerPhase(), "speaking")
  assert.deepEqual(state.errors, [])
  state.nodes.at(-1).onended()
  await second
}))

test("empty Markdown blocks are skipped without making an audio request", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  const reading = player.play(ctx, "```js\ncodigo\n```\n\nTexto.")
  await flush()
  assert.equal(state.requests.length, 2)
  assert.equal(state.nodes.length, 1)
  state.nodes[0].onended()
  await reading
}, { empty: (text) => text.startsWith("```") }))

test("a broken block stops playback and never silently replays the full response", { timeout: 5000 }, () => harness(async ({ state, player, ctx }) => {
  await player.play(ctx, "Primeiro.\n\nSegundo.\n\nTerceiro.")
  assert.equal(state.requests.length, 2)
  assert.equal(player.playerPhase(), "error")
  assert.ok(state.nodes.every((node) => node.stopped))
  assert.ok(state.errors.some((message) => message.includes("incompleto")))
}, { broken: 2 }))
