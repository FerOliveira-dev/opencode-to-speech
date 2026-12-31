import assert from "node:assert/strict"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { assistantTurnID, lastAssistantText, selectedAssistantText, selectedMessageText } =
  await importBuild({ entryPoints: ["src/sessions/messages.ts"] })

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

test("the last-reply selection skips reasoning-only and blank assistant steps", () => {
  const messages = [
    { id: "u1", type: "user", content: [{ type: "text", text: "olá" }] },
    { id: "a1", type: "assistant", content: [{ type: "text", text: "primeira" }] },
    { id: "a2", type: "assistant", content: [{ type: "reasoning", text: "pensando" }] },
    { id: "a3", type: "assistant", content: [{ type: "text", text: "   " }] },
    { id: "a4", type: "assistant", content: [{ type: "text", text: "última" }] },
  ]
  assert.deepEqual(lastAssistantText(messages), { messageID: "a4", text: "última" })
})

test("the last-reply selection joins every text part of the winning message", () => {
  const messages = [
    { id: "a1", type: "assistant", content: [{ type: "text", text: "parte um" }, { type: "text", text: "" }, { type: "text", text: "parte dois" }] },
  ]
  assert.deepEqual(lastAssistantText(messages), { messageID: "a1", text: "parte um\n\nparte dois" })
})

test("an empty session or one without assistant replies has no last reply", () => {
  assert.equal(lastAssistantText([]), undefined)
  assert.equal(lastAssistantText([
    { id: "u1", type: "user", content: [{ type: "text", text: "olá" }] },
    { id: "a1", type: "assistant", content: [{ type: "reasoning", text: "sem texto" }] },
  ]), undefined)
})

test("the assistant turn anchors the first assistant step since the last user turn", () => {
  const messages = [
    { id: "u1", type: "user" },
    { id: "t1", type: "assistant" },
    { id: "t2", type: "assistant" },
    { id: "note1", type: "note" },
    { id: "t3", type: "assistant" },
  ]
  assert.equal(assistantTurnID(messages, "t1"), "t1")
  assert.equal(assistantTurnID(messages, "t2"), "t1")
  assert.equal(assistantTurnID(messages, "t3"), "t3")
  assert.equal(assistantTurnID(messages, "missing"), undefined)
})
