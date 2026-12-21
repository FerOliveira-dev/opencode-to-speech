import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { importBuild } from "./helpers/build-module.mjs"
import { setupSupported } from "../src/local-setup.ts"

const { loadSettings, selectedAssistantText, selectedMessageText } = await importBuild({ entryPoints: ["src/service.ts"] })

test("fresh plugin settings adopt the STT engine chosen during setup while preserving saved settings", async () => {
  const root = mkdtempSync(join(tmpdir(), "voice-settings-selection-"))
  const previousHome = process.env.HOME
  try {
    process.env.HOME = root
    const models = join(root, ".local/share/opencode/voice-models")
    mkdirSync(models, { recursive: true })
    const fresh = { storage: { get: async () => null, set: async () => {} } }
    const existing = { storage: { get: async () => ({ stt: { provider: "openrouter" } }), set: async () => {} } }

    assert.equal((await loadSettings(fresh)).stt.provider, "whisper")
    writeFileSync(join(models, "stt.json"), '{"provider":"nemotron"}')
    const expected = setupSupported(process.platform, process.arch) ? "nemotron" : "whisper"
    assert.equal((await loadSettings(fresh)).stt.provider, expected)
    assert.equal((await loadSettings(existing)).stt.provider, "openrouter")
  } finally {
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
    rmSync(root, { recursive: true, force: true })
  }
})

test("read-aloud selects the exact older response and text ordinal, not the latest reply or reasoning", () => {
  const messages = [
    { id: "old", type: "assistant", content: [{ type: "reasoning", text: "private thought" }, { type: "text", text: "first" }, { type: "text", text: "second" }] },
    { id: "user", type: "user", content: [{ type: "text", text: "user text" }] },
    { id: "new", type: "assistant", content: [{ type: "text", text: "latest" }] },
  ]
  assert.deepEqual(selectedAssistantText(messages, "old:text:1"), { messageID: "old", text: "second" })
  assert.equal(selectedAssistantText(messages, "old:reasoning:0"), undefined)
  assert.equal(selectedAssistantText(messages, "old:text:2"), undefined)
  assert.equal(selectedAssistantText(messages, "missing:text:0"), undefined)
  assert.equal(selectedAssistantText(messages, "user:text:0"), undefined)
})

test("read-aloud selects one message by id, so replies before the last compaction still work", () => {
  const message = { id: "old", type: "assistant", content: [{ type: "reasoning", text: "private thought" }, { type: "text", text: "first" }, { type: "text", text: "second" }] }
  assert.deepEqual(selectedMessageText(message, "old:text:1"), { messageID: "old", text: "second" })
  assert.equal(selectedMessageText(message, "old:reasoning:0"), undefined)
  assert.equal(selectedMessageText(message, "old:text:2"), undefined)
  assert.equal(selectedMessageText(message, "other:text:0"), undefined)
  assert.equal(selectedMessageText(undefined, "old:text:0"), undefined)
  assert.equal(selectedMessageText({ id: "old", type: "user", content: [{ type: "text", text: "user" }] }, "old:text:0"), undefined)
})
