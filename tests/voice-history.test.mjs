import assert from "node:assert/strict"
import { test } from "node:test"
import { createVoiceHistoryStore } from "../src/voice-history.ts"

function storage() {
  const data = new Map()
  return { data, async get(key) { return data.get(key) }, async set(key, value) { data.set(key, value) } }
}

test("legacy migration reads the full saved transcript, not only twelve entries", async () => {
  const db = storage()
  const store = createVoiceHistoryStore(db)
  const longText = "fala ".repeat(2000)
  await store.append("local", "session", { role: "user", text: longText })
  await Promise.all(Array.from({ length: 15 }, (_, i) =>
    store.append("local", "session", { role: "voice", text: String(i) })))
  const reopened = createVoiceHistoryStore(db)
  assert.deepEqual((await reopened.load("local", "session")).map(e => e.text),
    [longText, ...Array.from({ length: 15 }, (_, i) => String(i))])
  assert.equal(db.data.get('voice-history:["local","session"]:0').text, longText)
  assert.deepEqual(await reopened.load("remote", "session"), [])
  assert.deepEqual(await reopened.load("local", "other"), [])
})

test("failed writes surface and do not block following entries", async () => {
  const db = storage()
  const set = db.set
  let fail = true
  db.set = async (...args) => {
    if (fail) { fail = false; throw new Error("disk unavailable") }
    return set(...args)
  }
  const store = createVoiceHistoryStore(db)
  await assert.rejects(store.append("local", "s", { role: "user", text: "primeira" }))
  await store.append("local", "s", { role: "user", text: "segunda" })
  assert.equal((await store.load("local", "s"))[0].text, "segunda")
})
