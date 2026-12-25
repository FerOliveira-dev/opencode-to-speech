import assert from "node:assert/strict"
import { test } from "node:test"
import { createVoiceDirector, parseVoiceCommand } from "../src/gui-ps/voice-director.ts"

function fixture(responses) {
  const calls = []
  const director = createVoiceDirector({
    generate: async (prompt) => { calls.push(["generate", prompt]); return responses.shift() },
    readSession: async () => { calls.push(["read"]); return [{ role: "assistant", text: "Build concluído." }] },
    speak: (...args) => calls.push(["speak", ...args]),
    delegate: async (task) => { calls.push(["delegate", task]) },
    interrupt: async () => { calls.push(["interrupt"]) },
  })
  return { director, calls }
}

test("voice handles conversation without touching the main agent", async () => {
  const f = fixture(['{"action":"speak","say":"Olá!"}'])
  await f.director.respond("Olá")
  assert.deepEqual(f.calls.at(-1), ["speak", "Olá!", true])
  assert.equal(f.calls.some(([kind]) => ["delegate", "interrupt"].includes(kind)), false)
})

test("readiness probe generates once without context, speech or session actions", async () => {
  const f = fixture(["OK"])
  await f.director.ready()
  assert.equal(f.calls.length, 1)
  assert.equal(f.calls[0][0], "generate")
  assert.match(f.calls[0][1], /^VOICE_MODEL_READY:/)
})

test("empty readiness response does not mark the model ready", async () => {
  const f = fixture(["  "])
  await assert.rejects(f.director.ready(), /sem conteúdo/)
  assert.equal(f.calls.length, 1)
})

test("requested reading can exceed two thousand characters without delegating again", async () => {
  const news = "Uma notícia confirmada pela sessão. ".repeat(90)
  const f = fixture([JSON.stringify({ action: "speak", say: news })])
  await f.director.respond("Leia o resumo das notícias da sessão")
  assert.deepEqual(f.calls.at(-1), ["speak", news.trim(), true])
  assert.equal(f.calls.some(([kind]) => kind === "delegate"), false)
  const prompt = f.calls.find(([kind]) => kind === "generate")[1]
  assert.match(prompt, /use speak com o conteúdo real/)
  assert.match(prompt, /sem esse limite de\nduas frases/)
})

test("voice delegates tools and action execution to the main session agent", async () => {
  const f = fixture(['{"action":"delegate","task":"Execute os testes do projeto.","say":"Vou pedir ao agente para testar."}'])
  await f.director.respond("Execute os testes")
  assert.deepEqual(f.calls.slice(-2), [
    ["delegate", "Execute os testes do projeto."],
    ["speak", "Vou pedir ao agente para testar.", true],
  ])
})

test("promise-only speech is repaired into a real delegation", async () => {
  const f = fixture([
    '{"action":"speak","say":"Entendi, você quer saber sobre as últimas alterações do projeto. Vou verificar o histórico de atividades para você."}',
    '{"action":"delegate","task":"Verifique e resuma o que foi feito recentemente no projeto.","say":"Vou verificar isso na sessão."}',
  ])
  await f.director.respond("O que foi feito no projeto?")
  const generated = f.calls.filter(([kind]) => kind === "generate")
  assert.equal(generated.length, 2)
  assert.match(generated[0][1], /O que foi feito no projeto\?/)
  assert.match(generated[0][1], /"action":"delegate"/)
  const repair = JSON.parse(generated[1][1].split("\nDados da conversa:\n")[1])
  assert.match(repair.formatRepair.instruction, /delegate/)
  assert.deepEqual(f.calls.slice(-2), [
    ["delegate", "Verifique e resuma o que foi feito recentemente no projeto."],
    ["speak", "Vou verificar isso na sessão.", true],
  ])
  assert.equal(f.calls.some(([kind, text]) => kind === "speak" && /Vou verificar o histórico/.test(String(text))), false)
})

test("repeated future promises never claim an action was scheduled without acting", async () => {
  const f = fixture([
    '{"action":"speak","say":"Vou verificar o histórico para você."}',
    '{"action":"speak","say":"Já vou consultar isso."}',
  ])
  await f.director.respond("O que foi feito no projeto?")
  assert.equal(f.calls.filter(([kind]) => kind === "generate").length, 2)
  assert.equal(f.calls.some(([kind]) => kind === "delegate"), false)
  assert.deepEqual(f.calls.at(-1), ["speak", "Não consegui executar essa ação agora. Pode repetir o pedido?", true])
})

test("controller instructions expose delegation instead of claiming tools are unavailable", async () => {
  const f = fixture(['{"action":"delegate","task":"Pesquise as notícias atuais com fontes.","say":"Vou pesquisar pela sessão."}'])
  await f.director.respond("Quais são as notícias de hoje?")
  const prompt = f.calls.find(([kind]) => kind === "generate")[1]
  assert.match(prompt, /TEM acesso indireto às ferramentas pela ação delegate/)
  assert.match(prompt, /Só relate indisponibilidade ou recusa/)
  assert.match(prompt, /Pesquise notícias atuais na internet/)
  assert.deepEqual(f.calls.at(-2), ["delegate", "Pesquise as notícias atuais com fontes."])
})

test("voice can consult current-session context before responding", async () => {
  const f = fixture(['{"action":"read_session"}', '{"action":"speak","say":"O build terminou."}'])
  await f.director.respond("Como está o build?")
  assert.ok(f.calls.some(([kind]) => kind === "read"))
  assert.match(f.calls.filter(([kind]) => kind === "generate")[1][1], /Build concluído/)
  assert.deepEqual(f.calls.at(-1), ["speak", "O build terminou.", true])
  const data = JSON.parse(f.calls.filter(([kind]) => kind === "generate")[1][1].split("\nDados da conversa:\n")[1])
  assert.deepEqual(data.toolResults, [{ tool: "read_session", refreshed: true }])
  assert.equal(f.calls.filter(([kind]) => kind === "generate")[1][1].split("Build concluído.").length - 1, 1)
})

test("initial context is compact and explicit context requests can expand it", async () => {
  const reads = []
  const replies = ['{"action":"read_session"}', '{"action":"speak","say":"Certo."}']
  const director = createVoiceDirector({
    readSession: async expanded => { reads.push(!!expanded); return [] },
    generate: async () => replies.shift(),
    speak() {},
    delegate: async () => {},
    interrupt: async () => {},
  })
  await director.respond("Preciso de mais detalhes")
  assert.deepEqual(reads, [false, true])
})

test("voice stop command invokes the session interrupt tool", async () => {
  const f = fixture(['{"action":"interrupt","say":"Parei a execução."}'])
  await f.director.respond("Pare a execução")
  assert.deepEqual(f.calls.slice(-2), [["interrupt"], ["speak", "Parei a execução.", true]])
})

test("silence never authorizes delegation or interruption", async () => {
  for (const action of ["delegate", "interrupt"]) {
    const f = fixture([JSON.stringify({ action, task: "do something", say: "ok" })])
    await assert.rejects(f.director.respond("silêncio", true), /não pode executar ações/)
    assert.equal(f.calls.some(([kind]) => ["delegate", "interrupt"].includes(kind)), false)
  }
})

test("barge-in invalidates a pending controller answer before any action or speech", async () => {
  let done
  const calls = []
  const director = createVoiceDirector({
    generate: () => new Promise(resolve => { done = resolve }),
    readSession: async () => [],
    speak: () => calls.push("speak"),
    delegate: async () => calls.push("delegate"),
    interrupt: async () => calls.push("interrupt"),
  })
  const pending = director.respond("uma tarefa")
  await Promise.resolve()
  director.cancel()
  done('{"action":"delegate","task":"old task","say":"ok"}')
  await pending
  assert.deepEqual(calls, [])
})

test("a newer utterance keeps earlier speech whose response was superseded", async () => {
  const prompts = []
  let releaseFirst
  const spoken = []
  const director = createVoiceDirector({
    readSession: async () => [],
    generate: async prompt => {
      prompts.push(prompt)
      if (prompts.length === 1) return new Promise(resolve => { releaseFirst = resolve })
      return '{"action":"speak","say":"Entendi as duas partes."}'
    },
    speak: text => spoken.push(text),
    delegate: async () => {},
    interrupt: async () => {},
  })
  const first = director.respond("Quero comparar dois notebooks.")
  await Promise.resolve()
  director.cancel()
  await director.respond("Um deles precisa ter 32 GB de memória.")
  const data = JSON.parse(prompts[1].split("\nDados da conversa:\n")[1])
  assert.ok(data.history.some(item => item.role === "user" && item.text === "Quero comparar dois notebooks."))
  assert.equal(data.user, "Um deles precisa ter 32 GB de memória.")
  assert.equal(data.history.some(item => item.text === data.user), false, "current speech is not duplicated")
  releaseFirst('{"action":"speak","say":"Resposta antiga."}')
  await first
  assert.deepEqual(spoken, ["Entendi as duas partes."])
})

test("every voice response receives fresh session context before generation", async () => {
  let reads = 0
  const prompts = []
  const director = createVoiceDirector({
    readSession: async () => ({ messages: [{ role: "user", text: `Pedido da sessão ${++reads}` }] }),
    generate: async prompt => { prompts.push(prompt); return '{"action":"speak","say":"Certo."}' },
    speak() {},
    delegate: async () => {},
    interrupt: async () => {},
  })
  await director.respond("O que estamos fazendo?")
  await director.respond("E agora?")
  assert.equal(reads, 2)
  assert.match(prompts[0], /Pedido da sessão 1/)
  assert.match(prompts[1], /Pedido da sessão 2/)
})

test("cancelling context discovery prevents generation and speech", async () => {
  let resolve
  const calls = []
  const director = createVoiceDirector({
    readSession: () => new Promise(done => { resolve = done }),
    generate: async () => { calls.push("generate"); return '{"action":"speak","say":"antiga"}' },
    speak: () => calls.push("speak"),
    delegate: async () => {},
    interrupt: async () => {},
  })
  const pending = director.respond("contexto")
  director.cancel()
  resolve([])
  await pending
  assert.deepEqual(calls, [])
})

test("failed context retrieval does not silently generate a context-free answer", async () => {
  let generated = false
  const director = createVoiceDirector({
    readSession: async () => { throw new Error("Contexto indisponível") },
    generate: async () => { generated = true; return "" },
    speak() {},
    delegate: async () => {},
    interrupt: async () => {},
  })
  await assert.rejects(director.respond("Como está?"), /Contexto indisponível/)
  assert.equal(generated, false)
})

test("voice rejects malformed or unbounded tool commands", () => {
  for (const value of ["oops", "[]", '{"action":"shell","task":"rm"}', '{"action":"delegate"}', '{"action":"speak"}']) {
    assert.throws(() => parseVoiceCommand(value))
  }
})

test("plain-text controller answers are retried once with context and original request", async () => {
  const f = fixture(["Sim, tenho o contexto.", '{"action":"speak","say":"Estamos corrigindo a voz."}'])
  await f.director.respond("Você tem o contexto?")
  const prompts = f.calls.filter(([kind]) => kind === "generate")
  assert.equal(prompts.length, 2)
  const retry = JSON.parse(prompts[1][1].split("\nDados da conversa:\n")[1])
  assert.equal(retry.user, "Você tem o contexto?")
  assert.match(JSON.stringify(retry.sessionContext), /Build concluído/)
  assert.equal(retry.formatRepair.rejectedResponse, "Sim, tenho o contexto.")
  assert.deepEqual(f.calls.at(-1), ["speak", "Estamos corrigindo a voz.", true])
})

test("repeated invalid output closes the voice turn safely without executing actions", async () => {
  const f = fixture(["Sim, executei.", '{"action":"shell","task":"qualquer comando"}'])
  await f.director.respond("Faça a tarefa")
  assert.equal(f.calls.filter(([kind]) => kind === "generate").length, 2)
  assert.equal(f.calls.some(([kind]) => kind === "delegate" || kind === "interrupt"), false)
  assert.deepEqual(f.calls.at(-1), ["speak", "Não consegui preparar essa resposta. Pode tentar de novo?", true])
})

test("streaming speech emits safe say deltas before the JSON finishes", async () => {
  const calls = []
  const pieces = ['{"action":"speak","say":"Ol', 'á, tudo bem? ', 'Estou aqui ', 'para ajudar."}']
  const director = createVoiceDirector({
    generate: async (_prompt, options) => {
      for (const piece of pieces) {
        options?.onDelta?.(piece)
        await Promise.resolve()
      }
      return pieces.join("")
    },
    readSession: async () => [],
    speakDelta: (text) => calls.push(["delta", text]),
    cancelSpeech: () => calls.push(["cancel"]),
    speak: (text, final) => calls.push(["speak", text, final]),
    delegate: async () => {},
    interrupt: async () => {},
  })
  await director.respond("Oi")
  const deltas = calls.filter(([kind]) => kind === "delta")
  assert.ok(deltas.length > 1, "safe say text should stream in multiple chunks")
  assert.equal(deltas.map(([, text]) => text).join(""), "Olá, tudo bem? Estou aqui para ajudar.")
  assert.deepEqual(calls.at(-1), ["speak", "", true])
  assert.equal(calls.some(([kind]) => kind === "cancel"), false)
})

test("streaming waits for the confirmed action and never speaks delegate say early", async () => {
  let onDelta
  let resolve
  const calls = []
  const director = createVoiceDirector({
    generate: (_prompt, options) => {
      onDelta = options?.onDelta
      return new Promise((done) => { resolve = done })
    },
    readSession: async () => [],
    speakDelta: (text) => calls.push(["delta", text]),
    cancelSpeech: () => calls.push(["cancel"]),
    speak: (text, final) => calls.push(["speak", text, final]),
    delegate: async (task) => calls.push(["delegate", task]),
    interrupt: async () => {},
  })
  const pending = director.respond("Pesquise algo")
  await Promise.resolve()
  onDelta('{"action":"dele')
  onDelta('gate","task":"Pesquise algo","say":"Vou pes')
  assert.equal(calls.some(([kind]) => kind === "delta"), false)
  const full = '{"action":"delegate","task":"Pesquise algo","say":"Vou pesquisar isso."}'
  onDelta(full)
  resolve(full)
  await pending
  assert.equal(calls.some(([kind]) => kind === "delta"), false)
  assert.deepEqual(calls.slice(-2), [
    ["delegate", "Pesquise algo"],
    ["speak", "Vou pesquisar isso.", true],
  ])
})

test("streaming future-action speech cancels partial safe audio and repairs", async () => {
  const calls = []
  let attempts = 0
  const director = createVoiceDirector({
    generate: async (_prompt, options) => {
      attempts++
      const pieces = attempts === 1
        ? ['{"action":"speak","say":"Entendi. ', 'Vou verificar isso."}']
        : ['{"action":"speak","say":"', 'Tudo certo por aqui."}']
      for (const piece of pieces) options?.onDelta?.(piece)
      return pieces.join("")
    },
    readSession: async () => [],
    speakDelta: (text) => calls.push(["delta", text]),
    cancelSpeech: () => calls.push(["cancel"]),
    speak: (text, final) => calls.push(["speak", text, final]),
    delegate: async () => {},
    interrupt: async () => {},
  })
  await director.respond("O que foi feito?")
  assert.equal(attempts, 2)
  assert.ok(calls.some(([kind, text]) => kind === "delta" && text === "Entendi."))
  assert.ok(calls.some(([kind]) => kind === "cancel"))
  assert.equal(calls.some(([kind, text]) => kind === "delta" && /Vou verificar/.test(String(text))), false)
  assert.equal(calls.some(([kind, text]) => kind === "speak" && /Vou verificar/.test(String(text))), false)
  assert.deepEqual(calls.at(-1), ["speak", "", true])
})

test("streaming decodes JSON escapes incrementally without speaking garbage", async () => {
  const calls = []
  const pieces = ['{"action":"speak","say":"Linha 1.\\', 'nLinha 2 \\"citada\\".','"}']
  const director = createVoiceDirector({
    generate: async (_prompt, options) => {
      for (const piece of pieces) {
        options?.onDelta?.(piece)
        await Promise.resolve()
      }
      return pieces.join("")
    },
    readSession: async () => [],
    speakDelta: (text) => calls.push(["delta", text]),
    cancelSpeech: () => calls.push(["cancel"]),
    speak: (text, final) => calls.push(["speak", text, final]),
    delegate: async () => {},
    interrupt: async () => {},
  })
  await director.respond("Fale")
  const spoken = calls.filter(([kind]) => kind === "delta").map(([, text]) => text).join("")
  assert.equal(spoken, 'Linha 1.\nLinha 2 "citada".')
  assert.deepEqual(calls.at(-1), ["speak", "", true])
})

test("streaming keeps the session snapshot in a stable system message and only the tail in user content", async () => {
  let captured
  const director = createVoiceDirector({
    history: [{ role: "user", text: "Oi" }, { role: "voice", text: "Olá!" }],
    readSession: async () => ({ messages: [{ id: "m1", role: "assistant", text: "Resultado da sessão" }], omittedMessages: 0 }),
    async generate(prompt, options) {
      captured = { prompt, ...options }
      options?.onDelta?.('{"action":"speak","say":"Certo."}')
      return '{"action":"speak","say":"Certo."}'
    },
    speakDelta() {}, speak() {}, async delegate() {}, async interrupt() {},
  })
  await director.respond("Pergunta nova")
  assert.match(captured.system, /Resultado da sessão/)
  assert.match(captured.system, /Você é o controlador de voz/)
  assert.doesNotMatch(captured.system, /Pergunta nova/)
  assert.doesNotMatch(captured.user, /Resultado da sessão/)
  assert.match(captured.user, /Pergunta nova/)
  const streamed = JSON.parse(captured.user.split("Dados da conversa:\n")[1])
  assert.equal(streamed.sessionContext, undefined)
  assert.equal(streamed.user, "Pergunta nova")
  assert.ok(captured.prompt.includes("Resultado da sessão"), "fallback keeps the full combined prompt")
})

test("audio tags in previous replies are stripped from the prompt and stored history", async () => {
  let captured
  const stored = []
  const director = createVoiceDirector({
    history: [{ role: "voice", text: "Olá! <chuckle> Tudo bem?" }],
    remember: (role, text) => stored.push([role, text]),
    readSession: async () => ({ messages: [{ id: "m1", role: "assistant", text: "Nota <laugh> da sessão" }] }),
    async generate(prompt, options) {
      captured = { prompt, ...options }
      options?.onDelta?.('{"action":"speak","say":"Certo!"}')
      return '{"action":"speak","say":"Certo!"}'
    },
    speakDelta() {}, speak() {}, async delegate() {}, async interrupt() {},
  })
  await director.respond("Pergunta nova")
  assert.doesNotMatch(captured.system, /Nota <laugh>/)
  assert.doesNotMatch(captured.user, /<chuckle>/)
  assert.match(captured.system, /Nota da sessão/)
  assert.doesNotMatch(stored.map(([, text]) => text).join(" "), /<chuckle>/)
})

test("cancelling a format repair prevents its eventual action", async () => {
  let done
  let repairStarted
  const started = new Promise(resolve => { repairStarted = resolve })
  const calls = []
  let requests = 0
  const director = createVoiceDirector({
    readSession: async () => [],
    generate: async () => {
      if (++requests === 1) return "Sim"
      repairStarted()
      return new Promise(resolve => { done = resolve })
    },
    speak: () => calls.push("speak"),
    delegate: async () => calls.push("delegate"),
    interrupt: async () => calls.push("interrupt"),
  })
  const pending = director.respond("Faça a tarefa")
  await started
  director.cancel()
  done('{"action":"delegate","task":"tarefa","say":"Certo"}')
  await pending
  assert.deepEqual(calls, [])
})
