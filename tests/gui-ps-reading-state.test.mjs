import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

async function load(path) {
  const bundle = await build({
    entryPoints: [path], bundle: true, platform: "node", format: "cjs",
    external: ["@opencode/plugin", "@opencode/ui"], write: false,
  })
  const module = { exports: {} }
  runInNewContext(bundle.outputFiles[0].text, {
    module, exports: module.exports, require: () => ({}), AbortController,
  })
  return module.exports
}
const { assistantTurnID } = await load("src/service.ts")
const { createReadings, matchesReadingTurn } = await load("src/gui-ps/reading.ts")
const flush = () => new Promise(setImmediate)

test("assistant steps share the footer's first message id without crossing user prompts", () => {
  const messages = [
    { id: "user-1", type: "user" },
    { id: "first", type: "assistant" },
    { id: "tool", type: "tool" },
    { id: "second", type: "assistant" },
    { id: "user-2", type: "user" },
    { id: "other", type: "assistant" },
  ]
  assert.equal(assistantTurnID(messages, "first"), "first")
  assert.equal(assistantTurnID(messages, "second"), "first")
  assert.equal(assistantTurnID(messages, "other"), "other")
  assert.equal(assistantTurnID(messages, "missing"), undefined)
  assert.equal(assistantTurnID(messages, "user-1"), undefined)
})

test("note boundaries start a new assistant turn", () => {
  assert.equal(assistantTurnID([
    { id: "old", type: "assistant" },
    { id: "notice", type: "note" },
    { id: "new", type: "assistant" },
  ], "new"), "new")
})

function fixture(resolveTurn = async () => ({ messageID: "first" })) {
  const handlers = new Map()
  const calls = []
  let stop
  let refreshes = 0
  const rt = {
    settings: { enabled: true, tts: { autoSpeak: true } },
    refresh: () => { refreshes++ }, toastError() {},
    rpc: (method, input, opts) => {
      calls.push({ method, input, opts })
      return resolveTurn()
    },
    S: {
      Tabs: { List: () => [{ sessionId: "session", server: "local" }], Changed: null },
      Server: { OnEvent: (prefix) => ({
        Connect: (fn) => { handlers.set(prefix, fn); return { Disconnect() {} } },
      }) },
    },
  }
  const player = {
    state: { phase: "idle" },
    play: async () => {
      player.state.phase = "speaking"
      await new Promise((resolve) => { stop = resolve })
      player.state.phase = "idle"
    },
    stop: () => stop?.(),
  }
  const readings = createReadings(rt, player)
  function emit(type, data) {
    handlers.get("session.text.")({ type, serverId: "local", data })
  }
  return { readings, player, calls, emit, refreshes: () => refreshes }
}

test("live automatic speech for a later step marks the grouped response as active and can be stopped", async () => {
  const { readings, player, emit, calls } = fixture()
  const identity = { sessionID: "session", assistantMessageID: "second", ordinal: 0 }
  emit("session.text.started", identity)
  emit("session.text.delta", { ...identity, delta: "Segundo trecho.\n\nContinuando" })
  await flush()
  const entry = readings.state.active
  assert.equal(player.state.phase, "speaking")
  assert.equal(entry.source.messageID, "second")
  assert.equal(entry.source.turnID, "first")
  assert.equal(matchesReadingTurn(entry, "local|session", "first"), true)
  assert.equal(matchesReadingTurn(entry, "local|session", "second"), true)
  assert.equal(matchesReadingTurn(entry, "local|other", "first"), false)
  assert.equal(matchesReadingTurn(entry, "other-server|session", "first"), false)
  assert.equal(matchesReadingTurn(entry, "local|session", "unrelated"), false)
  assert.equal(calls[0].method, "assistantTurn")
  assert.equal(calls[0].input.messageID, "second")
  assert.equal(calls[0].opts.server, "local")
  readings.cancelWhere((item) => matchesReadingTurn(item, "local|session", "first"))
  await flush()
  assert.equal(readings.state.active, undefined)
  assert.equal(player.state.phase, "idle")
  readings.dispose()
})

test("late turn lookups cannot update an already cancelled reading", async () => {
  let answer
  const { readings, refreshes } = fixture(() => new Promise((resolve) => { answer = resolve }))
  const entry = {
    id: "entry", automatic: false, text: "Teste.",
    source: { sessionKey: "local|session", messageID: "second" },
  }
  readings.enqueue(entry)
  await flush()
  readings.clear()
  await flush()
  const before = refreshes()
  answer({ messageID: "first" })
  await flush()
  assert.equal(entry.source.turnID, undefined)
  assert.equal(refreshes(), before)
  readings.dispose()
})
