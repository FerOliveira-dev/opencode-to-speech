import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const module = await prepareCommonJs({
  entryPoints: ["src/gui-ps/voice-history-view.ts"], external: ["@opencode/plugin", "@opencode/ui"],
})
const flush = () => new Promise(resolve => setImmediate(resolve))
const nodes = tree => tree ? [tree, ...(tree.children || []).flatMap(nodes)] : []
const find = (tree, key) => nodes(tree).find(node => node.key === key)
const ui = Object.fromEntries(["col", "row", "icon", "text", "button"].map(type => [type,
  (first, second) => type === "text" || type === "icon"
    ? { type, text: first, ...second }
    : { type, ...first, children: second || [] },
]))

function fixture(options = {}) {
  let slot
  let callback
  let version = 0
  let fail = false
  let withdrawn = false
  let disconnected = false
  let routed = { id: "session", serverId: "local", directory: "/project" }
  let latestMessage = "answer"
  const requests = []
  let archive = { version: 1, anchorMessageID: "answer", entries: options.entries || [
    { role: "user", text: "Como vai?" }, { role: "voice", text: "Tudo bem." },
  ] }
  const rt = {
    sig: { Version: () => version },
    refresh() { version++ },
    ctx: { AddSlot(spec) { slot = spec; return { Refresh() { version++ }, Withdraw() { withdrawn = true } } } },
    S: {
      Sessions: {
        Routed: () => routed,
        Changed: { Connect(fn) { callback = fn; return { Disconnect() { disconnected = true } } } },
      },
      Tabs: { List: () => [] },
      Timeline: { Turns: () => [{ role: "assistant", messageId: "older" }, { role: "assistant", messageId: latestMessage }] },
      Server: {
        EncodeUri: text => text,
        async RequestAsync(method, url, body, opts) {
          requests.push({ method, url, body, opts })
          if (options.pending) await options.pending
          if (fail) return { ok: false }
          return { ok: true, json: { data: { metadata: { opencodeToSpeechVoice: archive } } } }
        },
      },
    },
  }
  const view = { Memo(_key, _version, render) { return render() } }
  const controller = module.run({ require(name) { return name === "@opencode/ui" ? ui : {} } }).installVoiceHistory(rt)
  return {
    controller, requests,
    render(messageId = "answer", sessionId = "session") { return slot.render(view, { messageId, sessionId }) },
    changed() { callback(routed) },
    setArchive(value) { archive = value },
    setRouted(value) { routed = value },
    setFail(value) { fail = value },
    setLatestMessage(value) { latestMessage = value },
    get withdrawn() { return withdrawn },
    get disconnected() { return disconnected },
    get slot() { return slot },
  }
}

test("one collapsed transcript is attached at the latest message; expansion only reads storage", async () => {
  const f = fixture()
  f.render("newer")
  await flush()
  assert.equal(f.slot.at, "session.message.footer")
  assert.equal(f.render("newer"), null)
  let tree = f.render()
  assert.ok(find(tree, "voice-history-toggle"))
  assert.equal(find(tree, "voice-history-transcript"), undefined)
  find(tree, "voice-history-toggle").onPress()
  tree = f.render()
  assert.deepEqual(nodes(tree).filter(n => n.type === "text").map(n => n.text),
    ["Conversa por voz", "2 registros", "Você", "Como vai?", "Resposta", "Tudo bem."])
  find(tree, "voice-history-toggle").onPress()
  assert.equal(find(f.render(), "voice-history-transcript"), undefined)
  assert.equal(f.requests.length, 1)
  assert.equal(f.requests[0].method, "GET")
  f.controller.dispose()
})

test("older records remain accessible without duplicating the footer", async () => {
  const f = fixture({ entries: Array.from({ length: 70 }, (_, i) => ({ role: "user", text: `fala ${i}` })) })
  f.render()
  await flush()
  find(f.render(), "voice-history-toggle").onPress()
  let tree = f.render()
  assert.equal(nodes(tree).some(node => node.text === "fala 0"), false)
  find(tree, "voice-history-older").onPress()
  tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "fala 0"))
  assert.equal(nodes(tree).filter(node => node.text?.startsWith("fala ")).length, 70)
  f.controller.dispose()
})

test("save notifications refresh the expanded transcript and preserve disclosure state", async () => {
  const f = fixture()
  f.render()
  await flush()
  find(f.render(), "voice-history-toggle").onPress()
  f.setArchive({ version: 1, anchorMessageID: "answer", entries: [{ role: "voice", text: "Resposta nova." }] })
  f.controller.refresh("local", "session")
  await flush()
  assert.ok(nodes(f.render()).some(node => node.text === "Resposta nova."))
  assert.equal(find(f.render(), "voice-history-transcript").stickBottom, true)
  assert.ok(f.requests.every(request => request.method === "GET"))
  f.controller.dispose()
})

test("voice history follows new chat replies instead of remaining above on its saved anchor", async () => {
  const f = fixture()
  f.render()
  await flush()
  find(f.render(), "voice-history-toggle").onPress()
  f.setLatestMessage("new-answer")
  f.changed()
  await flush()
  assert.equal(f.render("answer"), null)
  const tree = f.render("new-answer")
  assert.ok(find(tree, "voice-history-transcript"), "expanded state follows the block")
  assert.ok(nodes(tree).some(node => node.text === "Tudo bem."))
  assert.ok(f.requests.every(request => request.method === "GET"))
  f.controller.dispose()
})

test("live transcription updates inline without storage writes or duplicating rows", async () => {
  const f = fixture({ entries: [] })
  f.render()
  await flush()
  f.controller.setPartial("local", "session", "Pode")
  // Live speech never opens a collapsed transcript; the block stays pinned.
  let tree = f.render()
  assert.ok(nodes(tree).some(node => node.text === "Transcrevendo…"))
  assert.equal(find(tree, "voice-history-live-user"), undefined)
  find(tree, "voice-history-toggle").onPress()
  tree = f.render()
  assert.ok(find(tree, "voice-history-live-user"))
  f.controller.setPartial("local", "session", "Pode continuar")
  tree = f.render()
  assert.equal(nodes(tree).filter(node => node.key === "voice-history-live-user").length, 1)
  assert.ok(nodes(tree).some(node => node.text === "Pode continuar"))
  assert.equal(nodes(tree).some(node => node.text === "Pode"), false)
  assert.ok(f.requests.every(request => request.method === "GET"))
  find(tree, "voice-history-toggle").onPress()
  f.controller.setPartial("local", "session", "Pode continuar agora")
  assert.equal(find(f.render(), "voice-history-live-user"), undefined, "manual collapse is respected")
  f.setArchive({ version: 1, entries: [{ role: "user", text: "Pode continuar agora" }] })
  f.controller.refresh("local", "session")
  await flush()
  find(f.render(), "voice-history-toggle").onPress()
  tree = f.render()
  assert.equal(find(tree, "voice-history-live-user"), undefined)
  assert.equal(nodes(tree).filter(node => node.text === "Pode continuar agora").length, 1)
  f.controller.dispose()
})

test("empty histories do not clutter messages and errors have a retry action", async () => {
  const f = fixture({ entries: [] })
  f.render()
  await flush()
  assert.equal(f.render(), null)
  f.setFail(true)
  f.controller.refresh("local", "session")
  await flush()
  // Before a persistent anchor exists the block is at the latest assistant turn.
  find(f.render(), "voice-history-toggle").onPress()
  assert.ok(find(f.render(), "voice-history-retry"))
  f.setFail(false)
  f.setArchive({ version: 1, anchorMessageID: "answer", entries: [{ role: "user", text: "Recuperada." }] })
  find(f.render(), "voice-history-retry").onPress()
  await flush()
  assert.ok(nodes(f.render()).some(node => node.text === "Recuperada."))
  f.controller.dispose()
})

test("same session id on different servers never displays another server's history", async () => {
  const f = fixture()
  f.render()
  await flush()
  f.setRouted({ id: "session", serverId: "remote", directory: "/other" })
  f.setArchive({ version: 1, anchorMessageID: "answer", entries: [{ role: "voice", text: "Remota." }] })
  f.render()
  await flush()
  find(f.render(), "voice-history-toggle").onPress()
  assert.ok(nodes(f.render()).some(node => node.text === "Remota."))
  assert.equal(f.requests.at(-1).opts.server, "remote")
  assert.equal(f.requests.at(-1).opts.directory, "/other")
  assert.equal(f.requests.at(-1).url, "/api/session/session")
  f.controller.dispose()
  assert.equal(f.withdrawn, true)
  assert.equal(f.disconnected, true)
  assert.equal(f.render(), null)
})
