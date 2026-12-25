import assert from "node:assert/strict"
import { test } from "node:test"
import { createSessionVoiceHistory, selectVoiceHistory, latestVoiceAnchor } from "../src/gui-ps/session-voice-history.ts"
import { createVoiceDirector } from "../src/gui-ps/voice-director.ts"

test("metadata migration and concurrent writes preserve full history without starting agent", async () => {
  let metadata = { anotherPlugin: { enabled: true } }
  const requests = []
  const S = {
    System: { RandomId: () => "random" },
    Server: { async RequestAsync(method, url, body) {
      requests.push({ method, url, body })
      if (method === "GET") return { ok: true, json: { data: { metadata } } }
      assert.equal(method, "PATCH")
      metadata = body.metadata
      return { ok: true }
    } },
  }
  const legacy = Array.from({ length: 30 }, (_, i) => ({ role: "user", text: `fala ${i}` }))
  const store = createSessionVoiceHistory(S, "/session/bound", {})
  assert.equal((await store.load(async () => legacy)).length, 30)
  await Promise.all([store.append("user", "pergunta"), store.append("voice", "resposta")])
  const reopened = createSessionVoiceHistory(S, "/session/bound", {})
  const restored = await reopened.load(() => { throw new Error("must not use plugin storage again") })
  assert.equal(restored.length, 32)
  assert.equal(restored.at(-1).text, "resposta")
  assert.deepEqual(metadata.anotherPlugin, { enabled: true })
  assert.ok(requests.every(r => r.url === "/session/bound"))
  assert.equal(new Set(restored.slice(-2).map(e => e.id)).size, 2)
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

test("transcript keeps its native message anchor after new chat messages arrive", async () => {
  let anchor = "original-answer"
  let metadata = { opencodeToSpeechVoice: { version: 1, entries: [{ role: "user", text: "Anterior." }] } }
  const S = {
    System: { RandomId: () => "id" },
    Timeline: { Turns: () => [{ role: "assistant", messageId: anchor }] },
    Server: { async RequestAsync(method, _url, body) {
      if (method === "GET") return { ok: true, json: { data: { metadata } } }
      assert.equal(method, "PATCH")
      metadata = body.metadata
      return { ok: true }
    } },
  }
  const store = createSessionVoiceHistory(S, "/session", {}, () => latestVoiceAnchor(S, "session"))
  await store.load(() => { assert.fail("already saved") })
  assert.equal(metadata.opencodeToSpeechVoice.anchorMessageID, "original-answer")
  anchor = "new-answer"
  await store.append("voice", "Nova resposta.")
  assert.equal(metadata.opencodeToSpeechVoice.anchorMessageID, "original-answer")
})
