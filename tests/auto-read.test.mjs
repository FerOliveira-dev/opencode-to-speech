import assert from "node:assert/strict"
import { test } from "node:test"
import { createEffect, createRoot, createSignal, onCleanup } from "solid-js/dist/solid.js"
import { build } from "esbuild"
const bundle = await build({ entryPoints: ["src/gui/auto-read.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { createAutoRead, subscribeAutoRead, subscribeOpenServers } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)

const text = (sessionID = "a", messageID = "message", ordinal = 0) => ({ sessionID, assistantMessageID: messageID, ordinal, text: "Mensagem concluída." })

function fixture() {
  const state = {
    sessions: [{ key: "server\na", id: "a", serverID: "server" }, { key: "server\nb", id: "b", serverID: "server" }],
    enabled: true, queued: [], errors: [],
  }
  const options = {
    sessions: () => state.sessions, enabled: () => state.enabled,
    enqueue: (session, text) => { state.queued.push({ key: session.key, text }); return true },
    onError: (error) => { state.errors.push(error) },
  }
  return { state, options, auto: createAutoRead(options) }
}

test("text completion queues intermediate text immediately without waiting for execution success", () => {
  const { state, auto } = fixture()
  const handlers = new Map()
  const unsubscribe = subscribeAutoRead({ on: (type, handler) => { handlers.set(type, handler); return () => handlers.delete(type) } }, "server", auto)
  assert.deepEqual([...handlers.keys()], ["session.created", "session.text.started", "session.text.delta", "session.text.ended", "session.execution.interrupted", "session.execution.failed"])
  handlers.get("session.text.ended")({ data: text() })
  assert.equal(state.queued.length, 1)
  unsubscribe()
  assert.equal(handlers.size, 0)
})

test("messages from open background tabs enter the same queue in event order", () => {
  const { state, auto } = fixture()
  auto.textEnded("server", text("a", "intermediate-a"))
  auto.textEnded("server", text("b", "intermediate-b"))
  auto.textEnded("server", text("a", "final-a"))
  assert.deepEqual(state.queued.map((entry) => [entry.key, entry.text.assistantMessageID]), [
    ["server\na", "intermediate-a"], ["server\nb", "intermediate-b"], ["server\na", "final-a"],
  ])
})

test("the desktop's owner-scoped listener survives opening another tab on the same server", () => {
  const { state, auto } = fixture()
  const listeners = new Map()
  const server = { id: "server", data: { on: (type, handler) => {
    listeners.set(type, handler)
    const remove = () => listeners.delete(type)
    onCleanup(remove)
    return remove
  } } }
  const [tabs, setTabs] = createSignal([{ server }])
  const dispose = createRoot((dispose) => {
    createEffect(() => subscribeOpenServers(tabs(), auto, onCleanup))
    return dispose
  })
  const emit = (data) => listeners.get("session.text.ended")({ data })
  try {
    emit(text("a", "first"))
    setTabs([{ server }, { server }])
    assert.equal(listeners.size, 6)
    emit(text("b", "second"))
    emit(text("a", "third"))
    assert.deepEqual(state.queued.map(({ text }) => text.assistantMessageID), ["first", "second", "third"])
  } finally {
    dispose()
  }
  assert.equal(listeners.size, 0)
})

test("replayed text is not repeated, but another text ordinal in the same message is read", () => {
  const { state, auto } = fixture()
  auto.textEnded("server", text())
  auto.textEnded("server", text())
  auto.textEnded("server", text("a", "message", 1))
  assert.deepEqual(state.queued.map((entry) => entry.text.ordinal), [0, 1])
})

test("disabled auto-read, closed tabs, other servers and empty text never enqueue", () => {
  const { state, auto } = fixture()
  state.enabled = false
  auto.textEnded("server", text())
  state.enabled = true
  auto.textEnded("server", text("closed"))
  auto.textEnded("other-server", text())
  auto.textEnded("server", { ...text(), text: " " })
  assert.deepEqual(state.queued, [])
})

test("a session.created event with a parent suppresses every reading of that subagent session", () => {
  const { state, auto } = fixture()
  state.sessions.push({ key: "server\nchild", id: "child", serverID: "server" })
  const handlers = new Map()
  const unsubscribe = subscribeAutoRead({ on: (type, handler) => { handlers.set(type, handler); return () => handlers.delete(type) } }, "server", auto)
  try {
    // Control: before the creation event the same session is read normally.
    auto.textEnded("server", text("child", "before"))
    assert.deepEqual(state.queued.map((entry) => entry.key), ["server\nchild"])
    state.queued.length = 0
    handlers.get("session.created")({ data: { sessionID: "child", parentID: "parent" } })
    auto.textStarted("server", text("child", "live"))
    auto.textDelta("server", { ...text("child", "live"), delta: "Trabalhando na tarefa.\n\nPronto." })
    auto.textEnded("server", text("child", "live"))
    auto.textEnded("server", text("child", "final"))
    assert.deepEqual(state.queued, [])
  } finally {
    unsubscribe()
  }
})

test("a creation event without a parent keeps the session readable", () => {
  const { state, auto } = fixture()
  const handlers = new Map()
  const unsubscribe = subscribeAutoRead({ on: (type, handler) => { handlers.set(type, handler); return () => handlers.delete(type) } }, "server", auto)
  try {
    handlers.get("session.created")({ data: { sessionID: "a" } })
    auto.textEnded("server", text("a"))
    assert.deepEqual(state.queued.map((entry) => entry.key), ["server\na"])
  } finally {
    unsubscribe()
  }
})

test("the subagent option suppresses sessions the synced info reports as children", () => {
  const { state, options } = fixture()
  state.sessions.push({ key: "server\nchild", id: "child", serverID: "server" })
  const control = createAutoRead(options)
  control.textEnded("server", text("child"))
  assert.deepEqual(state.queued.map((entry) => entry.key), ["server\nchild"])
  state.queued.length = 0
  const auto = createAutoRead({ ...options, subagent: (_serverID, sessionID) => sessionID === "child" })
  auto.textStarted("server", text("child"))
  auto.textEnded("server", text("child"))
  assert.deepEqual(state.queued, [])
})

test("suppressing a subagent never affects its parent or other sessions", () => {
  const { state, auto } = fixture()
  state.sessions.push({ key: "server\nparent", id: "parent", serverID: "server" }, { key: "other-server\nchild", id: "child", serverID: "other-server" })
  auto.markSubagent("server", "child")
  auto.textEnded("server", text("parent"))
  auto.textEnded("other-server", text("child"))
  assert.deepEqual(state.queued.map((entry) => entry.key), ["server\nparent", "other-server\nchild"])
})

test("enabling auto-read only reads subsequent text events, not loaded conversation history", () => {
  const { state, auto } = fixture()
  state.enabled = false
  auto.textEnded("server", text("a", "old"))
  state.enabled = true
  assert.deepEqual(state.queued, [])
  auto.textEnded("server", text("a", "new"))
  assert.deepEqual(state.queued.map((entry) => entry.text.assistantMessageID), ["new"])
})

test("same message identifiers on different servers remain independent", () => {
  const { state, auto } = fixture()
  state.sessions.push({ key: "other\na", id: "a", serverID: "other" })
  auto.textEnded("server", text())
  auto.textEnded("other", text())
  assert.deepEqual(state.queued.map((entry) => entry.key), ["server\na", "other\na"])
})

test("an already queued manual read also suppresses later event replay", () => {
  const { options } = fixture()
  let requests = 0
  const auto = createAutoRead({ ...options, enqueue: () => { requests++; return false } })
  auto.textEnded("server", text())
  auto.textEnded("server", text())
  assert.equal(requests, 1)
})

test("queue errors are visible and do not permanently prevent a retry", () => {
  const { state, options } = fixture()
  let fail = true
  const auto = createAutoRead({ ...options, enqueue: (...args) => { if (fail) throw new Error("Synthetic queue error"); return options.enqueue(...args) } })
  auto.textEnded("server", text())
  assert.equal(state.errors.length, 1)
  fail = false
  auto.textEnded("server", text())
  assert.equal(state.queued.length, 1)
})

test("plugin disposal prevents any additional auto-read", () => {
  const { state, auto } = fixture()
  auto.dispose()
  auto.textEnded("server", text())
  assert.deepEqual(state.queued, [])
})

test("live deltas enqueue one feed before completion and flush the remainder only once", async () => {
  const { state, auto } = fixture()
  const identity = text()
  auto.textStarted("server", identity)
  auto.textDelta("server", { ...identity, delta: "Primeiro parágrafo.\n\nSegundo" })
  assert.equal(state.queued.length, 1)
  const feed = state.queued[0].text.blocks
  assert.equal((await feed.next()).value, "Primeiro parágrafo.\n\n")
  auto.textEnded("server", { ...identity, text: "Primeiro parágrafo.\n\nSegundo parágrafo." })
  assert.equal((await feed.next()).value, "Segundo parágrafo.")
  assert.equal((await feed.next()).done, true)
  auto.textEnded("server", { ...identity, text: "Primeiro parágrafo.\n\nSegundo parágrafo." })
  assert.equal(state.queued.length, 1)
})

test("a subscription that missed text.started waits for the full text instead of reading a suffix", () => {
  const { state, auto } = fixture()
  auto.textDelta("server", { ...text(), delta: "Somente o final.\n\nMais" })
  assert.equal(state.queued.length, 0)
  auto.textEnded("server", text())
  assert.equal(state.queued[0].text.text, "Mensagem concluída.")
})

test("authoritative completion repairs missing deltas in text not yet emitted", async () => {
  const { state, auto } = fixture()
  auto.textStarted("server", text())
  auto.textDelta("server", { ...text(), delta: "Já completo.\n\nUma ponta" })
  auto.textEnded("server", { ...text(), text: "Já completo.\n\nUma frase que faltou nos deltas." })
  const blocks = []
  for await (const block of state.queued[0].text.blocks) blocks.push(block)
  assert.equal(blocks.join(""), "Já completo.\n\nUma frase que faltou nos deltas.")
})

test("cancelled live and not-yet-queued responses never restart on later deltas or completion", async () => {
  for (const prefix of ["Uma ponta", "Uma frase.\n\nOutra ponta"]) {
    const { state, auto } = fixture()
    auto.textStarted("server", text())
    auto.textDelta("server", { ...text(), delta: prefix })
    const before = state.queued.length
    auto.cancel()
    auto.textDelta("server", { ...text(), delta: " extra.\n\nOutra" })
    auto.textEnded("server", { ...text(), text: `${prefix} extra.\n\nOutra` })
    assert.equal(state.queued.length, before)
    if (before) assert.equal((await state.queued[0].text.blocks.next()).done, true)
  }
})

test("an individual queued feed cancellation suppresses the rest of that response", async () => {
  const { state, auto } = fixture()
  auto.textStarted("server", text())
  auto.textDelta("server", { ...text(), delta: "Uma frase.\n\nOutra" })
  await state.queued[0].text.blocks.return()
  auto.textDelta("server", { ...text(), delta: " frase.\n\nMais" })
  auto.textEnded("server", { ...text(), text: "Uma frase.\n\nOutra frase.\n\nMais" })
  assert.equal(state.queued.length, 1)
})

test("interrupted generations and closed sessions discard their feeds", async () => {
  for (const action of ["interrupt", "close"]) {
    const { state, auto } = fixture()
    auto.textStarted("server", text())
    auto.textDelta("server", { ...text(), delta: "Uma frase.\n\nOutra" })
    if (action === "interrupt") auto.sessionStopped("server", "a")
    else { state.sessions = []; auto.prune() }
    assert.equal((await state.queued[0].text.blocks.next()).done, true)
    auto.textEnded("server", text())
    assert.equal(state.queued.length, 1)
  }
})

test("a revision to a prefix already emitted fails the feed without replaying the response", async () => {
  const { state, auto } = fixture()
  auto.textStarted("server", text())
  auto.textDelta("server", { ...text(), delta: "Uma frase.\n\nOutra" })
  auto.textEnded("server", { ...text(), text: "Uma revisão da primeira frase." })
  await assert.rejects(state.queued[0].text.blocks.next(), /alterado/)
  assert.equal(state.errors.length, 1)
  assert.equal(state.queued.length, 1)
})
