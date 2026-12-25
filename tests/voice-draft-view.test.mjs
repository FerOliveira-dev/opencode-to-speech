import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const module = await prepareCommonJs({
  entryPoints: ["src/gui-ps/voice-draft-view.ts"], external: ["@opencode/plugin", "@opencode/ui"],
})
const flush = () => new Promise(resolve => setImmediate(resolve))
const nodes = tree => tree ? [tree, ...(tree.children || []).flatMap(nodes)] : []
const ui = Object.fromEntries(["col", "row", "icon", "text", "button"].map(type => [type,
  (first, second) => type === "text" || type === "icon"
    ? { type, text: first, ...second }
    : { type, ...first, children: second || [] },
]))

function fixture(options = {}) {
  let slot
  let emptySlot
  let callback
  let version = 0
  let withdrawn = false
  let disconnected = false
  let routed = { id: "session", serverId: "local", directory: "/project" }
  let latestMessage = "answer"
  let turns = options.turns || [
    { role: "assistant", messageId: "older" },
    { role: "assistant", messageId: latestMessage },
  ]
  const requests = []
  const sessionData = options.sessionData || { metadata: {} }
  const rt = {
    sig: { Version: () => version },
    refresh() { version++ },
    ctx: { AddSlot(spec) {
      if (spec.at === "session.message.footer") slot = spec
      else if (spec.at === "composer.before") emptySlot = spec
      return { Refresh() { version++ }, Withdraw() { withdrawn = true } }
    } },
    S: {
      Sessions: {
        Routed: () => routed,
        Changed: { Connect(fn) { callback = fn; return { Disconnect() { disconnected = true } } } },
      },
      Tabs: { List: () => [] },
      Timeline: { Turns: () => turns },
      Server: {
        EncodeUri: text => text,
        OnEvent() { return null },
        async RequestAsync(method, url, body, opts) {
          requests.push({ method, url, body, opts })
          if (method === "GET" && url === "local:/api/session/session") {
            return { ok: true, json: { data: structuredClone(sessionData) } }
          }
          return { ok: false }
        },
      },
    },
  }
  const view = { Memo(_key, _version, render) { return render() } }
  const controller = module.run({ require(name) { return name === "@opencode/ui" ? ui : {} } }).installVoiceDraft(rt)
  return {
    controller, requests, sessionData,
    render(messageId = "answer", sessionId = "session") { return slot.render(view, { messageId, sessionId }) },
    renderEmpty() { return emptySlot.render(view, {}) },
    changed() { callback(routed) },
    setRouted(value) { routed = value },
    setLatestMessage(value) { latestMessage = value; turns = turns.map(turn => turn.messageId === "new-answer" || turn.messageId === "answer" ? { ...turn, messageId: value } : turn) },
    setTurns(value) { turns = value; latestMessage = [...value].reverse().find(turn => turn.role === "assistant")?.messageId || "" },
    get withdrawn() { return withdrawn },
    get disconnected() { return disconnected },
    get slot() { return slot },
    get emptySlot() { return emptySlot },
  }
}

test("live transcription is a transient draft attached to the trailing turn", async () => {
  const f = fixture()
  assert.equal(f.slot.at, "session.message.footer")
  assert.equal(f.render(), null)
  f.controller.setPartial("local", "session", "Pode")
  let tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "Transcrevendo…"))
  assert.ok(nodes(tree).some(node => node.text === "Pode"))
  f.controller.setPartial("local", "session", "Pode continuar")
  tree = f.render()
  assert.equal(nodes(tree).filter(node => node.key === "voice-draft-text").length, 1)
  assert.ok(nodes(tree).some(node => node.text === "Pode continuar"))
  assert.equal(nodes(tree).some(node => node.text === "Pode"), false)
  assert.equal(f.requests.every(request => request.method === "GET"), true)
  assert.equal(f.render("newer"), null)
  f.controller.setPartial("local", "session", "")
  await flush()
  assert.equal(f.render(), null)
  f.controller.dispose()
})

test("draft follows the latest chat reply and stays isolated per session", async () => {
  const f = fixture()
  f.controller.setPartial("local", "session", "Fala atual.")
  f.setLatestMessage("new-answer")
  assert.equal(f.render("answer"), null)
  assert.ok(nodes(f.render("new-answer")).some(node => node.text === "Fala atual."))
  f.controller.setPartial("local", "other-session", "Outra.")
  assert.ok(nodes(f.render("new-answer")).some(node => node.text === "Fala atual."))
  f.controller.setPartial("local", "session", "")
  await flush()
  assert.equal(f.render("new-answer"), null)
  f.controller.dispose()
  assert.equal(f.withdrawn, true)
  assert.equal(f.disconnected, true)
  assert.equal(f.render(), null)
})

test("buffered live voice turns render as a collapsed disclosure that expands on demand", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "msg_1", role: "user", text: "Pergunta falada." },
    { id: "msg_2", role: "voice", text: "Resposta falada." },
  ] } } }
  const f = fixture({ sessionData: data })
  f.render()
  await flush()
  let tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "Conversa por voz"))
  assert.ok(nodes(tree).some(node => node.text === "2 falas"))
  assert.equal(nodes(tree).some(node => node.text === "Pergunta falada."), false, "voice turns are collapsed by default")
  const toggle = nodes(tree).find(node => node.key === "voice-buffer-toggle")
  toggle.onPress()
  tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "Pergunta falada."))
  assert.ok(nodes(tree).some(node => node.text === "Resposta falada."))
  data.metadata = {}
  f.controller.refresh("local", "session")
  await flush()
  await flush()
  assert.equal(f.render(), null, "flushed turns hand off to the native timeline notices")
  f.controller.dispose()
})

test("a new session without chat replies shows the voice conversation above the composer", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "msg_1", role: "user", text: "Pergunta falada." },
    { id: "msg_2", role: "voice", text: "Resposta falada." },
  ] } } }
  const f = fixture({ sessionData: data, turns: [] })
  assert.equal(f.emptySlot.at, "composer.before")
  f.renderEmpty()
  await flush()
  let tree = f.renderEmpty()
  assert.ok(nodes(tree).some(node => node.text === "Conversa por voz"))
  assert.ok(nodes(tree).some(node => node.text === "2 falas"))
  assert.equal(nodes(tree).some(node => node.text === "Pergunta falada."), false)
  const toggle = nodes(tree).find(node => node.key === "voice-buffer-toggle")
  toggle.onPress()
  tree = f.renderEmpty()
  assert.ok(nodes(tree).some(node => node.text === "Pergunta falada."))
  assert.ok(nodes(tree).some(node => node.text === "Resposta falada."))
  assert.equal(f.render(), null, "no footer exists yet")
  f.setTurns([{ role: "assistant", messageId: "first-answer", timestamp: 1000 }])
  assert.equal(f.renderEmpty(), null, "the disclosure moves to the first assistant reply")
  assert.ok(nodes(f.render("first-answer")).some(node => node.text === "Conversa por voz"))
  f.controller.dispose()
})

test("streaming partial stays visible while buffered history is collapsed", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "msg_1", role: "voice", text: "Fala anterior." },
  ] } } }
  const f = fixture({ sessionData: data })
  f.controller.setPartial("local", "session", "Nova fala")
  f.render()
  await flush()
  const tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "1 fala"))
  assert.ok(nodes(tree).some(node => node.text === "Transcrevendo…"))
  assert.ok(nodes(tree).some(node => node.text === "Nova fala"))
  assert.equal(nodes(tree).some(node => node.text === "Fala anterior."), false)
  f.controller.dispose()
})

test("voice history anchors before the chat reply that came after the spoken turns", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "msg_1", role: "user", text: "Falei antes.", at: 1500 },
  ] } } }
  const f = fixture({ sessionData: data, turns: [
    { role: "assistant", messageId: "old-answer", timestamp: 1000 },
    { role: "user", messageId: "chat-user", timestamp: 2000 },
    { role: "assistant", messageId: "new-answer", timestamp: 2500 },
  ] })
  f.render()
  await flush()
  assert.ok(nodes(f.render("old-answer")).some(node => node.text === "Conversa por voz"))
  assert.equal(f.render("new-answer"), null, "history does not jump below the later chat reply")
  f.controller.dispose()
})

test("a new voice conversation keeps older voice history at its original turn", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "old_1", role: "user", text: "Conversa antiga.", at: 1500 },
    { id: "new_1", role: "user", text: "Conversa nova.", at: 2700 },
  ] } } }
  const f = fixture({ sessionData: data, turns: [
    { role: "assistant", messageId: "first-answer", timestamp: 1000 },
    { role: "user", messageId: "chat-user", timestamp: 2000 },
    { role: "assistant", messageId: "second-answer", timestamp: 2500 },
  ] })
  f.render()
  await flush()
  let oldTree = f.render("first-answer")
  let newTree = f.render("second-answer")
  assert.ok(nodes(oldTree).some(node => node.text === "1 fala"))
  assert.ok(nodes(newTree).some(node => node.text === "1 fala"))
  f.render("first-answer")
  await flush()
  oldTree = f.render("first-answer")
  const oldToggle = nodes(oldTree).find(node => node.key === "voice-buffer-toggle")
  oldToggle.onPress()
  oldTree = f.render("first-answer")
  assert.ok(nodes(oldTree).some(node => node.text === "Conversa antiga."))
  assert.equal(nodes(oldTree).some(node => node.text === "Conversa nova."), false)
  f.render("second-answer")
  await flush()
  newTree = f.render("second-answer")
  const newToggle = nodes(newTree).find(node => node.key === "voice-buffer-toggle")
  newToggle.onPress()
  newTree = f.render("second-answer")
  assert.ok(nodes(newTree).some(node => node.text === "Conversa nova."))
  assert.equal(nodes(newTree).some(node => node.text === "Conversa antiga."), false)
  f.controller.dispose()
})

test("unloaded older turns never pull their voice history down to the latest turn", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "old_1", role: "user", text: "Conversa antiga.", at: 1500 },
    { id: "new_1", role: "user", text: "Conversa recente.", at: 2700 },
  ] } } }
  const f = fixture({ sessionData: data, turns: [
    { role: "assistant", messageId: "new-answer", timestamp: 2500 },
  ] })
  f.render()
  await flush()
  let newTree = f.render("new-answer")
  assert.ok(nodes(newTree).some(node => node.text === "1 fala"), "only the utterance belonging to the loaded turn is shown")
  assert.equal(nodes(newTree).some(node => node.text === "2 falas"), false)
  f.setTurns([
    { role: "assistant", messageId: "old-answer", timestamp: 1000 },
    { role: "assistant", messageId: "new-answer", timestamp: 2500 },
  ])
  let oldTree = f.render("old-answer")
  assert.ok(nodes(oldTree).some(node => node.text === "1 fala"))
  const oldToggle = nodes(oldTree).find(node => node.key === "voice-buffer-toggle")
  oldToggle.onPress()
  oldTree = f.render("old-answer")
  assert.ok(nodes(oldTree).some(node => node.text === "Conversa antiga."))
  assert.equal(nodes(oldTree).some(node => node.text === "Conversa recente."), false)
  newTree = f.render("new-answer")
  assert.ok(nodes(newTree).some(node => node.text === "1 fala"))
  f.controller.dispose()
})

test("a stored timeline anchor survives missing timestamps and partial turns", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "anchored_1", role: "user", text: "Fala ancorada.", anchor: "first-answer" },
  ] } } }
  const f = fixture({ sessionData: data, turns: [
    { role: "assistant", messageId: "first-answer", timestamp: 0 },
    { role: "assistant", messageId: "second-answer", timestamp: 0 },
  ] })
  f.render()
  await flush()
  const oldTree = f.render("first-answer")
  assert.ok(nodes(oldTree).some(node => node.text === "1 fala"))
  assert.equal(f.render("second-answer"), null)
  f.setTurns([{ role: "assistant", messageId: "second-answer", timestamp: 0 }])
  assert.ok(nodes(f.render("first-answer")).some(node => node.text === "1 fala"))
  assert.equal(f.render("second-answer"), null)
  f.controller.dispose()
})

test("voice history recorded before the first reply anchors to the first assistant turn", async () => {
  const data = { metadata: { opencodeToSpeechVoicePending: { version: 1, entries: [
    { id: "early_1", role: "user", text: "Falei primeiro.", at: 500, anchor: "__first_assistant__" },
  ] } } }
  const f = fixture({ sessionData: data, turns: [
    { role: "assistant", messageId: "first-answer", timestamp: 1000 },
    { role: "assistant", messageId: "second-answer", timestamp: 2000 },
  ] })
  f.render()
  await flush()
  assert.ok(nodes(f.render("first-answer")).some(node => node.text === "1 fala"))
  assert.equal(f.render("second-answer"), null)
  f.controller.dispose()
})
