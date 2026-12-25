import assert from "node:assert/strict"
import { test } from "node:test"
import { createSessionVoiceHistory, selectVoiceHistory, sessionVoiceArchive } from "../src/gui-ps/session-voice-history.ts"
import { createVoiceDirector } from "../src/gui-ps/voice-director.ts"
import { parseVoiceBufferMetadata, voiceEntryMetadata } from "../src/conversation-timeline.ts"

function serverFixture(options = {}) {
  const requests = []
  const inbox = options.inbox || []
  const durable = options.durable || []
  const session = options.session || { metadata: { unrelated: "preserved" } }
  const S = {
    System: { RandomId: () => "random" },
    Server: { async RequestAsync(method, url, body) {
      requests.push({ method, url, body })
      if (method === "GET" && url === "/session/bound/context") {
        if (options.failContext) return { ok: false }
        return { ok: true, json: { data: [...durable, ...(options.context || [])] } }
      }
      if (method === "GET" && url === "/session/bound/inbox") {
        return { ok: true, json: { data: inbox } }
      }
      if (method === "PATCH" && url === "/session/bound") {
        if (options.failWriteOnce) {
          options.failWriteOnce = false
          return { ok: false }
        }
        session.metadata = body.metadata
        return { ok: true, json: { data: session } }
      }
      if (method === "GET" && url === "/session/bound") {
        return { ok: true, json: { data: session } }
      }
      return { ok: true, json: { data: {} } }
    } },
  }
  return { S, requests, inbox, durable, session }
}

test("voice history loads durable, pending and transient buffered turns without running the agent", async () => {
  const session = { metadata: {
    unrelated: "preserved",
    opencodeToSpeechVoicePending: { version: 1, entries: [
      { id: "msg_buffer", role: "user", text: "Pergunta recente." },
      { id: "msg_durable_2", role: "voice", text: "Resposta antiga." },
    ] },
  } }
  const { S, requests } = serverFixture({
    session,
    durable: [
      { id: "msg_durable_1", type: "synthetic", text: "Pergunta antiga.", metadata: voiceEntryMetadata("user") },
      { id: "msg_durable_2", type: "synthetic", text: "Resposta antiga.", metadata: voiceEntryMetadata("voice") },
      { id: "msg_other", type: "synthetic", text: "Outro aviso.", metadata: { source: "goal" } },
      { id: "msg_chat", type: "user", text: "Mensagem do chat." },
    ],
    inbox: [
      { id: "msg_pending", type: "synthetic", payload: { text: "Pergunta pendente.", metadata: voiceEntryMetadata("user") } },
      { id: "msg_durable_2", type: "synthetic", payload: { text: "Resposta antiga.", metadata: voiceEntryMetadata("voice") } },
      { id: "msg_other_inbox", type: "synthetic", payload: { text: "Outro.", metadata: { source: "goal" } } },
    ],
  })
  const store = createSessionVoiceHistory(S, "/session/bound", {}, "bound")
  const restored = await store.load()
  assert.deepEqual(restored.map(entry => [entry.role, entry.text]), [
    ["user", "Pergunta antiga."],
    ["voice", "Resposta antiga."],
    ["user", "Pergunta pendente."],
    ["user", "Pergunta recente."],
  ])
  assert.ok(requests.every(request => request.method === "GET"))
})

test("appending a voice turn buffers it in session metadata without pending timeline notices", async () => {
  const { S, requests, session } = serverFixture()
  const store = createSessionVoiceHistory(S, "/session/bound", { timeout: 15 }, "bound")
  await Promise.all([store.append("user", "Pergunta", "answer-1"), store.append("voice", "Resposta", "answer-1")])
  assert.equal(requests.some(request => request.method === "POST"), false)
  const patches = requests.filter(request => request.method === "PATCH")
  assert.equal(patches.length, 2)
  assert.ok(patches.every(request => request.url === "/session/bound"))
  assert.equal(session.metadata.unrelated, "preserved")
  const buffered = parseVoiceBufferMetadata(session.metadata)
  assert.deepEqual(buffered.map(entry => [entry.role, entry.text]), [
    ["user", "Pergunta"],
    ["voice", "Resposta"],
  ])
  assert.ok(buffered.every(entry => entry.id.startsWith("msg_voice_")))
  assert.ok(buffered.every(entry => entry.anchor === "answer-1"))
  const reopened = createSessionVoiceHistory(S, "/session/bound", { timeout: 15 }, "bound")
  const restored = await reopened.load()
  assert.deepEqual(restored.map(entry => [entry.role, entry.text]), [
    ["user", "Pergunta"],
    ["voice", "Resposta"],
  ])
  assert.ok(restored.every(entry => entry.anchor === "answer-1"))
})

test("failed buffer write surfaces and does not block following utterances", async () => {
  const { S, session } = serverFixture({ failWriteOnce: true })
  const store = createSessionVoiceHistory(S, "/session/bound", {}, "bound")
  await assert.rejects(store.append("user", "primeira"))
  await store.append("user", "segunda")
  assert.deepEqual(parseVoiceBufferMetadata(session.metadata).map(item => item.text), ["segunda"])
})

test("legacy session metadata migrates once into the transient voice buffer", async () => {
  const session = { metadata: {
    unrelated: "preserved",
    opencodeToSpeechVoice: { version: 1, anchorMessageID: "answer", entries: [
      { role: "user", text: "Fala antiga." },
      { role: "voice", text: "Resposta antiga." },
    ] },
  } }
  const { S, requests } = serverFixture({ session })
  const first = createSessionVoiceHistory(S, "/session/bound", {}, "bound")
  assert.deepEqual((await first.load()).map(entry => [entry.role, entry.text]), [
    ["user", "Fala antiga."],
    ["voice", "Resposta antiga."],
  ])
  const patches = requests.filter(request => request.method === "PATCH")
  assert.equal(patches.length, 1)
  assert.equal(requests.some(request => request.method === "POST"), false)
  const buffered = parseVoiceBufferMetadata(session.metadata)
  assert.equal(buffered.length, 2)
  assert.ok(buffered.every(entry => entry.id.startsWith("msg_voice_")))
  assert.equal(session.metadata.opencodeToSpeechVoice, undefined, "legacy archive is replaced by the buffer")
  assert.equal(session.metadata.unrelated, "preserved")
  const second = createSessionVoiceHistory(S, "/session/bound", {}, "bound")
  assert.equal((await second.load()).length, 2)
  assert.equal(requests.filter(request => request.method === "PATCH").length, 1)
})

test("legacy plugin storage is used only when no timeline or metadata history exists", async () => {
  const { S, requests, session } = serverFixture()
  const legacy = async () => [{ role: "user", text: "Do armazenamento antigo." }]
  const store = createSessionVoiceHistory(S, "/session/bound", {}, "bound", legacy)
  assert.deepEqual((await store.load()).map(entry => entry.text), ["Do armazenamento antigo."])
  const patches = requests.filter(request => request.method === "PATCH")
  assert.equal(patches.length, 1)
  assert.equal(parseVoiceBufferMetadata(session.metadata)[0].text, "Do armazenamento antigo.")
})

test("voice retains exchanges beyond twelve entries, including after restoration", async () => {
  const history = [{ role: "user", text: "O nome do meu cachorro é Tobias." }]
  history.push(...Array.from({ length: 30 }, (_, i) => ({ role: "voice", text: `Outro assunto ${i}` })))
  let prompt
  const director = createVoiceDirector({
    history,
    async generate(value) { prompt = value; return '{"action":"speak","say":"Tobias."}' },
    async readSession() { return {} }, speak() {}, async delegate() {}, async interrupt() {},
  })
  await director.respond("Como se chama meu cachorro?")
  const data = JSON.parse(prompt.split("\nDados da conversa:\n")[1])
  assert.equal(data.history.length, 31)
  assert.match(data.history[0].text, /Tobias/)
  assert.equal(data.historyStatus.omittedEntries, 0)
})

test("bounded retrieval recovers older matching exchanges and reports omissions", () => {
  const history = Array.from({ length: 160 }, (_, i) => ({
    role: i % 2 ? "voice" : "user", text: `assunto ${i}: ` + "conversa ".repeat(100),
  }))
  history[20].text = "O orçamento do casamento é quarenta mil."
  const result = selectVoiceHistory(history, "Qual era o orçamento do casamento?")
  assert.ok(result.entries.some(entry => entry.text.includes("quarenta mil")))
  assert.ok(result.omittedEntries > 0)
  assert.ok(JSON.stringify(result.entries).length <= 32000 + result.entries.length + 2)
})

test("controller can expand archived voice context without running the main agent", async () => {
  const history = Array.from({ length: 100 }, (_, i) => ({
    role: "user", text: `Conversa ${i}: ` + "detalhe ".repeat(100),
  }))
  history[30].text = "A pousada reservada se chama Girassol."
  const requests = []
  const spoken = []
  const director = createVoiceDirector({
    history,
    async generate(prompt) {
      requests.push(JSON.parse(prompt.split("\nDados da conversa:\n")[1]))
      return requests.length === 1
        ? '{"action":"read_voice_history","query":"pousada reservada"}'
        : '{"action":"speak","say":"A pousada é Girassol."}'
    },
    async readSession() { return {} }, speak(text) { spoken.push(text) },
    async delegate() { assert.fail("must not delegate") }, async interrupt() { assert.fail("must not interrupt") },
  })
  await director.respond("Qual era o nome mesmo?")
  assert.equal(requests.length, 2)
  assert.ok(requests[1].history.some(entry => entry.text.includes("Girassol")))
  assert.equal(requests[1].toolResults[0].tool, "read_voice_history")
  assert.deepEqual(spoken, ["A pousada é Girassol."])
})

test("recent spoken topic remains explicit when session context contains an older task", async () => {
  let data
  let instructions
  const director = createVoiceDirector({
    history: [
      { role: "user", text: "Pesquise o Ano Novo no Brasil." },
      { role: "agent", text: "Resultado da pesquisa sobre o Ano Novo." },
      { role: "voice", text: "Há festas nas capitais." },
      { role: "user", text: "Qual é o significado da vida?" },
      { role: "voice", text: "O significado pode ser o que você construir." },
      { role: "user", text: "Ah, entendi." },
      { role: "voice", text: "Se precisar de pesquisa, me chame." },
    ],
    async readSession() { return { messages: [{ role: "user", text: "Pesquise o Ano Novo no Brasil." }] } },
    async generate(prompt) {
      ;[instructions] = prompt.split("\nDados da conversa:\n")
      data = JSON.parse(prompt.split("\nDados da conversa:\n")[1])
      return '{"action":"speak","say":"Falávamos sobre o significado da vida."}'
    },
    speak() {}, async delegate() { assert.fail("must not run agent") }, async interrupt() {},
  })
  await director.respond("Qual foi a última coisa que a gente estava falando?")
  assert.equal(data.recentVoiceConversation.at(-4).text, "Qual é o significado da vida?")
  assert.equal(data.recentVoiceConversation.some(entry => entry.role === "agent"), false)
  assert.match(instructions, /Não substitua o último assunto falado por uma tarefa antiga/)
})

test("legacy archive parsing still validates unknown formats", () => {
  assert.deepEqual(sessionVoiceArchive({}).entries, [])
  assert.throws(() => sessionVoiceArchive({ opencodeToSpeechVoice: { version: 9, entries: [] } }), /formato desconhecido/)
})
