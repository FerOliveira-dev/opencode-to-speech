import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const external = ["@opencode/plugin", "@opencode/ui"]
const controllerModule = await prepareCommonJs({ entryPoints: ["src/gui-ps/conversation.ts"], external })
const backendModule = await prepareCommonJs({ entryPoints: ["src/gui-ps/conversation-backend.ts"], external })

const flush = () => new Promise((resolve) => setImmediate(resolve))
const plain = (value) => JSON.parse(JSON.stringify(value))
async function waitFor(check, message = "condição não atingida") {
  const deadline = Date.now() + 1000
  while (!check()) {
    if (Date.now() > deadline) throw new Error(message)
    await flush()
  }
}

function fixture(options = {}) {
  const calls = []
  const requests = []
  const writes = []
  const errors = []
  const handlers = {}
  let spawned = null
  let notify = null
  let exitResolve = null
  let exitDone = false
  let owner = null
  let rpcCalls = []
  let created = 0
  const openedTabs = []
  let modelNotFoundSent = false
  let sessionModel = { id: "original-model", providerID: "provider", variant: "high" }
  const savedHistory = options.savedHistory || []
  const sessionData = options.sessionData || { metadata: { unrelated: "preserved" } }
  const timeline = options.timeline || []
  const inbox = options.inbox || []
  const rt = {
    settings: { enabled: true, tts: { conversationModel: "provider/model" } },
    refresh() {},
    toastError(message) { errors.push(message) },
    async rpc(method, input) {
      rpcCalls.push({ method, input })
      if (method === "voiceHistoryLoad") return { entries: [...savedHistory] }
      if (method === "conversationRuntime") {
        if (options.runtimeDelay) await options.runtimeDelay
        return { program: "/python", args: ["worker.py", "--voice", "aliya"],
          env: { PYTHONUNBUFFERED: "1", VOICE_CONVERSATION_TOKEN: "runtime-token" } }
      }
      if (method === "conversationEnded") return options.cleanupHangs ? new Promise(() => {}) : {}
      if (method === "streamController") {
        if (!options.streamController || options.streamFails) throw new Error(`Unexpected RPC: ${method}`)
        if (options.hangStream) return new Promise(() => {})
        const data = JSON.parse(input.prompt.split("\nDados da conversa:\n")[1])
        const command = options.command || (data.initiative
          ? { action: "speak", say: "Olá, vamos conversar?" }
          : { action: "delegate", task: data.user, say: "" })
        const text = typeof options.streamText === "string" ? options.streamText : JSON.stringify(command)
        const pieces = typeof options.streamChunks === "function"
          ? options.streamChunks(text)
          : Array.isArray(options.streamChunks) ? options.streamChunks : [text]
        for (const delta of pieces) {
          handlers["rpc.opencode-to-speech.rpc.controllerDelta"]?.({
            type: "rpc.opencode-to-speech.rpc.controllerDelta",
            serverId: "local",
            data: { requestID: input.requestID, delta },
          })
        }
        return { text }
      }
      throw new Error(`Unexpected RPC: ${method}`)
    },
    S: {
      Sessions: {
        Routed: () => ({ id: "ses_voice", serverId: "local", directory: "/project" }),
        SetOwner(sessionId, spec) { owner = { sessionId, spec } },
      },
      Tabs: { List: () => [], Open: (spec) => openedTabs.push(spec), Close() {} },
      Composer: {
        Model: () => ({ providerId: "provider", modelId: "model", variant: "fast" }),
        Agent: () => "build",
        Directory: () => "/project",
      },
      System: { RandomId: () => "abc" },
      Server: {
        EncodeUri: (value) => value,
        OnEvent(prefix) {
          return {
            Connect(callback) {
              handlers[prefix] = callback
              return {
                Disconnect() {
                  if (handlers[prefix] === callback) delete handlers[prefix]
                },
              }
            },
          }
        },
        async RequestAsync(method, url, body, opts) {
          requests.push({ method, url, body, opts })
          if (url === "local:/api/session/ses_voice/context") {
            return { ok: true, json: { data: [...(options.context || []), ...timeline] } }
          }
          if (url === "local:/api/session/ses_voice/inbox") {
            return { ok: true, json: { data: inbox } }
          }
          if (url === "local:/api/session/ses_voice/synthetic") {
            const item = {
              id: body.id, sessionID: "ses_voice", type: "synthetic", delivery: body.delivery,
              payload: { text: body.text, description: body.description, metadata: body.metadata },
              time: { created: Date.now() },
            }
            inbox.push(item)
            return { ok: true, json: { data: item } }
          }
          if (url === "local:/api/experimental/generate/text") {
            if (options.generateModelNotFoundOnce && !modelNotFoundSent) {
              modelNotFoundSent = true
              return { ok: false, status: 404, json: { _tag: "ModelNotFoundError", message: "Model not found: provider/model" } }
            }
            if (options.hangGenerate) return new Promise(() => {})
            if (body.prompt.startsWith("VOICE_MODEL_READY:")) {
              return { ok: true, json: { data: { text: "OK" } } }
            }
            const data = JSON.parse(body.prompt.split("\nDados da conversa:\n")[1])
            const command = options.command || (data.initiative
              ? { action: "speak", say: "Olá, vamos conversar?" }
              : { action: "delegate", task: data.user, say: "" })
            return { ok: true, json: { data: { text: JSON.stringify(command) } } }
          }
          if (method === "GET" && url === "local:/api/session/ses_voice") {
            return { ok: true, json: { data: { id: "ses_voice", model: sessionModel, ...sessionData } } }
          }
          if (method === "PATCH" && url === "local:/api/session/ses_voice") {
            sessionData.metadata = body.metadata
            return { ok: true, json: { data: sessionData } }
          }
          if (method === "POST" && url === "local:/api/session/ses_voice/model") {
            if (options.failModelSelection) return { ok: false, error: "selection failed" }
            sessionModel = body.model
            return { ok: true }
          }
          if (url === "local:/api/model") {
            if (options.catalogDelay) await options.catalogDelay
            return { ok: true, json: { data: [{
              id: "model", name: "Model", providerID: "provider", enabled: true,
              variants: [{ id: "none" }, { id: "high" }],
            }] } }
          }
          if (url === "local:/api/session") {
            created++
            return { ok: true, json: { data: { id: "ses_voice" } } }
          }
          if (url.includes("/prompt")) return { ok: true, json: { data: {} } }
          if (url.includes("/interrupt")) return { ok: true, json: { data: { interrupted: true } } }
          return { ok: true, json: { data: {} } }
        },
      },
      Process: {
        Spawn(spec) {
          calls.push({ method: "spawn", spec })
          const exit = new Promise((resolve) => { exitResolve = resolve })
          const child = {
            Output: {
              Connect(callback) {
                notify = callback
                return { Disconnect() { notify = null } }
              },
            },
            WaitAsync: () => exit,
            Write(line) {
              const payload = JSON.parse(line)
              writes.push(payload)
              if (payload.cmd === "stop" && !exitDone && !options.stopHangs) {
                exitDone = true
                exitResolve({ code: 0 })
              }
              return true
            },
            Kill() {
              calls.push({ method: "kill" })
              if (exitDone) return
              exitDone = true
              exitResolve({ code: 137 })
            },
          }
          spawned = child
          return child
        },
      },
    },
  }
  const task = {
    wait: (seconds) => new Promise((resolve) => {
      const timer = setTimeout(resolve, seconds <= 2 || (seconds === 20 && options.expireModel)
        || (seconds === options.expireStartupSeconds) ? 0 : 5000)
      if (seconds !== options.expireStartupSeconds) timer.unref?.()
    }),
  }
  const require = () => ({})
  const controller = controllerModule.run({ task, require }).createConversationController(rt)
  const backend = backendModule.run({ task, require }).createConversationBackend(rt, controller, options.backendOptions || {})
  controller.setBackend(backend)
  return {
    rt, controller, backend, calls, requests, writes, errors, handlers, rpcCalls, timeline, inbox, openedTabs,
    get spawned() { return spawned },
    get connected() { return typeof notify === "function" },
    get owner() { return owner },
    get created() { return created },
    get sessionModel() { return sessionModel },
    emitWorker(event) { notify("stdout", JSON.stringify(event)) },
    emitWorkerChunk(chunk) { notify("stdout", chunk) },
    emitStderr(text) { notify("stderr", text) },
    crash(code = 1) {
      exitDone = true
      exitResolve({ code })
    },
    emitEvent(prefix, event) { handlers[prefix]?.(event) },
  }
}

async function startedFixture(options) {
  const f = fixture(options)
  let startError = null
  let settled = false
  const started = f.controller.start()
  void started.then(() => { settled = true }, (error) => { startError = error; settled = true })
  await waitFor(() => startError || (f.spawned && f.connected), "worker não iniciou")
  if (startError) throw startError
  f.emitWorker({ event: "ready", rate: 16000, aec: true, barge_in: true })
  // Keep the event loop alive until the silent readiness probe completes.
  await waitFor(() => settled, "verificação do modelo não completou")
  if (startError) throw startError
  return f
}

test("voice transcript is buffered without pending notices and restored without prompting the session agent", async () => {
  const sessionData = { metadata: { unrelated: "preserved" } }
  const shared = []
  const first = await startedFixture({ sessionData, inbox: shared, command: { action: "speak", say: "Você prefere azul." } })
  first.emitWorker({ event: "user", text: "Minha cor preferida é azul." })
  await waitFor(() => sessionData.metadata.opencodeToSpeechVoicePending?.entries?.length === 2)
  await first.controller.stop()
  assert.equal(first.requests.some(request => request.url.includes("/prompt")), false)
  assert.equal(first.requests.some(request => request.method === "POST" && request.url.endsWith("/model")), false)
  assert.equal(first.requests.some(request => request.method === "POST" && request.url.endsWith("/synthetic")), false, "casual voice turns stay out of the pending inbox")
  assert.equal(shared.length, 0)
  const buffered = sessionData.metadata.opencodeToSpeechVoicePending.entries
  assert.deepEqual(plain(buffered.map(entry => [entry.role, entry.text])), [
    ["user", "Minha cor preferida é azul."],
    ["voice", "Você prefere azul."],
  ])
  assert.ok(buffered.every(entry => entry.id.startsWith("msg_voice_")))
  assert.equal(sessionData.metadata.unrelated, "preserved")
  const second = await startedFixture({ sessionData, inbox: shared, command: { action: "speak", say: "Azul." } })
  second.emitWorker({ event: "user", text: "Qual é minha cor preferida?" })
  await waitFor(() => second.requests.some(request => request.body?.prompt?.includes("Dados da conversa:")))
  const request = second.requests.find(request => request.body?.prompt?.includes("Dados da conversa:"))
  const data = JSON.parse(request.body.prompt.split("\nDados da conversa:\n")[1])
  assert.deepEqual(data.history, [
    { role: "user", text: "Minha cor preferida é azul." },
    { role: "voice", text: "Você prefere azul." },
  ])
  assert.equal(second.created, 0)
  await second.controller.stop()
})

test("partial transcription streams to inline history without sending model prompts", async () => {
  const partials = []
  const f = await startedFixture({
    backendOptions: { transcriptUpdated: (...values) => partials.push(values) },
  })
  const generated = f.requests.filter(request => request.url.endsWith("/generate/text")).length
  f.emitWorker({ event: "partial", text: "Pode" })
  f.emitWorker({ event: "partial", text: "Pode continuar" })
  assert.deepEqual(partials.slice(-2).map(entry => plain(entry)), [
    ["local", "ses_voice", "Pode"], ["local", "ses_voice", "Pode continuar"],
  ])
  assert.equal(f.requests.filter(request => request.url.endsWith("/generate/text")).length, generated)
  assert.equal(f.requests.some(request => request.url.endsWith("/prompt")), false)
  await f.controller.stop()
  assert.equal(partials.at(-1)[2], "")
})

test("voice controller receives real session messages on its first response", async () => {
  const f = await startedFixture({
    context: [
      { type: "user", text: "Estamos corrigindo o cancelamento da voz." },
      { type: "assistant", content: [{ type: "text", text: "O botão de fechar foi corrigido." }] },
    ],
    command: { action: "speak", say: "Estamos corrigindo a voz." },
  })
  f.emitWorker({ event: "user", text: "Qual é o contexto?" })
  await waitFor(() => f.requests.some(request => request.url.includes("/generate/text") && request.body.prompt.includes("Dados da conversa:")))
  const request = f.requests.find(request => request.url.includes("/generate/text") && request.body.prompt.includes("Dados da conversa:"))
  const data = JSON.parse(request.body.prompt.split("\nDados da conversa:\n")[1])
  assert.equal(data.sessionContext.sessionID, "ses_voice")
  assert.equal(data.sessionContext.directory, "/project")
  assert.equal(data.sessionContext.messages[0].text, "Estamos corrigindo o cancelamento da voz.")
  assert.equal(data.sessionContext.messages[1].text, "O botão de fechar foi corrigido.")
  assert.equal(f.requests.find(request => request.url.endsWith("/context")).opts.directory, "/project")
  await f.controller.stop()
})

test("transient ModelNotFound on first generation is retried and the voice turn completes", async () => {
  const f = await startedFixture({
    generateModelNotFoundOnce: true,
    command: { action: "speak", say: "Olá, tudo bem?" },
  })
  f.emitWorker({ event: "user", text: "Olá", lang: "pt" })
  await waitFor(() => f.writes.some((write) => write.cmd === "assistant-end"), "turno não completou após retry")
  assert.equal(f.requests.filter((request) => request.url.includes("/generate/text")).length, 3)
  await f.controller.stop()
})

test("delegated results keep the bound session context when the UI route changes", async () => {
  for (const routed of [
    null,
    { id: "ses_other", serverId: "other", directory: "/other" },
  ]) {
    const f = await startedFixture()
    f.emitWorker({ event: "user", text: "Pesquise as notícias de hoje" })
    await waitFor(() => f.requests.some(request => request.url.endsWith("/prompt")))
    f.rt.S.Sessions.Routed = () => routed
    f.emitWorker({ event: "status", phase: "listening" })
    const before = f.requests.filter(request => request.url.endsWith("/generate/text")).length
    f.emitEvent("session.text.", {
      type: "session.text.ended", serverId: "local",
      data: { sessionID: "ses_voice", assistantMessageID: "news", ordinal: 0, text: "Pesquisa concluída com fontes." },
    })
    f.emitEvent("session.execution.", {
      type: "session.execution.succeeded", serverId: "local", data: { sessionID: "ses_voice" },
    })
    await waitFor(() => f.requests.filter(request => request.url.endsWith("/generate/text")).length > before)
    const request = f.requests.filter(request => request.url.endsWith("/generate/text")).at(-1)
    const data = JSON.parse(request.body.prompt.split("\nDados da conversa:\n")[1])
    assert.equal(data.sessionContext.sessionID, "ses_voice")
    assert.match(data.user, /Pesquisa concluída com fontes/)
    assert.equal(f.requests.some(request => request.url.includes("ses_other")), false)
    assert.equal(f.errors.length, 0)
    await f.controller.stop()
  }
})

test("voice controller keeps its own model while delegation applies the user's chat selection", async () => {
  const f = await startedFixture()
  assert.equal(f.controller.state.phase, "listening")
  assert.equal(f.owner, null)
  assert.equal(f.created, 0)
  assert.equal(f.requests.some((request) => request.url === "local:/api/session"), false)
  assert.equal(f.calls[0].method, "spawn")
  assert.equal(f.calls[0].spec.program, "/python")
  assert.deepEqual(plain(f.calls[0].spec.args), ["worker.py", "--voice", "aliya"])
  assert.equal(f.calls[0].spec.keepStdin, true)
  assert.equal(f.requests.some(request => request.method === "POST" && request.url.endsWith("/model")), false, "startup must not change the session model")
  f.rt.S.Composer.Model = () => ({ providerId: "chat-provider", modelId: "chat-selected", variant: "medium" })

  f.emitWorker({ event: "user", text: "Olá, agente.", lang: "pt" })
  await waitFor(() => f.requests.some((request) => request.url.includes("/prompt")), "prompt não enviado")
  assert.ok(f.writes.some((write) => write.cmd === "thinking"))
  assert.equal(f.controller.state.phase, "thinking")
  const prompt = f.requests.find((request) => request.url.includes("/prompt"))
  assert.equal(prompt.url, "local:/api/session/ses_voice/prompt")
  assert.equal(prompt.body.text, "Olá, agente.")
  assert.equal(prompt.body.delivery, "steer")
  assert.equal(prompt.body.metadata, undefined, "opaque metadata cannot select the model")
  assert.deepEqual(plain(f.sessionModel), { providerID: "chat-provider", id: "chat-selected", variant: "medium" })
  const switchIndex = f.requests.findIndex(request => request.method === "POST" && request.url.endsWith("/model"))
  assert.ok(switchIndex < f.requests.indexOf(prompt), "apply the user's chat choice before delegation")
  const generated = f.requests.find((request) => request.url.endsWith("/generate/text"))
  assert.deepEqual(plain(generated.body.model), { providerID: "provider", id: "model", variant: "none" })

  const base = { sessionID: "ses_voice", assistantMessageID: "msg_a", ordinal: 0 }
  f.emitEvent("session.text.", { type: "session.text.started", serverId: "local", data: base })
  f.emitEvent("session.text.", { type: "session.text.delta", serverId: "local", data: { ...base, delta: "Olá! " } })
  f.emitEvent("session.text.", { type: "session.text.delta", serverId: "other", data: { ...base, delta: "ignorado" } })
  f.emitEvent("session.text.", { type: "session.text.delta", serverId: "local", data: { ...base, sessionID: "other", delta: "ignorado" } })
  f.emitEvent("session.text.", { type: "session.text.delta", serverId: "local", data: { ...base, delta: "Tudo certo." } })
  assert.equal(f.writes.some((write) => ["Olá! ", "Tudo certo."].includes(write.delta)), false)
  f.emitEvent("session.text.", { type: "session.text.ended", serverId: "local", data: { ...base, text: "Olá! Tudo certo." } })
  assert.equal(f.writes.some((write) => write.delta === "Olá! Tudo certo."), false)

  f.emitWorker({ event: "status", phase: "speaking" })
  await flush()
  assert.equal(f.controller.state.phase, "speaking")
  const writesBeforeCompletion = f.writes.length
  f.emitEvent("session.execution.", { type: "session.execution.succeeded", serverId: "local", data: { sessionID: "ses_voice" } })
  assert.equal(f.writes.length, writesBeforeCompletion, "main completion must not end or cancel the current voice reply")
  f.emitWorker({ event: "status", phase: "listening" })
  await flush()
  assert.ok(f.requests.filter((request) => request.url.endsWith("/generate/text")).length >= 2)
  assert.equal(f.writes.some((write) => write.delta === "Olá! Tudo certo."), false)
  assert.equal(f.errors.length, 0)
})

test("ordinary session messages never hijack a voice conversation", async () => {
  const f = await startedFixture({ command: { action: "speak", say: "Estou ouvindo." } })
  const before = f.writes.length
  for (const [type, fields] of [
    ["session.text.delta", { delta: "Mensagem normal do chat." }],
    ["session.text.ended", { text: "Mensagem normal do chat." }],
  ]) {
    f.emitEvent("session.text.", { type, serverId: "local",
      data: { sessionID: "ses_voice", assistantMessageID: "chat-message", ordinal: 0, ...fields } })
  }
  f.emitEvent("session.execution.", { type: "session.execution.succeeded", serverId: "local", data: { sessionID: "ses_voice" } })
  assert.equal(f.writes.length, before)
  assert.equal(f.controller.state.phase, "listening")
  f.emitWorker({ event: "user", text: "Você ainda está aí?" })
  await waitFor(() => f.writes.some((write) => write.delta === "Estou ouvindo."))
  assert.ok(f.writes.some((write) => write.cmd === "assistant-end"))
})

test("batched partial and final transcript records reach the controller", async () => {
  const f = await startedFixture({ command: { action: "speak", say: "Recebi a pergunta." } })
  f.emitWorkerChunk(
    JSON.stringify({ event: "partial", text: "Leia o resumo" }) + "\n" +
    JSON.stringify({ event: "partial", text: "" }) + "\n" +
    JSON.stringify({ event: "user", text: "Leia o resumo das notícias." }) + "\n")
  await waitFor(() => f.writes.some(write => write.delta === "Recebi a pergunta."))
  const request = f.requests.filter(request => request.url.endsWith("/generate/text")).at(-1)
  assert.equal(JSON.parse(request.body.prompt.split("\nDados da conversa:\n")[1]).user, "Leia o resumo das notícias.")
  await f.controller.stop()
})

test("fragmented final transcript records are retained until complete", async () => {
  const f = await startedFixture({ command: { action: "speak", say: "Recebi inteira." } })
  const record = JSON.stringify({ event: "user", text: "Compare os dois notebooks." })
  f.emitWorkerChunk(record.slice(0, 19))
  await flush()
  assert.equal(f.requests.filter(request => request.url.endsWith("/generate/text")).length, 1)
  f.emitWorkerChunk(record.slice(19) + "\n")
  await waitFor(() => f.writes.some(write => write.delta === "Recebi inteira."))
  const request = f.requests.filter(request => request.url.endsWith("/generate/text")).at(-1)
  assert.equal(JSON.parse(request.body.prompt.split("\nDados da conversa:\n")[1]).user, "Compare os dois notebooks.")
  await f.controller.stop()
})

test("each delegated task uses the latest chat model, never the voice controller model", async () => {
  const f = await startedFixture()
  for (const [modelId, variant] of [["gemma", "medium"], ["another-chat-model", "high"]]) {
    f.rt.S.Composer.Model = () => ({ providerId: "llama-cpp", modelId, variant })
    const before = f.requests.filter(request => request.url.endsWith("/prompt")).length
    f.emitWorker({ event: "user", text: "Consulte a sessão" })
    await waitFor(() => f.requests.filter(request => request.url.endsWith("/prompt")).length > before)
    assert.deepEqual(plain(f.sessionModel), { id: modelId, providerID: "llama-cpp", variant })
  }
  const generations = f.requests.filter(request => request.url.endsWith("/generate/text"))
  assert.ok(generations.every(request => request.body.model.providerID === "provider" && request.body.model.id === "model"))
  await f.controller.stop()
})

test("failed chat model selection never sends a task with the old model", async () => {
  const f = await startedFixture({ failModelSelection: true })
  f.emitWorker({ event: "user", text: "Pesquise um produto" })
  await waitFor(() => f.errors.length > 0)
  assert.equal(f.requests.some(request => request.url.endsWith("/prompt")), false)
  assert.deepEqual(plain(f.sessionModel), { id: "original-model", providerID: "provider", variant: "high" })
  await f.controller.stop()
})

test("a different tab's composer cannot change the bound session model", async () => {
  const f = await startedFixture()
  f.rt.S.Sessions.Routed = () => ({ id: "other-tab", serverId: "local" })
  f.rt.S.Composer.Model = () => ({ providerId: "other", modelId: "unrelated" })
  f.emitWorker({ event: "user", text: "Continue a tarefa na sessão vinculada" })
  await waitFor(() => f.requests.some(request => request.url.endsWith("/prompt")))
  assert.equal(f.requests.some(request => request.method === "POST" && request.url.endsWith("/model")), false)
  assert.equal(f.requests.find(request => request.url.endsWith("/prompt")).url, "local:/api/session/ses_voice/prompt")
  await f.controller.stop()
})

test("barge-in cuts only voice and conversation stays responsive while the main agent works", async () => {
  const options = {}
  const f = await startedFixture(options)
  f.emitWorker({ event: "user", text: "Execute uma tarefa." })
  await waitFor(() => f.requests.some((request) => request.url.endsWith("/prompt")))
  f.emitEvent("session.execution.", {
    type: "session.execution.started", serverId: "local", data: { sessionID: "ses_voice" },
  })
  f.emitEvent("session.text.", {
    type: "session.text.delta", serverId: "local",
    data: { sessionID: "ses_voice", assistantMessageID: "msg_a", ordinal: 0, delta: "Falando..." },
  })
  assert.ok(f.writes.some((write) => write.cmd === "assistant-delta"))

  f.emitWorker({ event: "barge-in" })
  await flush()
  assert.ok(f.writes.some((write) => write.cmd === "assistant-cancel"))
  assert.equal(f.requests.some((request) => request.url.includes("/interrupt")), false)
  await flush()
  assert.equal(f.controller.state.phase, "listening")

  const before = f.writes.filter((write) => write.cmd === "assistant-delta").length
  f.emitEvent("session.text.", {
    type: "session.text.delta", serverId: "local",
    data: { sessionID: "ses_voice", assistantMessageID: "msg_a", ordinal: 0, delta: " resto antigo" },
  })
  assert.equal(f.writes.filter((write) => write.cmd === "assistant-delta").length, before)

  const promptsBefore = f.requests.filter((request) => request.url.includes("/prompt")).length
  options.command = { action: "speak", say: "Estou aqui enquanto o agente trabalha." }
  f.emitWorker({ event: "user", text: "Outra pergunta.", lang: "pt" })
  await waitFor(() => f.writes.some((write) => write.delta === "Estou aqui enquanto o agente trabalha."))
  assert.equal(f.requests.filter((request) => request.url.includes("/prompt")).length, promptsBefore)

  // The old execution's terminal event may arrive after the next prompt.
  const cancels = f.writes.filter((write) => write.cmd === "assistant-cancel").length
  f.emitEvent("session.execution.", {
    type: "session.execution.interrupted", serverId: "local", data: { sessionID: "ses_voice", reason: "user" },
  })
  assert.equal(f.writes.filter((write) => write.cmd === "assistant-cancel").length, cancels)

  // Stale text from the old assistant message stays muted after the new prompt.
  f.emitEvent("session.text.", {
    type: "session.text.delta", serverId: "local",
    data: { sessionID: "ses_voice", assistantMessageID: "msg_a", ordinal: 0, delta: " texto antigo" },
  })
  assert.equal(f.writes.some((write) => write.delta === " texto antigo"), false)

  f.emitEvent("session.execution.", {
    type: "session.execution.started", serverId: "local", data: { sessionID: "ses_voice" },
  })
  f.emitEvent("session.text.", {
    type: "session.text.delta", serverId: "local",
    data: { sessionID: "ses_voice", assistantMessageID: "msg_b", ordinal: 0, delta: "Nova resposta." },
  })
  assert.equal(f.writes.some((write) => write.delta === "Nova resposta."), false)
  const ends = f.writes.filter((write) => write.cmd === "assistant-end").length
  f.emitEvent("session.execution.", {
    type: "session.execution.succeeded", serverId: "local", data: { sessionID: "ses_voice" },
  })
  assert.equal(f.writes.filter((write) => write.cmd === "assistant-end").length, ends)
})

test("startup only probes the model and stays silent until the user speaks", async () => {
  const f = await startedFixture()
  assert.equal(f.writes.some(write => write.cmd === "assistant-delta"), false)
  assert.equal(f.requests.filter(request => request.url.endsWith("/context")).length, 1, "startup only reads the session once to restore voice history")
  f.emitWorker({ event: "idle", first: true })
  await flush()
  assert.equal(f.requests.filter(request => request.url.endsWith("/generate/text")).length, 1)
  assert.equal(f.writes.some(write => write.cmd === "assistant-delta"), false)
  f.emitWorker({ event: "user", text: "Olá" })
  await waitFor(() => f.writes.some(write => write.cmd === "assistant-end"))
  f.emitWorker({ event: "idle", first: false })
  await waitFor(() => f.requests.filter((request) => request.url.endsWith("/generate/text")).length === 3, "retomada não enviada")
  const continuation = f.requests.filter((request) => request.url.endsWith("/generate/text"))[2]
  assert.match(continuation.body.prompt, /ficou em silêncio por alguns segundos/)
  await f.controller.stop()
})

test("a blocked silence initiative logs internally instead of raising a user error", async () => {
  const f = await startedFixture({ command: { action: "delegate", task: "Pesquise de novo.", say: "Certo." } })
  f.emitWorker({ event: "user", text: "O valor está muito barato." })
  await waitFor(() => f.requests.some(request => request.url.includes("/prompt")), "tarefa não delegada")
  await waitFor(() => f.rpcCalls.some(call => call.method === "debugLog" && /controller-settled/.test(String(call.input.message))))
  f.emitWorker({ event: "idle", first: false })
  await waitFor(
    () => f.rpcCalls.some(call => call.method === "debugLog" && /voice initiative stage=blocked/.test(String(call.input.message))),
    "iniciativa bloqueada não registrada",
  )
  assert.equal(f.errors.length, 0, "erro interno de iniciativa não pode virar toast")
  await f.controller.stop()
})

test("stopping during startup cancels the pending start and returns to idle", async () => {
  const f = fixture()
  const starting = f.controller.start()
  await waitFor(() => f.spawned && f.connected, "worker não iniciou")
  assert.equal(f.controller.state.phase, "starting")
  await f.controller.stop()
  await starting
  assert.equal(f.controller.state.phase, "idle")
  assert.ok(f.writes.some((write) => write.cmd === "stop"))
  assert.ok(f.rpcCalls.some((call) => call.method === "conversationEnded"))
})

test("cancelling pending model discovery cannot start an audio worker afterward", async () => {
  let resolve
  const f = fixture({ catalogDelay: new Promise(done => { resolve = done }) })
  const start = f.controller.start()
  await waitFor(() => f.requests.some(request => request.url.endsWith("/api/model")))
  await f.controller.stop()
  resolve()
  await start
  assert.equal(f.controller.state.phase, "idle")
  assert.equal(f.spawned, null)
})

test("pending resident preparation has a local deadline and cannot leave loading stuck", async () => {
  const f = fixture({
    expireStartupSeconds: 35,
    backendOptions: { runtimeInput: () => new Promise(() => {}) },
  })
  await f.controller.start()
  assert.equal(f.controller.state.phase, "error")
  assert.match(f.controller.state.error, /nemotron/)
  assert.equal(f.spawned, null)
})

test("timed-out runtime is revoked when it arrives late and cannot start a worker", async () => {
  let resolve
  const f = fixture({
    expireStartupSeconds: 10,
    runtimeDelay: new Promise(done => { resolve = done }),
  })
  await f.controller.start()
  assert.equal(f.controller.state.phase, "error")
  resolve()
  await waitFor(() => f.rpcCalls.some(call => call.method === "conversationEnded"))
  assert.equal(f.spawned, null)
  assert.equal(f.rpcCalls.find(call => call.method === "conversationEnded").input.token, "runtime-token")
})

test("a second close force-kills an unresponsive worker without waiting for remote cleanup", async () => {
  const f = await startedFixture({ stopHangs: true, cleanupHangs: true })
  const first = f.controller.stop()
  assert.equal(f.controller.state.phase, "stopping")
  await f.controller.stop()
  await first
  assert.ok(f.calls.some(call => call.method === "kill"))
  assert.equal(f.controller.state.phase, "idle")
})

test("an unresponsive model times out during the opening and leaves voice cancellable", async () => {
  const f = fixture({ hangGenerate: true, expireModel: true })
  void f.controller.start()
  await waitFor(() => f.spawned && f.connected, "worker não iniciou")
  f.emitWorker({ event: "ready", rate: 16000, aec: true, barge_in: true })
  // Poll to keep the event loop alive while the mock's unref'd deadline fires;
  // the controller captures the failure as an error phase, not a rejection.
  await waitFor(() => f.controller.state.phase === "error", "abertura não expirou")
  assert.ok(f.errors.some((error) => error.includes("20 segundos")))
  assert.ok(f.errors.some((error) => error.includes("20 segundos")))
  await f.controller.stop()
  assert.equal(f.controller.state.phase, "idle")
})

test("stopping sends stop to the worker and releases the conversation runtime", async () => {
  const f = await startedFixture()
  await f.controller.stop()
  assert.ok(f.writes.some((write) => write.cmd === "stop"))
  assert.equal(f.controller.state.phase, "idle")
  assert.ok(f.rpcCalls.some((call) => call.method === "conversationEnded"))
  assert.deepEqual(plain(f.sessionModel), { id: "original-model", providerID: "provider", variant: "high" })

  // Starting again uses the current session without creating another.
  const restarted = f.controller.start()
  await waitFor(() => f.spawned && f.connected && f.calls.filter((call) => call.method === "spawn").length === 2, "worker não reiniciou")
  f.emitWorker({ event: "ready", rate: 16000 })
  await restarted
  assert.equal(f.created, 0)
})

test("closing voice does not cancel the main agent's delegated work", async () => {
  const f = await startedFixture()
  f.emitWorker({ event: "user", text: "Execute uma tarefa." })
  await waitFor(() => f.requests.some((request) => request.url.endsWith("/prompt")))
  f.emitEvent("session.execution.", {
    type: "session.execution.started", serverId: "local", data: { sessionID: "ses_voice" },
  })
  await f.controller.stop()
  assert.equal(f.requests.some((request) => request.url.endsWith("/interrupt")), false)
  assert.equal(f.controller.state.phase, "idle")
})

test("ending voice preserves a model the user manually selected while it was active", async () => {
  const f = await startedFixture()
  await f.rt.S.Server.RequestAsync("POST", "local:/api/session/ses_voice/model", {
    model: { id: "manual", providerID: "provider", variant: "low" },
  })
  await f.controller.stop()
  assert.deepEqual(plain(f.sessionModel), { id: "manual", providerID: "provider", variant: "low" })
})

test("mute updates the audio worker and resets when the conversation stops", async () => {
  const f = await startedFixture()
  assert.equal(f.controller.state.muted, false)
  f.controller.toggleMuted()
  assert.equal(f.controller.state.muted, true)
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "microphone", muted: true })
  f.controller.toggleMuted()
  assert.equal(f.controller.state.muted, false)
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "microphone", muted: false })
  f.controller.toggleMuted()
  await f.controller.stop()
  assert.equal(f.controller.state.muted, false)
})

test("startup failure never changes the session model", async () => {
  const f = fixture()
  f.rt.S.Process.Spawn = () => { throw new Error("spawn failed") }
  await f.controller.start()
  assert.equal(f.controller.state.phase, "error")
  assert.deepEqual(plain(f.sessionModel), { id: "original-model", providerID: "provider", variant: "high" })
  assert.equal(f.requests.some((request) => request.method === "POST" && request.url.endsWith("/model")), false)
})

test("casual speech stays in voice and never sends a prompt or changes the chat model", async () => {
  const f = await startedFixture({ command: { action: "speak", say: "Tudo bem, e você?" } })
  f.emitWorker({ event: "user", text: "Olá!" })
  await waitFor(() => f.writes.some((write) => write.cmd === "assistant-end"))
  assert.ok(f.writes.some((write) => write.delta === "Tudo bem, e você?"))
  assert.equal(f.requests.some((request) => request.method === "POST"
    && (request.url.endsWith("/prompt") || request.url.endsWith("/model"))), false)
  await f.controller.stop()
  assert.deepEqual(plain(f.sessionModel), { id: "original-model", providerID: "provider", variant: "high" })
})

test("voice controller streams say deltas to synthesis before the JSON finishes", async () => {
  const say = "Olá, tudo bem? Estou aqui para ajudar."
  const f = await startedFixture({
    streamController: true,
    streamChunks: (text) => text.match(/.{1,9}/gs) || [text],
    command: { action: "speak", say },
  })
  const nonStreamingBefore = f.requests.filter((request) => request.url.endsWith("/generate/text")).length
  f.emitWorker({ event: "user", text: "Oi" })
  await waitFor(() => f.writes.some((write) => write.cmd === "assistant-end"), "fala não terminou")
  const deltas = f.writes.filter((write) => write.cmd === "assistant-delta").map((write) => write.delta)
  assert.ok(deltas.length > 1, "esperava vários deltas de fala")
  assert.equal(deltas.join(""), say)
  assert.ok(f.rpcCalls.some((call) => call.method === "streamController"))
  assert.equal(f.requests.filter((request) => request.url.endsWith("/generate/text")).length, nonStreamingBefore)
  assert.equal(f.errors.length, 0)
  await f.controller.stop()
})

test("streaming controller failure falls back to stateless generation", async () => {
  const f = await startedFixture({
    streamFails: true,
    command: { action: "speak", say: "Fallback certo." },
  })
  const nonStreamingBefore = f.requests.filter((request) => request.url.endsWith("/generate/text")).length
  f.emitWorker({ event: "user", text: "Olá" })
  await waitFor(() => f.writes.some((write) => write.cmd === "assistant-end"), "fallback não falou")
  assert.ok(f.writes.some((write) => write.cmd === "assistant-delta" && write.delta === "Fallback certo."))
  assert.ok(f.rpcCalls.some((call) => call.method === "streamController"))
  assert.ok(f.requests.filter((request) => request.url.endsWith("/generate/text")).length > nonStreamingBefore)
  assert.equal(f.errors.length, 0)
  await f.controller.stop()
})

test("playback events drive the orb and settle at zero without microphone activity", async () => {
  const f = await startedFixture()
  f.emitWorker({ event: "playback-level", level: 0.75 })
  assert.equal(f.controller.state.level, 0.75)
  f.emitWorker({ event: "playback-level", level: 0 })
  assert.equal(f.controller.state.level, 0)
  await f.controller.stop()
})

test("live volume changes reach the player without stopping voice or its resident workers", async () => {
  const f = await startedFixture()
  f.controller.setVolume(25)
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "volume", volume: 0.25 })
  f.controller.setVolume(0)
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "volume", volume: 0 })
  f.controller.setVolume(100)
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "volume", volume: 1 })
  assert.equal(f.controller.state.phase, "listening")
  assert.equal(f.writes.some((write) => write.cmd === "stop"), false)
  assert.equal(f.calls.filter((call) => call.method === "spawn").length, 1)
  await f.controller.stop()
})

test("volume changed during startup is reapplied after the audio worker becomes ready", async () => {
  const f = fixture()
  const start = f.controller.start()
  await waitFor(() => f.spawned && f.connected)
  f.controller.setVolume(40)
  f.emitWorker({ event: "ready", rate: 16000 })
  await start
  assert.deepEqual(plain(f.writes.at(-1)), { cmd: "volume", volume: 0.4 })
  assert.equal(f.controller.state.phase, "listening")
  await f.controller.stop()
})

test("conversation without an existing session creates and opens one before starting audio", async () => {
  const f = fixture()
  f.rt.S.Sessions.Routed = () => null
  const started = f.controller.start()
  await waitFor(() => f.spawned && f.connected, "worker não iniciou")
  assert.equal(f.created, 1)
  f.emitWorker({ event: "ready", rate: 16000, aec: true, barge_in: true })
  await started
  assert.equal(f.controller.state.phase, "listening")
  const createRequest = f.requests.find((request) => request.method === "POST" && request.url === "local:/api/session")
  assert.ok(createRequest, "requisição de criação de sessão ausente")
  assert.deepEqual(plain(createRequest.body.location), { directory: "/project" })
  assert.deepEqual(plain(f.openedTabs), [{ sessionId: "ses_voice", server: "local" }])
  assert.equal(f.requests.some((request) => request.url.includes("ses_voice/context")), true)
  assert.equal(f.requests.some((request) => request.method === "POST" && request.url.endsWith("/model")), false)
  await f.controller.stop()
})

test("conversation refuses a configured model that is not in the catalog", async () => {
  const f = fixture()
  f.rt.settings.tts.conversationModel = "provider/thinking-only"
  await f.controller.start()
  assert.equal(f.controller.state.phase, "error")
  assert.match(f.controller.state.error, /Escolha um modelo/)
  assert.equal(f.created, 0)
  assert.equal(f.spawned, null)
})

test("a worker crash shows an error instead of leaving conversation stuck", async () => {
  const f = await startedFixture()
  f.emitStderr("falha fatal no microfone")
  f.crash(1)
  await waitFor(() => f.controller.state.phase === "error", "erro não apareceu")
  assert.match(f.controller.state.error, /falha fatal no microfone/)
  assert.ok(f.errors.some((message) => message.includes("falha fatal no microfone")))
  assert.ok(f.rpcCalls.some((call) => call.method === "conversationEnded"))
})
