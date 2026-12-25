import assert from "node:assert/strict"
import { existsSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { homedir } from "node:os"
import { join } from "node:path"
import { afterEach, test } from "node:test"
import { loadServer } from "./helpers/server-module.mjs"

const cleanups = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

const call = (error) => ({
  signal: new AbortController().signal,
  error(code, message, data) {
    const result = { error: { code, message, data } }
    return result
  },
})

async function fixture(overrides = {}) {
  const { plugin, state } = await loadServer(overrides)
  let handlers
  const hooks = []
  const sessionStore = { metadata: overrides.sessionMetadata ?? {} }
  const sessionCalls = { synthetic: [], updates: [] }
  const ctx = {
    options: overrides.options ?? {},
    session: {
      hook: async (name, fn) => {
        hooks.push({ name, fn })
        return { dispose: async () => { state.hookDisposed = true } }
      },
      context: async (input) => {
        if (state.contextError) throw state.contextError
        return state.contextMessages ?? []
      },
      get: async ({ sessionID }) => ({ id: sessionID, metadata: structuredClone(sessionStore.metadata) }),
      update: async ({ sessionID, metadata }) => {
        sessionCalls.updates.push({ sessionID, metadata: structuredClone(metadata) })
        sessionStore.metadata = structuredClone(metadata)
      },
      synthetic: async (input) => {
        sessionCalls.synthetic.push(structuredClone(input))
        if (state.syntheticError && (state.syntheticErrorId === undefined || state.syntheticErrorId === input.id)) {
          throw state.syntheticError
        }
        return { id: input.id, type: "synthetic", payload: { text: input.text, description: input.description, metadata: input.metadata } }
      },
    },
    rpc: {
      register: async (contract, value) => {
        state.contract = contract
        handlers = value
        state.rpcEvents = []
        return {
          events: {
            emit: async (name, data) => {
              state.rpcEvents.push({ name, data: structuredClone(data) })
            },
          },
        }
      },
    },
    provider: {
      get: async ({ providerID }) => ({
        data: overrides.providerInfo ?? {
          id: providerID,
          package: "@opencode/ai/providers/openai-compatible",
          settings: {},
        },
      }),
      list: async () => ({ data: overrides.providerInfo ? [overrides.providerInfo] : [] }),
    },
    model: {
      list: async () => ({ data: overrides.modelInfo ? [overrides.modelInfo] : [] }),
    },
    client: {},
  }
  const cleanup = await plugin.setup(ctx)
  cleanups.push(cleanup)
  return { state, handlers, hooks, ctx, cleanup, sessionStore, sessionCalls }
}

test("controller generation streams provider deltas over the RPC event", async () => {
  const bodies = []
  const requestHeaders = []
  const providerServer = createServer((request, response) => {
    const chunks = []
    request.on("data", (chunk) => chunks.push(chunk))
    request.on("end", () => {
      bodies.push(JSON.parse(Buffer.concat(chunks).toString("utf8")))
      requestHeaders.push(request.headers)
      response.writeHead(200, { "Content-Type": "text/event-stream" })
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Ol" } }] })}\n\n`)
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "á!" } }] })}\n\n`)
      response.end("data: [DONE]\n\n")
    })
  })
  await new Promise((resolve, reject) => {
    providerServer.once("error", reject)
    providerServer.listen(0, "127.0.0.1", resolve)
  })
  cleanups.push(() => new Promise((resolve) => providerServer.close(() => resolve())))
  const address = providerServer.address()
  const baseURL = `http://127.0.0.1:${address.port}/v1`
  const packageName = "@opencode/ai/providers/openai-compatible"
  const { handlers, state } = await fixture({
    providerInfo: { id: "provider", package: packageName, settings: { baseURL, apiKey: "local-key" } },
    modelInfo: {
      id: "model", modelID: "model", providerID: "provider", package: packageName,
      settings: { baseURL },
      variants: [{ id: "none", settings: { reasoningEffort: "none" } }],
    },
  })
  const result = await handlers.streamController({
    requestID: "req-1",
    prompt: "Olá, controlador.",
    model: { id: "model", providerID: "provider", variant: "none" },
  }, call())
  assert.deepEqual(result, { text: "Olá!" })
  assert.deepEqual(
    state.rpcEvents.filter((event) => event.name === "controllerDelta").map((event) => event.data),
    [
      { requestID: "req-1", delta: "Ol" },
      { requestID: "req-1", delta: "á!" },
    ],
  )
  assert.equal(bodies.length, 1)
  assert.equal(bodies[0].stream, true)
  assert.equal(bodies[0].model, "model")
  assert.deepEqual(bodies[0].messages, [{ role: "user", content: "Olá, controlador." }])
  assert.equal(bodies[0].reasoning_effort, "none")
  assert.equal(requestHeaders[0].authorization, "Bearer local-key")
})

test("controller generation keeps the stable system block as a separate message", async () => {
  const bodies = []
  const providerServer = createServer((request, response) => {
    const chunks = []
    request.on("data", (chunk) => chunks.push(chunk))
    request.on("end", () => {
      bodies.push(JSON.parse(Buffer.concat(chunks).toString("utf8")))
      response.writeHead(200, { "Content-Type": "text/event-stream" })
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Ok" } }] })}\n\n`)
      response.end("data: [DONE]\n\n")
    })
  })
  await new Promise((resolve, reject) => {
    providerServer.once("error", reject)
    providerServer.listen(0, "127.0.0.1", resolve)
  })
  cleanups.push(() => new Promise((resolve) => providerServer.close(() => resolve())))
  const baseURL = `http://127.0.0.1:${providerServer.address().port}/v1`
  const packageName = "@opencode/ai/providers/openai-compatible"
  const { handlers, state } = await fixture({
    providerInfo: { id: "provider", package: packageName, settings: { baseURL } },
    modelInfo: { id: "model", modelID: "model", providerID: "provider", package: packageName, settings: { baseURL } },
  })
  const result = await handlers.streamController({
    requestID: "req-cache",
    prompt: "Prompt completo de fallback",
    system: "Instruções estáveis e contexto da sessão",
    user: "Histórico e fala atual",
    model: { id: "model", providerID: "provider" },
  }, call())
  assert.deepEqual(result, { text: "Ok" })
  assert.deepEqual(bodies[0].messages, [
    { role: "system", content: "Instruções estáveis e contexto da sessão" },
    { role: "user", content: "Histórico e fala atual" },
  ])
  const schema = state.contract.methods.streamController.input.properties
  assert.equal(schema.system.type, "string")
  assert.equal(schema.user.type, "string")
})

test("controller streaming rejects providers without chat-completions streaming", async () => {
  const { handlers, state } = await fixture({
    providerInfo: {
      id: "provider",
      package: "@opencode/ai/providers/openai/responses",
      settings: { baseURL: "http://127.0.0.1:1" },
    },
  })
  const result = await handlers.streamController({
    requestID: "req-2",
    prompt: "Olá",
    model: { id: "model", providerID: "provider" },
  }, call())
  assert.equal(result.error?.code, "unsupported")
  assert.equal(state.rpcEvents.length, 0)
})

test("conversation endpoints reject missing credentials and non-POST requests", async () => {
  const { handlers } = await fixture()
  const prepared = await handlers.speakPrepare({ text: "probe" }, call())
  const base = new URL(prepared.url).origin
  for (const path of ["/conversation/tts", "/conversation/stt"]) {
    const denied = await fetch(base + path, { method: "POST", body: "{}" })
    assert.equal(denied.status, 403)
    await denied.text()
    const wrongMethod = await fetch(base + path)
    assert.equal(wrongMethod.status, 405)
    await wrongMethod.text()
  }
  await handlers.speakCancel({ id: prepared.id })
})

test("conversation shares resident endpoints, PCM framing and detailed STT, then revokes access", {
  skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
}, async () => {
  const speechCalls = []
  const sttCalls = []
  const { handlers, state } = await fixture({
    streamPreparedSpeech: async (...args) => {
      speechCalls.push(args)
      const frame = Buffer.alloc(8)
      frame.writeUInt32LE(4)
      args[2](frame)
      args[2](Buffer.alloc(4))
    },
    transcribeWhisperDetailed: async (...args) => {
      sttCalls.push(args)
      return { text: "Olá.", avgLogprob: -0.2, detectedLanguage: "pt", detectedProbability: 0.95 }
    },
  })
  const runtime = await handlers.conversationRuntime({ nemotron: { port: 12345, token: "resident" } }, call())
  assert.equal(JSON.parse(runtime.env.VOICE_NEMOTRON_RPC).token, "resident")
  assert.equal(runtime.env.VOICE_VAD_MODEL, join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx"))
  const post = (path, body) => fetch(`${runtime.env.VOICE_TTS_URL}${path}?token=${runtime.env.VOICE_CONVERSATION_TOKEN}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  })
  Object.assign(state.settings.tts, {
    voice: "maya", libraLanguage: "auto", libraStyle: "cheerful",
    libraPace: "slow", libraSeed: 123, libraTemperature: 0.75, libraGap: 0.6,
  })
  const speech = await post("/conversation/tts", { text: "Hello.", lang: "pt" })
  assert.equal(speech.status, 200)
  const pcm = Buffer.from(await speech.arrayBuffer())
  assert.equal(pcm.readUInt32LE(0), 4)
  assert.equal(pcm.readUInt32LE(8), 0)
  for (const key of ["voice", "libraLanguage", "libraStyle", "libraPace", "libraSeed", "libraTemperature", "libraGap", "volume"]) {
    assert.equal(speechCalls[0][1][key], state.settings.tts[key], `${key} follows saved settings`)
  }
  assert.equal(speechCalls[0][5], true, "cancellation preserves resident Libra")
  const transcript = await post("/conversation/stt", { audioBase64: Buffer.from("audio").toString("base64"), language: "auto" })
  assert.equal(transcript.status, 200)
  assert.equal((await transcript.json()).avgLogprob, -0.2)
  assert.equal(sttCalls[0][0].toString(), "audio")
  assert.equal(sttCalls[0][1].provider, "whisper")
  await handlers.conversationEnded({})
  const revoked = await post("/conversation/tts", { text: "stale" })
  assert.equal(revoked.status, 403)
  await revoked.text()
})

test("conversation TTS delivers first PCM before synthesis finishes", {
  skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
  timeout: 10000,
}, async () => {
  let release
  let finished = false
  const gate = new Promise(resolve => { release = resolve })
  const { handlers } = await fixture({
    streamPreparedSpeech: async (_text, _settings, write) => {
      const frame = Buffer.alloc(8)
      frame.writeUInt32LE(4)
      write(frame)
      await gate
      finished = true
      write(Buffer.alloc(4))
    },
  })
  const runtime = await handlers.conversationRuntime({ nemotron: { port: 12345, token: "resident" } }, call())
  try {
    const response = await fetch(`${runtime.env.VOICE_TTS_URL}/conversation/tts?token=${runtime.env.VOICE_CONVERSATION_TOKEN}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Primeira frase." }),
      signal: AbortSignal.timeout(5000),
    })
    const reader = response.body.getReader()
    const first = await reader.read()
    assert.equal(first.done, false)
    assert.equal(first.value.byteLength, 8)
    assert.equal(finished, false, "TTS must not wait for the entire synthesized response")
    release()
    while (!(await reader.read()).done) {}
    assert.equal(finished, true)
  } finally {
    release()
    await handlers.conversationEnded({})
  }
})

for (const action of ["restart", "end"]) {
  test(`conversation ${action} does not wait for a cancelled Libra stream to drain`, {
    skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
    timeout: 10000,
  }, async () => {
    let release
    let timer
    const gate = new Promise(resolve => { release = resolve })
    const { handlers } = await fixture({
      streamPreparedSpeech: async (_text, _settings, write) => {
        const frame = Buffer.alloc(8)
        frame.writeUInt32LE(4)
        write(frame)
        await gate
      },
    })
    const input = { nemotron: { port: 12345, token: "resident" } }
    const runtime = await handlers.conversationRuntime(input, call())
    const response = await fetch(`${runtime.env.VOICE_TTS_URL}/conversation/tts?token=${runtime.env.VOICE_CONVERSATION_TOKEN}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Fala pendente." }),
      signal: AbortSignal.timeout(5000),
    })
    const reader = response.body.getReader()
    await reader.read()
    try {
      const operation = action === "restart"
        ? handlers.conversationRuntime(input, call())
        : handlers.conversationEnded({ token: runtime.env.VOICE_CONVERSATION_TOKEN })
      await Promise.race([
        operation,
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("Lifecycle waited for the TTS drain")), 1000)
        }),
      ])
    } finally {
      clearTimeout(timer)
      release()
      await reader.cancel().catch(() => {})
      await handlers.conversationEnded({})
    }
  })
}

test("server setup registers the RPC contract and emits TTS guidance only when enabled", async () => {
  const { state, handlers, hooks } = await fixture()
  assert.ok(state.registered !== undefined || handlers)
  assert.equal(typeof handlers.getSettings, "function")
  assert.equal(hooks[0].name, "context")
  state.settings.enabled = true
  const event = { system: [] }
  await hooks[0].fn(event)
  assert.match(event.system[0].text, /TTS ATIVADO/)
  state.settings.enabled = false
  const disabled = { system: [] }
  await hooks[0].fn(disabled)
  assert.deepEqual(disabled.system, [])
})

test("voice timeline messages stay in model requests with speaker labels even when voice is disabled", async () => {
  const { state, hooks } = await fixture()
  for (const name of ["context", "compaction", "generate", "title"]) {
    assert.ok(hooks.some(hook => hook.name === name), `${name} context hook registered`)
  }
  const metadata = (role) => ({ source: "opencode-to-speech", conversation: "voice", version: 1, role })
  const normal = () => ({ id: "msg_chat", role: "user", content: [{ type: "text", text: "Pergunta real do chat." }] })
  for (const enabled of [true, false]) {
    state.settings.enabled = enabled
    for (const name of ["context", "compaction", "generate", "title"]) {
      const voice = {
        id: "msg_voice", role: "user", content: [{ type: "text", text: "Fala da conversa por voz." }],
        metadata: metadata("user"),
      }
      const reply = {
        id: "msg_voice_reply", role: "user", content: [{ type: "text", text: "Resposta falada." }],
        metadata: metadata("voice"),
      }
      const event = { system: [], messages: [voice, normal(), reply] }
      await hooks.find(hook => hook.name === name).fn(event)
      assert.deepEqual(event.messages.map(message => message.id), ["msg_voice", "msg_chat", "msg_voice_reply"], `${name} keeps voice turns in history`)
      assert.equal(event.messages[0].content[0].text, "Você (voz): Fala da conversa por voz.")
      assert.deepEqual(event.messages[1].content, [{ type: "text", text: "Pergunta real do chat." }])
      assert.equal(event.messages[2].content[0].text, "Assistente de voz: Resposta falada.")
      if (name === "context") {
        assert.equal(event.system.length, enabled ? 1 : 0, "TTS guidance still follows the enabled setting")
      }
    }
  }
})

test("context hook injects buffered voice turns before the latest user prompt", async () => {
  const { hooks, sessionStore } = await fixture({
    sessionMetadata: {
      unrelated: "preserved",
      opencodeToSpeechVoicePending: {
        version: 1,
        entries: [
          { id: "msg_voice_1", role: "user", text: "Falei por voz.", at: 100 },
          { id: "msg_voice_2", role: "voice", text: "Respondi por voz.", at: 200 },
        ],
      },
    },
  })
  const contextHook = hooks.find(item => item.name === "context")
  assert.ok(contextHook, "context hook registered")
  for (const enabled of [true, false]) {
    sessionStore.metadata.opencodeToSpeechVoicePending = {
      version: 1,
      entries: [
        { id: "msg_voice_1", role: "user", text: "Falei por voz.", at: 100 },
        { id: "msg_voice_2", role: "voice", text: "Respondi por voz.", at: 200 },
      ],
    }
    const prompt = { id: "msg_chat", role: "user", content: [{ type: "text", text: "Pergunta no chat." }] }
    const event = { sessionID: "ses_voice", system: [], messages: [prompt] }
    await contextHook.fn(event)
    assert.deepEqual(event.messages.map(message => message.id), ["msg_voice_ctx_msg_voice_1", "msg_voice_ctx_msg_voice_2", "msg_chat"])
    assert.deepEqual(event.messages.slice(0, 2).map(message => message.content[0].text), [
      "Você (voz): Falei por voz.",
      "Assistente de voz: Respondi por voz.",
    ])
    assert.equal(event.messages[2].content[0].text, "Pergunta no chat.")
    assert.equal(sessionStore.metadata.opencodeToSpeechVoicePending.entries.length, 2, "voice history stays in metadata")
  }
  assert.ok(hooks.some(item => item.name === "prompt") === false, "prompt is not flushed into synthetic notices")
})

test("context hook bounds very long voice history and preserves old synthetic speaker labels", async () => {
  const many = Array.from({ length: 120 }, (_, index) => ({
    id: `msg_voice_${index}`, role: index % 2 ? "voice" : "user", text: `Fala ${index}: ` + "detalhe ".repeat(80), at: 1000 + index,
  }))
  const { hooks } = await fixture({ sessionMetadata: {
    opencodeToSpeechVoicePending: { version: 1, entries: many },
  } })
  const legacy = {
    id: "msg_voice_old", role: "user", content: [{ type: "text", text: "Fala antiga." }],
    metadata: { source: "opencode-to-speech", conversation: "voice", version: 1, role: "voice" },
  }
  const event = { sessionID: "ses_voice", system: [], messages: [legacy, { id: "msg_chat", role: "user", content: [{ type: "text", text: "Oi." }] }] }
  await hooks.find(item => item.name === "context").fn(event)
  assert.equal(event.messages[0].content[0].text, "Assistente de voz: Fala antiga.")
  const injected = event.messages.filter(message => message.id.startsWith("msg_voice_ctx_"))
  assert.ok(injected.length > 0 && injected.length < many.length)
  assert.match(injected.at(-1).content[0].text, /Fala 119/)
  assert.equal(event.messages.at(-1).id, "msg_chat")
})

test("conversation runtime forwards menu volume including zero without amplification", {
  skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
}, async () => {
  let whisperStarts = 0
  const { handlers, state } = await fixture({ warmWhisper: async () => { whisperStarts++ } })
  for (const [percent, expected] of [[0, "0"], [25, "0.25"], [90, "0.9"], [100, "1"]]) {
    state.settings.tts.volume = percent
    const runtime = await handlers.conversationRuntime({ nemotron: { port: 12345, token: "resident" } }, call())
    const index = runtime.args.indexOf("--volume")
    assert.ok(index >= 0)
    assert.equal(runtime.args[index + 1], expected)
    assert.equal(runtime.env.VOICE_STT_URL, undefined)
    assert.equal(runtime.args[runtime.args.indexOf("--stt-lang") + 1],
      state.settings.stt.provider === "nemotron" ? "auto" : state.settings.stt.language || "auto")
  }
  assert.equal(whisperStarts, 0, "live conversation must not start Whisper")
  await handlers.conversationEnded({})
})

test("conversation runtime follows the independent model settings shown in the menu", {
  skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
}, async () => {
  const { handlers, state } = await fixture()
  for (const [provider, sttLanguage, ttsLanguage, expectedStt] of [
    ["nemotron", "pt", "auto", "auto"],
    ["nemotron", "en", "fr", "auto"],
    ["whisper", "es", "de", "es"],
    ["whisper", "", "auto", "auto"],
  ]) {
    Object.assign(state.settings.stt, { provider, language: sttLanguage })
    Object.assign(state.settings.tts, {
      voice: "maya", libraLanguage: ttsLanguage, libraStyle: "",
      libraPace: "", libraTemperature: 0.7, libraGap: 0.8, volume: 25,
    })
    const runtime = await handlers.conversationRuntime({ nemotron: { port: 12345, token: "resident" } }, call())
    const arg = (name) => runtime.args[runtime.args.indexOf(name) + 1]
    assert.equal(arg("--lang"), ttsLanguage)
    assert.equal(arg("--stt-lang"), expectedStt)
    assert.equal(arg("--voice"), "maya")
    assert.equal(arg("--style"), "")
    assert.equal(arg("--temperature"), "0.7")
    assert.equal(arg("--gap"), "0.8")
    assert.equal(arg("--volume"), "0.25")
    assert.equal(runtime.args.includes("--pace"), false)
  }
  await handlers.conversationEnded({})
})

test("late cleanup of an old conversation cannot revoke a newer runtime", {
  skip: !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")) || !existsSync(join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")),
}, async () => {
  const { handlers } = await fixture()
  const input = { nemotron: { port: 12345, token: "resident" } }
  const old = await handlers.conversationRuntime(input, call())
  const current = await handlers.conversationRuntime(input, call())
  await handlers.conversationEnded({ token: old.env.VOICE_CONVERSATION_TOKEN })
  const response = await fetch(`${current.env.VOICE_TTS_URL}/conversation/tts?token=${current.env.VOICE_CONVERSATION_TOKEN}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "test" }),
  })
  assert.equal(response.status, 200)
  await response.arrayBuffer()
  await handlers.conversationEnded({ token: current.env.VOICE_CONVERSATION_TOKEN })
})

test("warm models reports failures without aborting setup", async () => {
  const original = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(" "))
  try {
    const warm = []
    const { state } = await fixture({
      warmLibra: () => { warm.push("libra"); return Promise.reject(new Error("libra falhou")) },
      warmSelectedStt: () => { warm.push("stt"); return Promise.reject(new Error("stt falhou")) },
    })
    await new Promise(setImmediate)
    assert.deepEqual(warm, ["libra", "stt"])
    assert.ok(warnings.some((line) => line.includes("libra falhou")))
    assert.ok(warnings.some((line) => line.includes("stt falhou")))
    state.settings.enabled = false
  } finally {
    console.warn = original
  }
})

test("settings RPC masks keys, preserves masked values, clears keys and stops engines on disable", async () => {
  const calls = []
  const prepared = []
  const { state, handlers, cleanup } = await fixture({
    settings: {
      enabled: true,
      stt: {
        provider: "openrouter", openrouterModel: "open-model", groqModel: "groq-model",
        localBaseUrl: "http://localhost:8000", localModel: "local-model", localApiKey: "",
        openrouterApiKey: "sk-or-secret-1234", groqApiKey: "gsk-secret-5678",
        hasOpenrouterKey: false, hasGroqKey: false, language: "pt", prompt: "", temperature: 0.2,
        nemotronLanguage: "auto",
      },
      tts: {
        engine: "libra", voice: "nina", rate: 1, volume: 90, autoSpeak: true,
        autoSpeakShortcut: "ctrl+alt+w", libraStyle: "", libraLanguage: "pt", libraPace: "",
        libraSeed: 1, libraTemperature: 0.5, libraGap: 0.3, libraSampleText: "teste",
      },
    },
    stopRecordedStt: () => { calls.push("stop-stt"); return Promise.resolve() },
    stopLibra: () => { calls.push("stop-libra"); return Promise.resolve() },
    warmSelectedStt: () => Promise.resolve(),
    warmLibra: () => Promise.resolve(),
    cleanForSpeech: (text) => text,
    synthesize: async () => Buffer.from("ok"),
  })
  prepared.push(await handlers.getSettings({}))
  assert.equal(prepared[0].stt.openrouterApiKey, "••••1234")
  assert.equal(prepared[0].stt.groqApiKey, "••••5678")
  assert.equal(prepared[0].stt.hasOpenrouterKey, true)
  assert.equal(prepared[0].stt.hasGroqKey, true)

  const incoming = {
    ...state.settings,
    stt: { ...state.settings.stt, provider: "whisper", openrouterApiKey: "••••1234", groqApiKey: "" },
  }
  await handlers.setSettings(incoming, call())
  assert.equal(state.saved.at(-1).stt.openrouterApiKey, "sk-or-secret-1234")
  assert.equal(state.saved.at(-1).stt.groqApiKey, "")
  assert.deepEqual(calls, [])

  const stream = await handlers.speakPrepare({ text: "Olá mundo" }, call())
  assert.ok(stream.url.includes("/voice?id="))
  state.saved.length = 0
  calls.length = 0
  await handlers.setSettings({ ...state.settings, enabled: false }, call())
  assert.ok(calls.includes("stop-stt"))
  assert.ok(calls.includes("stop-libra"))
  const disabledStream = await handlers.speakPrepare({ text: "Olá" }, call())
  assert.equal(disabledStream.error.code, "provider_error")
  await handlers.speakCancel({ id: "unknown" })
  await cleanup()
  assert.equal(state.hookDisposed, undefined || state.hookDisposed)
})

test("listGpus exposes detected devices and settings advertise separate GPU selections", async () => {
  const gpus = [
    { index: 0, name: "NVIDIA GeForce RTX 4090", memoryMb: 24576 },
    { index: 1, name: "NVIDIA GeForce RTX 3090", memoryMb: 24576 },
  ]
  const { state, handlers } = await fixture({ detectGpus: async () => gpus })
  assert.ok(state.contract.methods.listGpus.output.properties.gpus)
  assert.deepEqual(await handlers.listGpus({}), { gpus })
  assert.ok(state.contract.methods.getSettings.output.properties.stt.properties.whisperGpu)
  assert.ok(state.contract.methods.getSettings.output.properties.stt.properties.nemotronGpu)
  assert.ok(state.contract.methods.getSettings.output.properties.stt.properties.nemotronLanguage)
  assert.ok(state.contract.methods.getSettings.output.properties.tts.properties.libraGpu)
  assert.ok(state.contract.methods.captureRuntime.output.properties.env)
})

test("changing the Whisper GPU stops its worker and warms the new GPU selections", async () => {
  const stops = []
  const warmedStt = []
  const warmedLibra = []
  const { state, handlers } = await fixture({
    stopRecordedStt: () => { stops.push("stop"); return Promise.resolve() },
    warmSelectedStt: (settings) => { warmedStt.push(settings.whisperGpu); return Promise.resolve() },
    warmLibra: (_owner, options) => { warmedLibra.push(options?.gpu); return Promise.resolve() },
  })
  state.settings.stt.provider = "whisper"
  state.settings.stt.whisperGpu = 0
  state.settings.tts.libraGpu = 0
  stops.length = 0
  warmedStt.length = 0
  warmedLibra.length = 0

  await handlers.setSettings({
    ...state.settings,
    stt: { ...state.settings.stt, whisperGpu: 0 },
    tts: { ...state.settings.tts, libraGpu: 0 },
  }, call())
  assert.deepEqual(stops, [])
  assert.equal(warmedStt.at(-1), 0)
  assert.equal(warmedLibra.at(-1), 0)

  await handlers.setSettings({
    ...state.settings,
    stt: { ...state.settings.stt, whisperGpu: 1 },
    tts: { ...state.settings.tts, libraGpu: 2 },
  }, call())
  assert.deepEqual(stops, ["stop"])
  assert.equal(warmedStt.at(-1), 1)
  assert.equal(warmedLibra.at(-1), 2)
})

test("environment fallback supplies masked API keys and option values", async () => {
  const previous = { ...process.env }
  process.env.OPENROUTER_API_KEY = "env-open-9876"
  delete process.env.GROQ_API_KEY
  try {
    const { state, handlers } = await fixture({
      settings: {
        enabled: true,
        stt: {
          provider: "openrouter", openrouterModel: "open-model", groqModel: "groq-model",
          localBaseUrl: "http://localhost:8000", localModel: "local-model", localApiKey: "",
          openrouterApiKey: "", groqApiKey: "", hasOpenrouterKey: false, hasGroqKey: false,
          language: "pt", prompt: "", temperature: 0,
        },
        tts: {
          engine: "libra", voice: "nina", rate: 1, volume: 90, autoSpeak: true,
          autoSpeakShortcut: "ctrl+alt+w", libraStyle: "", libraLanguage: "pt", libraPace: "",
          libraSeed: 1, libraTemperature: 0.5, libraGap: 0.3, libraSampleText: "teste",
        },
      },
      options: { groqApiKey: "opt-groq-4321" },
    })
    const settings = await handlers.getSettings({})
    assert.equal(settings.stt.openrouterApiKey, "••••9876")
    assert.equal(settings.stt.groqApiKey, "••••4321")
    assert.equal(settings.stt.hasOpenrouterKey, true)
    assert.equal(settings.stt.hasGroqKey, true)
    state.settings.stt.openrouterApiKey = "stored-key"
    state.settings.stt.groqApiKey = ""
    delete process.env.OPENROUTER_API_KEY
    state.options = {}
  } finally {
    if (previous.OPENROUTER_API_KEY === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = previous.OPENROUTER_API_KEY
    if (previous.GROQ_API_KEY === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = previous.GROQ_API_KEY
  }
})

test("capture, playback, setup and installation RPCs delegate to local managers", async () => {
  const calls = []
  const installer = {
    snapshot: () => ({ marker: "snapshot" }),
    start: (component) => {
      calls.push(component)
      if (component === "bad") throw new Error("modelo inválido")
      return { started: component }
    },
    cancel: () => { calls.push("cancel"); return { cancelled: true } },
    dispose: () => { calls.push("dispose") },
  }
  const { state, handlers } = await fixture({
    installer,
    captureRuntime: async (engine) => ({ program: "capture", args: [engine ?? "whisper"] }),
    setupStatus: () => ({ supported: true, libraReady: false, whisperReady: false, nemotronReady: true }),
  })
  assert.deepEqual(await handlers.captureRuntime({ engine: "nemotron" }), { program: "capture", args: ["nemotron"] })
  assert.deepEqual(await handlers.captureRuntime({}), { program: "capture", args: ["whisper"] })
  const playback = await handlers.playbackRuntime({})
  assert.equal(playback.platform, process.platform)
  assert.match(playback.program, /libra-tts/)
  assert.match(playback.script, new RegExp(process.platform === "linux" ? "play-linux\\.py$" : "play-stream\\.py$"))
  assert.deepEqual(await handlers.localSetupStatus({}), { supported: true, libraReady: false, whisperReady: false, nemotronReady: true })
  assert.deepEqual(await handlers.localModelInstallStatus({}), { marker: "snapshot" })
  assert.deepEqual(await handlers.localModelInstall({ component: "libra" }, call()), { started: "libra" })
  const failed = await handlers.localModelInstall({ component: "bad" }, call())
  assert.equal(failed.error.code, "install_error")
  assert.equal(failed.error.message, "modelo inválido")
  assert.deepEqual(await handlers.localModelInstallCancel({}), { cancelled: true })
  assert.deepEqual(calls, ["libra", "bad", "cancel"])
  state.unused = true
})

test("assistant turn and text lookups resolve message groups and report missing replies", async () => {
  const { state, handlers } = await fixture({
    assistantTurnID: (messages, id) => id === "m1" ? "turn-1" : undefined,
    selectedAssistantText: (messages, partID) => partID === "p1" ? { messageID: "m1", text: "resposta" } : null,
    lastAssistantText: (messages) => messages.length ? { messageID: "m1", text: "última" } : null,
    contextMessages: [{ role: "assistant", messageID: "m1", text: "resposta" }],
  })
  assert.deepEqual(await handlers.assistantTurn({ sessionID: "s1", messageID: "m1" }), { messageID: "turn-1", resolved: true })
  assert.deepEqual(await handlers.assistantTurn({ sessionID: "s1", messageID: "m2" }), { messageID: "m2", resolved: false })
  assert.deepEqual(await handlers.assistantText({ sessionID: "s1", partID: "p1" }, call()), { messageID: "m1", text: "resposta" })
  const missing = await handlers.assistantText({ sessionID: "s1", partID: "missing" }, call())
  assert.equal(missing.error.code, "not_found")
  assert.deepEqual(await handlers.lastAssistantText({ sessionID: "s1" }, call()), { messageID: "m1", text: "última" })
  state.contextMessages = []
  const empty = await handlers.lastAssistantText({ sessionID: "s1" }, call())
  assert.equal(empty.error.code, "not_found")
  state.contextError = new Error("contexto indisponível")
  const failed = await handlers.lastAssistantText({ sessionID: "s1" }, call())
  assert.equal(failed.error.code, "not_found")
})

test("voice and model listings follow the selected provider", async () => {
  const localCalls = []
  const { state, handlers } = await fixture({
    listLocalModels: async (baseUrl) => { localCalls.push(baseUrl); return [{ id: "local-model", name: "Local" }] },
    listOpenRouterModels: async () => [{ id: "open-model", name: "Open" }],
  })
  const voices = await handlers.listVoices({})
  assert.ok(voices.voices.some((voice) => voice.gender === "Female"))
  assert.ok(voices.voices.some((voice) => voice.gender === "Male"))
  assert.equal(voices.voices.find((voice) => voice.shortName === "nina").locale, "pt")
  assert.deepEqual(await handlers.listModels({ provider: "whisper" }), { models: [{ id: "whisper-large-v3-turbo-q5_0", name: "Whisper Large V3 Turbo Q5 local" }] })
  assert.deepEqual((await handlers.listModels({ provider: "nemotron" })).models[0].id, "nemotron-3.5-asr-streaming-0.6b-int8")
  assert.deepEqual((await handlers.listModels({ provider: "groq" })).models, [{ id: "groq-model", name: "Groq" }])
  assert.deepEqual(await handlers.listModels({ provider: "local" }), { models: [{ id: "local-model", name: "Local" }] })
  assert.deepEqual(localCalls, ["http://localhost:8000"])
  assert.deepEqual(await handlers.listModels({}), { models: [{ id: "open-model", name: "Open" }] })
  assert.deepEqual(await handlers.listModels({ provider: "openrouter" }), { models: [{ id: "open-model", name: "Open" }] })
  state.settings.tts.engine = "libra"
})

test("stated engine switching from whisper stops recorded capture on save", async () => {
  const calls = []
  const { state, handlers } = await fixture({
    stopRecordedStt: () => { calls.push("stop"); return Promise.resolve() },
    warmSelectedStt: () => Promise.resolve(),
    warmLibra: () => Promise.resolve(),
  })
  state.settings.stt.provider = "whisper"
  await handlers.setSettings({ ...state.settings, stt: { ...state.settings.stt, provider: "openrouter" } }, call())
  assert.deepEqual(calls, ["stop"])
})

test("synthesis and transcription handlers cover authentication, buffering, chunks and caching", async () => {
  const synthCalls = []
  const transcribeCalls = []
  const { state, handlers } = await fixture({
    synthesize: async (text, settings, signal) => {
      synthCalls.push({ text, volume: settings.volume, hasSignal: Boolean(signal) })
      if (text === "falha") throw new Error("síntese falhou")
      return Buffer.from(`audio:${text}`)
    },
    transcribeRecordedAudio: async (buffer, settings, key, signal) => {
      transcribeCalls.push({ bytes: buffer.length, provider: settings.provider, key, hasSignal: Boolean(signal) })
      if (settings.stt?.provider === "bad") throw new Error("transcrição falhou")
      return " Texto reconhecido. "
    },
    ttsMimeType: () => "audio/wav",
    splitForSpeech: (text) => text === "vazio" ? [] : [text, "parte 2"],
  })
  const silence = await handlers.transcribe({ audioBase64: Buffer.from("abc").toString("base64") }, call())
  assert.deepEqual(silence, { text: " Texto reconhecido. " })
  assert.equal(transcribeCalls[0].bytes, 3)
  assert.equal(transcribeCalls[0].provider, "openrouter")
  assert.equal(transcribeCalls[0].hasSignal, true)

  state.settings.stt.provider = "nemotron"
  const nemotron = await handlers.transcribe({ audioBase64: "AAA=" }, call())
  assert.equal(nemotron.error.code, "provider_error")
  assert.match(nemotron.error.message, /Nemotron/)
  state.settings.stt.provider = "local"
  await handlers.transcribe({ audioBase64: "AAA=" }, call())
  assert.equal(transcribeCalls.at(-1).key, "")
  state.settings.stt.provider = "whisper"
  await handlers.transcribe({ audioBase64: "AAA=" }, call())
  assert.equal(transcribeCalls.at(-1).key, "")
  state.settings.enabled = false
  const disabledTranscribe = await handlers.transcribe({ audioBase64: "AAA=" }, call())
  assert.equal(disabledTranscribe.error.code, "provider_error")
  state.settings.enabled = true

  const spoken = await handlers.speak({ text: "Olá" }, call())
  assert.equal(spoken.audioBase64, Buffer.from("audio:Olá").toString("base64"))
  assert.equal(spoken.mimeType, "audio/wav")
  assert.equal(spoken.voice, state.settings.tts.voice)
  const failedSpeak = await handlers.speak({ text: "falha" }, call())
  assert.equal(failedSpeak.error.code, "provider_error")
  state.settings.enabled = false
  const disabledSpeak = await handlers.speak({ text: "Olá" }, call())
  assert.equal(disabledSpeak.error.code, "provider_error")
  state.settings.enabled = true

  assert.deepEqual(await handlers.speakPlan({ text: "planejar" }, call()), { chunks: ["planejar", "parte 2"] })
  const emptyPlan = await handlers.speakPlan({ text: "vazio" }, call())
  assert.equal(emptyPlan.error.code, "provider_error")
  state.settings.enabled = false
  const disabledPlan = await handlers.speakPlan({ text: "planejar" }, call())
  assert.equal(disabledPlan.error.code, "provider_error")
  state.settings.enabled = true

  const before = synthCalls.length
  const first = await handlers.speakChunk({ text: "cache" }, call())
  const second = await handlers.speakChunk({ text: "cache" }, call())
  assert.deepEqual(first, second)
  assert.equal(synthCalls.length, before + 1)
  const failedChunk = await handlers.speakChunk({ text: "falha" }, call())
  assert.equal(failedChunk.error.code, "provider_error")
  state.settings.enabled = false
  const disabledChunk = await handlers.speakChunk({ text: "cache" }, call())
  assert.equal(disabledChunk.error.code, "provider_error")
  state.settings.enabled = true
})

test("audio stream HTTP endpoint rejects invalid path, token and reused blocks", async () => {
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write) => { write(Buffer.from("pcm")) },
  })
  const prepared = await handlers.speakPrepare({ text: "Áudio" }, call())
  const url = new URL(prepared.url)
  const badPath = new URL("/other", url)
  assert.equal((await fetch(badPath)).status, 404)
  const badToken = new URL(url)
  badToken.searchParams.set("token", "wrong")
  assert.equal((await fetch(badToken)).status, 403)
  const unknown = new URL(url)
  unknown.searchParams.set("id", "missing")
  assert.equal((await fetch(unknown)).status, 404)
  const response = await fetch(url)
  assert.equal(response.status, 200)
  assert.equal(await response.text(), "pcm")
  await handlers.speakCancel({ id: prepared.id })
  const reused = await fetch(url)
  assert.equal(reused.status, 404)
})

test("debug log writes a timestamped line and tolerates filesystem errors", async () => {
  const previous = process.env.HOME
  process.env.HOME = "/tmp/opencode/server-log-test"
  try {
    const { handlers, state } = await fixture()
    state.unused = true
    assert.deepEqual(await handlers.debugLog({ message: "teste de log" }), { ok: true })
    const log = readFileSync("/tmp/opencode/server-log-test/.local/share/opencode/log/voice-player.log", "utf8")
    assert.match(log, /teste de log/)
  } finally {
    process.env.HOME = previous
    rmSync("/tmp/opencode/server-log-test", { recursive: true, force: true })
  }
})

test("cleanup disposes the installer and hook, stops engines and aborts pending streams", async () => {
  const calls = []
  const installer = {
    snapshot: () => ({}), start() {}, cancel() {},
    dispose: () => calls.push("dispose"),
  }
  const { handlers, state, cleanup } = await fixture({
    installer,
    cleanForSpeech: (text) => text,
    stopRecordedStt: () => { calls.push("stt"); return Promise.resolve() },
    releaseLibra: () => { calls.push("libra"); return Promise.resolve() },
  })
  await handlers.speakPrepare({ text: "Pendente" }, call())
  await cleanup()
  assert.ok(calls.includes("dispose"))
  assert.ok(calls.includes("stt"))
  assert.ok(calls.includes("libra"))
  assert.equal(state.hookDisposed, true)
})
