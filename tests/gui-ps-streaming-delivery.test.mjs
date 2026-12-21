import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const prepared = await prepareCommonJs({ entryPoints: ["src/gui-ps/dictation/delivery.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })
function fixture() {
  const module = { exports: prepared.run({ require: () => ({}), AbortController, task: {} }) }
  const state = { draft: "texto atual", id: "original", fail: false, during: null }
  const requests = []
  const rt = { settings: { enabled: true }, refresh() {}, hold() {}, toastError() {},
    S: { Sessions: { Routed: () => ({ id: state.id }) }, Tabs: { List: () => [] },
      System: { RandomId: () => "test" },
      Composer: { Text: () => state.draft, SetText: (text) => { state.draft = text }, Model: () => null },
      Server: { EncodeUri: (id) => id, RequestAsync: async (_method, _url, payload) => {
        requests.push(payload.text)
        state.during?.()
        return { ok: !state.fail, error: state.fail ? "envio falhou" : "" }
      } } } }
  return { state, requests, dictate: module.exports.createDelivery(rt) }
}
test("streaming delivery sends the whole current draft and clears only that draft", async () => {
  const f = fixture()
  await f.dictate.sendTranscript("texto atual", "session:local:original")
  assert.deepEqual(f.requests, ["texto atual"])
  assert.equal(f.state.draft, "")
})
test("streaming delivery preserves a new draft written while sending", async () => {
  const f = fixture()
  f.state.during = () => { f.state.draft = "próximo rascunho" }
  await f.dictate.sendTranscript("texto atual", "session:local:original")
  assert.equal(f.state.draft, "próximo rascunho")
})
test("delivery failure preserves chat text and permits a new send", async () => {
  const f = fixture()
  f.state.fail = true
  await assert.rejects(f.dictate.sendTranscript("texto atual", "session:local:original"), /envio falhou/)
  assert.equal(f.state.draft, "texto atual")
  f.state.fail = false
  await f.dictate.sendTranscript("texto atual", "session:local:original")
  assert.equal(f.state.draft, "")
})
test("delivery refuses to send into a different conversation", async () => {
  const f = fixture()
  f.state.id = "other"
  await assert.rejects(f.dictate.sendTranscript("texto atual", "session:local:original"), /conversa original/)
  assert.deepEqual(f.requests, [])
  assert.equal(f.state.draft, "texto atual")
})

test("new-chat delivery retries using the same created session", async () => {
  const module = { exports: prepared.run({ require: () => ({}) }) }
  let chat = "texto", fail = true, creates = 0
  const sent = []
  const rt = { S: { Sessions: { Routed: () => null }, System: { RandomId: () => "test" },
    Tabs: { List: () => [{ id: "tab", active: true, kind: "draft", directory: "/project", server: "local" }], Close() {}, Open() {} },
    Composer: { Text: () => chat, SetText: (text) => { chat = text }, Directory: () => "/project", Model: () => null },
    Server: { EncodeUri: (id) => id, RequestAsync: async (_method, url) => {
      if (url === "local:/api/session") { creates++; return { ok: true, json: { data: { id: "created" } } } }
      sent.push(url); return { ok: !fail, error: "falha" }
    } } } }
  const delivery = module.exports.createDelivery(rt)
  const pending = { transcript: "texto", target: "draft:local:/project", submit: true, inserted: true }
  await assert.rejects(delivery.deliver(pending), /falha/)
  assert.equal(chat, "texto")
  fail = false
  await delivery.deliver(pending)
  assert.equal(creates, 1)
  assert.deepEqual(sent, ["local:/api/session/created/prompt", "local:/api/session/created/prompt"])
  assert.equal(chat, "")
})
