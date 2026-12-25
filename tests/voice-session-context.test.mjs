import assert from "node:assert/strict"
import { test } from "node:test"
import { voiceSessionContext } from "../src/gui-ps/voice-session-context.ts"
import { voiceEntryMetadata } from "../src/conversation-timeline.ts"

test("the latest news result retains its ending in the default compact context", () => {
  const news = "Notícias de hoje. ".repeat(200) + "Última notícia: resumo final com a fonte."
  const result = voiceSessionContext([
    { id: "old", type: "assistant", content: [{ type: "text", text: "x".repeat(5000) }] },
    { id: "news", type: "assistant", content: [{ type: "text", text: news }] },
  ])
  assert.equal(result.messages.at(-1).text, news)
  assert.equal(result.messages[0].text.length, 2400)
})

test("session snapshot includes user requests, summaries and tool results without reasoning", () => {
  const result = voiceSessionContext([
    { id: "u1", type: "user", text: "Corrija o cancelamento", files: [{ name: "log", uri: "file:///log" }] },
    { id: "a1", type: "assistant", content: [
      { type: "reasoning", text: "PRIVATE_REASONING" },
      { type: "text", text: "Estou verificando" },
      { type: "tool", name: "shell", state: {
        status: "completed", input: { command: "npm test" },
        content: [{ type: "text", text: "513 testes passaram" }, { type: "image", data: "BINARY" }],
      } },
    ] },
    { id: "c1", type: "compaction", summary: "Decidimos usar Nemotron" },
  ])
  const encoded = JSON.stringify(result)
  for (const text of ["Corrija o cancelamento", "Estou verificando", "npm test", "513 testes passaram", "Decidimos usar Nemotron"]) {
    assert.ok(encoded.includes(text))
  }
  assert.doesNotMatch(encoded, /PRIVATE_REASONING|BINARY/)
  assert.equal(result.omittedMessages, 0)
})

test("bounded context retains the original request, latest summary and recent work", () => {
  const messages = [
    { id: "first", type: "user", text: "Objetivo inicial" },
    ...Array.from({ length: 100 }, (_, i) => ({ id: `u${i}`, type: "user", text: `${i} ${"x".repeat(200)}` })),
    { id: "summary", type: "compaction", summary: "Decisões atuais" },
    { id: "last", type: "assistant", content: [{ type: "text", text: "Estado mais recente" }] },
  ]
  const result = voiceSessionContext(messages, 1200)
  assert.equal(result.messages[0].id, "first")
  assert.ok(result.messages.some(message => message.id === "summary"))
  assert.equal(result.messages.at(-1).id, "last")
  assert.ok(result.omittedMessages > 0)
  assert.ok(result.messages.reduce((size, message) => size + JSON.stringify(message).length, 0) <= 1200)
})

test("default voice snapshot is compact without losing goal, summary or latest result", () => {
  const messages = [
    { id: "goal", type: "user", text: `Objetivo ${"x".repeat(8000)}` },
    { id: "summary", type: "compaction", summary: `Decisões ${"s".repeat(8000)}` },
    ...Array.from({ length: 30 }, (_, i) => ({
      id: `a${i}`, type: "assistant", content: [{ type: "text", text: `Resultado ${i} ${"r".repeat(8000)}` }],
    })),
  ]
  const compact = voiceSessionContext(messages)
  const expanded = voiceSessionContext(messages, 64000)
  assert.ok(JSON.stringify(compact).length < 21000)
  assert.ok(JSON.stringify(expanded).length > JSON.stringify(compact).length)
  assert.equal(compact.messages[0].id, "goal")
  assert.ok(compact.messages.some(message => message.id === "summary"))
  assert.equal(compact.messages.at(-1).id, "a29")
})

test("voice timeline utterances stay out of the chat context snapshot", () => {
  const result = voiceSessionContext([
    { id: "u1", type: "user", text: "Pergunta real do chat" },
    { id: "voice1", type: "synthetic", text: "Fala da conversa por voz", metadata: voiceEntryMetadata("user") },
    { id: "voice2", type: "synthetic", text: "Resposta falada", metadata: voiceEntryMetadata("voice") },
    { id: "notice", type: "synthetic", text: "Aviso normal do sistema", metadata: { source: "goal" } },
    { id: "a1", type: "assistant", content: [{ type: "text", text: "Resposta real do chat" }] },
  ])
  const encoded = JSON.stringify(result)
  assert.ok(encoded.includes("Pergunta real do chat"))
  assert.ok(encoded.includes("Resposta real do chat"))
  assert.ok(encoded.includes("Aviso normal do sistema"))
  assert.doesNotMatch(encoded, /Fala da conversa por voz|Resposta falada/)
})
