import assert from "node:assert/strict"
import { Server } from "node:http"
import { afterEach, test } from "node:test"
import { loadServer } from "../helpers/server-module.mjs"

const cleanups = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()()
})

const call = () => ({
  signal: new AbortController().signal,
  error(code, message, data) {
    return { error: { code, message, data } }
  },
})

/** Bounded wait for an async condition (socket events, cleanup chains). */
async function until(predicate, timeout = 5000) {
  const deadline = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("tempo esgotado aguardando a condição")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

async function fixture(overrides = {}) {
  const { plugin, state } = await loadServer(overrides)
  let handlers
  const hooks = []
  const ctx = {
    options: overrides.options ?? {},
    session: {
      hook: async (name, fn) => {
        hooks.push({ name, fn })
        return { dispose: async () => { state.hookDisposed = true } }
      },
      context: async () => {
        if (state.contextError) throw state.contextError
        return state.contextMessages ?? []
      },
    },
    rpc: { register: async (contract, value) => { state.contract = contract; handlers = value } },
    client: {},
  }
  const cleanup = await plugin.setup(ctx)
  cleanups.push(cleanup)
  return { state, handlers, hooks, ctx, cleanup }
}

test("server setup registers the RPC contract and emits TTS guidance only when enabled", async () => {
  const { state, handlers, hooks } = await fixture()
  assert.equal(typeof handlers.readVoiceConfig, "function")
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

test("warm models reports failures without aborting setup", async () => {
  const original = console.warn
  const warnings = []
  console.warn = (...args) => warnings.push(args.join(" "))
  try {
    const warm = []
    const { state } = await fixture({
      warmLibra: () => { warm.push("libra"); return Promise.reject(new Error("libra falhou")) },
    })
    await new Promise(setImmediate)
    assert.deepEqual(warm, ["libra"])
    assert.ok(warnings.some((line) => line.includes("libra falhou")))
    state.settings.enabled = false
  } finally {
    console.warn = original
  }
})

test("settings RPC stays local-only and stops Libra on disable", async () => {
  const calls = []
  const { state, handlers, cleanup } = await fixture({
    stopLibra: () => { calls.push("stop-libra"); return Promise.resolve() },
    warmLibra: () => Promise.resolve(),
    cleanForSpeech: (text) => text,
    synthesize: async () => Buffer.from("ok"),
  })
  const current = await handlers.readVoiceConfig({})
  assert.equal(current.stt.nemotronGpu, null)
  assert.equal(Object.keys(current.stt).sort().join(","), "nemotronGpu,nemotronLanguage")

  await handlers.writeVoiceConfig({ ...current, tts: { ...current.tts, voice: "maya", volume: 40 } }, call())
  assert.equal(state.saved.at(-1).tts.voice, "maya")
  assert.equal(state.saved.at(-1).tts.volume, 40)

  const stream = await handlers.openReplyStream({ content: "Olá mundo" }, call())
  assert.ok(stream.streamURL.includes("/voice?id="))
  calls.length = 0
  await handlers.writeVoiceConfig({ ...state.settings, enabled: false }, call())
  assert.ok(calls.includes("stop-libra"))
  const disabledStream = await handlers.openReplyStream({ content: "Olá" }, call())
  assert.equal(disabledStream.error.code, "voice_error")
  await handlers.closeReplyStream({ streamID: "unknown" })
  await cleanup()
  assert.equal(state.hookDisposed, true)
})

test("voice presets display only their names in the selector", async () => {
  const { handlers } = await fixture()
  const { presets } = await handlers.listLibraVoices({})
  assert.deepEqual(presets.map((preset) => preset.id), ["nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam"])
  assert.deepEqual(presets.map((preset) => preset.label), presets.map((preset) => preset.id))
  assert.ok(presets.every((preset) => !preset.label.includes("Libra TTS local")))
})

test("listGpus exposes detected devices and settings carry local GPU selectors", async () => {
  const gpus = [
    { index: 0, name: "NVIDIA GeForce RTX 4090", memoryMb: 24576 },
    { index: 1, name: "NVIDIA GeForce RTX 3090", memoryMb: 24576 },
  ]
  const { state, handlers } = await fixture({ detectGpus: async () => gpus })
  assert.ok(state.contract.methods.listGpus.output.properties.gpus)
  assert.deepEqual(await handlers.listGpus({}), { gpus })
  assert.ok(state.contract.methods.readVoiceConfig.output.properties.stt.properties.nemotronGpu)
  assert.ok(state.contract.methods.readVoiceConfig.output.properties.stt.properties.nemotronLanguage)
  assert.ok(state.contract.methods.readVoiceConfig.output.properties.tts.properties.libraGpu)
  assert.ok(state.contract.methods.captureRuntime.output.properties.env)
})

test("temporary startup diagnostics are absent from the RPC contract", async () => {
  const { state } = await fixture()
  const methods = state.contract.methods
  assert.equal("startupId" in methods.captureRuntime.input.properties, false)
  assert.equal("dictationStartupLog" in methods, false)
  assert.equal("listModels" in methods, false)
  assert.equal("transcribe" in methods, false)
})

test("changing the GPU selection warms Libra with the new device", async () => {
  const warmedLibra = []
  const { state, handlers } = await fixture({
    warmLibra: (_owner, options) => { warmedLibra.push(options?.gpu); return Promise.resolve() },
  })
  warmedLibra.length = 0
  await handlers.writeVoiceConfig({
    ...state.settings,
    tts: { ...state.settings.tts, libraGpu: 0 },
  }, call())
  assert.equal(warmedLibra.at(-1), 0)
  await handlers.writeVoiceConfig({
    ...state.settings,
    tts: { ...state.settings.tts, libraGpu: 2 },
  }, call())
  assert.equal(warmedLibra.at(-1), 2)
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
  const { handlers } = await fixture({
    installer,
    captureRuntime: async () => ({ program: "capture", args: ["nemotron"] }),
    setupStatus: () => ({ supported: true, libraReady: false, nemotronReady: true }),
  })
  assert.deepEqual(await handlers.captureRuntime({}), { program: "capture", args: ["nemotron"] })
  const playback = await handlers.playbackRuntime({})
  assert.equal(playback.platform, process.platform)
  assert.match(playback.program, /libra-tts/)
  assert.match(playback.script, new RegExp(process.platform === "linux" ? "play-linux\\.py$" : "play-stream\\.py$"))
  assert.deepEqual(await handlers.localSetupStatus({}), { supported: true, libraReady: false, nemotronReady: true })
  assert.deepEqual(await handlers.localModelInstallStatus({}), { marker: "snapshot" })
  assert.deepEqual(await handlers.localModelInstall({ component: "libra" }, call()), { started: "libra" })
  const failed = await handlers.localModelInstall({ component: "bad" }, call())
  assert.equal(failed.error.code, "install_error")
  assert.equal(failed.error.message, "modelo inválido")
  assert.deepEqual(await handlers.localModelInstallCancel({}), { cancelled: true })
  assert.deepEqual(calls, ["libra", "bad", "cancel"])
})

test("assistant turn and text lookups resolve message groups and report missing replies", async () => {
  const { state, handlers } = await fixture({
    assistantTurnID: (messages, id) => id === "m1" ? "turn-1" : undefined,
    selectedAssistantText: (messages, partID) => partID === "p1" ? { messageID: "m1", text: "resposta" } : null,
    lastAssistantText: (messages) => messages.length ? { messageID: "m1", text: "última" } : null,
    contextMessages: [{ role: "assistant", messageID: "m1", text: "resposta" }],
  })
  assert.deepEqual(await handlers.assistantTurn({ threadID: "s1", replyID: "m1" }), { replyID: "turn-1", resolved: true })
  assert.deepEqual(await handlers.assistantTurn({ threadID: "s1", replyID: "m2" }), { replyID: "m2", resolved: false })
  assert.deepEqual(await handlers.assistantText({ threadID: "s1", segmentID: "p1" }, call()), { replyID: "m1", content: "resposta" })
  const missing = await handlers.assistantText({ threadID: "s1", segmentID: "missing" }, call())
  assert.equal(missing.error.code, "not_found")
  assert.deepEqual(await handlers.latestAssistantReply({ threadID: "s1" }, call()), { replyID: "m1", replyText: "última" })
  state.contextMessages = []
  const empty = await handlers.latestAssistantReply({ threadID: "s1" }, call())
  assert.equal(empty.error.code, "not_found")
  state.contextError = new Error("contexto indisponível")
  const failed = await handlers.latestAssistantReply({ threadID: "s1" }, call())
  assert.equal(failed.error.code, "not_found")
})

test("listLibraVoices exposes the local Libra voices", async () => {
  const { state, handlers } = await fixture()
  const voices = await handlers.listLibraVoices({})
  assert.ok(voices.presets.some((voice) => voice.gender === "Female"))
  assert.ok(voices.presets.some((voice) => voice.gender === "Male"))
  assert.equal(voices.presets.find((voice) => voice.id === "nina").language, "pt")
  assert.ok(state.contract.methods.listLibraVoices.output.properties.presets)
})

test("synthesis handlers cover buffering, chunks, validation and caching", async () => {
  const synthCalls = []
  const { state, handlers } = await fixture({
    synthesize: async (text, settings, signal) => {
      synthCalls.push({ text, volume: settings.volume, hasSignal: Boolean(signal) })
      if (text === "falha") throw new Error("síntese falhou")
      return Buffer.from(`audio:${text}`)
    },
    ttsMimeType: () => "audio/wav",
    splitForSpeech: (text) => text === "vazio" ? [] : [text, "parte 2"],
  })
  const spoken = await handlers.synthesizeReply({ content: "Olá" }, call())
  assert.equal(spoken.audioData, Buffer.from("audio:Olá").toString("base64"))
  assert.equal(spoken.mediaType, "audio/wav")
  assert.equal(spoken.voiceId, state.settings.tts.voice)
  const failedSpeak = await handlers.synthesizeReply({ content: "falha" }, call())
  assert.equal(failedSpeak.error.code, "voice_error")
  state.settings.enabled = false
  const disabledSpeak = await handlers.synthesizeReply({ content: "Olá" }, call())
  assert.equal(disabledSpeak.error.code, "voice_error")
  state.settings.enabled = true

  assert.deepEqual(await handlers.planReplySpeech({ content: "planejar" }, call()), { blocks: ["planejar", "parte 2"] })
  const emptyPlan = await handlers.planReplySpeech({ content: "vazio" }, call())
  assert.equal(emptyPlan.error.code, "voice_error")
  state.settings.enabled = false
  const disabledPlan = await handlers.planReplySpeech({ content: "planejar" }, call())
  assert.equal(disabledPlan.error.code, "voice_error")
  state.settings.enabled = true

  const before = synthCalls.length
  const first = await handlers.renderReplyChunk({ content: "cache" }, call())
  const second = await handlers.renderReplyChunk({ content: "cache" }, call())
  assert.deepEqual(first, second)
  assert.equal(synthCalls.length, before + 1)
  const failedChunk = await handlers.renderReplyChunk({ content: "falha" }, call())
  assert.equal(failedChunk.error.code, "voice_error")
  state.settings.enabled = false
  const disabledChunk = await handlers.renderReplyChunk({ content: "cache" }, call())
  assert.equal(disabledChunk.error.code, "voice_error")
  state.settings.enabled = true
})

test("buffered speak operation maps settings and non-Error engine failures to RPC outcomes", async () => {
  let settingsFail = false
  let engineFail = false
  let synthesisCalls = 0
  const { handlers } = await fixture({
    loadSettings: async function () {
      if (settingsFail) throw new Error("settings storage unavailable")
      return this.settings
    },
    synthesize: async () => {
      synthesisCalls++
      if (engineFail) throw "engine stopped" // the adapter also accepts non-Error rejections
      return Buffer.from("audio")
    },
    ttsMimeType: () => "audio/wav",
  })

  settingsFail = true
  const storageError = await handlers.synthesizeReply({ content: "olá" }, call())
  assert.equal(storageError.error.code, "voice_error")
  assert.equal(storageError.error.message, "settings storage unavailable")
  assert.equal(synthesisCalls, 0)

  settingsFail = false
  engineFail = true
  const engineError = await handlers.synthesizeReply({ content: "olá" }, call())
  assert.equal(engineError.error.code, "voice_error")
  assert.equal(engineError.error.message, "engine stopped")
  assert.equal(synthesisCalls, 1)
})

test("audio stream HTTP endpoint rejects invalid path, token and reused blocks", async () => {
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write) => { write(Buffer.from("pcm")) },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  const url = new URL(prepared.streamURL)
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
  await handlers.closeReplyStream({ streamID: prepared.streamID })
  const reused = await fetch(url)
  assert.equal(reused.status, 404)
})

test("cleanup disposes the installer and hook, releases Libra and aborts pending streams", async () => {
  const calls = []
  const installer = {
    snapshot: () => ({}), start() {}, cancel() {},
    dispose: () => calls.push("dispose"),
  }
  const { handlers, state, cleanup } = await fixture({
    installer,
    cleanForSpeech: (text) => text,
    releaseLibra: () => { calls.push("libra"); return Promise.resolve() },
  })
  await handlers.openReplyStream({ content: "Pendente" }, call())
  await cleanup()
  assert.ok(calls.includes("dispose"))
  assert.ok(calls.includes("libra"))
  assert.equal(state.hookDisposed, true)
})

test("a prepared read is delivered to exactly one concurrent client", async () => {
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write) => { write(Buffer.from("pcm")) },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  const responses = await Promise.all([fetch(prepared.streamURL), fetch(prepared.streamURL)])
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 404])
  const bodies = await Promise.all(responses.map(async (response) => response.text()))
  assert.deepEqual(bodies.filter(Boolean), ["pcm"])
})

test("the transport answers wav and framed PCM with their media types", async () => {
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write, _signal, format) => {
      write(Buffer.from(format === "wav" ? "wav-data" : "pcm-data"))
    },
  })
  const wav = await handlers.openReplyStream({ content: "Áudio", container: "wav" }, call())
  const wavResponse = await fetch(wav.streamURL)
  assert.equal(wavResponse.status, 200)
  assert.equal(wavResponse.headers.get("content-type"), "audio/wav")
  assert.equal(await wavResponse.text(), "wav-data")
  const pcm = await handlers.openReplyStream({ content: "Áudio" }, call())
  const pcmResponse = await fetch(pcm.streamURL)
  assert.equal(pcmResponse.headers.get("content-type"), "application/x-libra-pcm")
  assert.equal(await pcmResponse.text(), "pcm-data")
})

test("a listener bind failure is reflected by openReplyStream", async () => {
  const originalListen = Server.prototype.listen
  Server.prototype.listen = function () {
    queueMicrotask(() => this.emit("error", Object.assign(new Error("bind recusado"), { code: "EACCES" })))
    return this
  }
  try {
    const { handlers } = await fixture()
    const result = await handlers.openReplyStream({ content: "Áudio" }, call())
    assert.equal(result.error.code, "voice_error")
    assert.match(result.error.message, /servidor local de áudio não pôde iniciar/)
  } finally {
    Server.prototype.listen = originalListen
  }
})

test("disconnecting during delivery aborts synthesis and releases the read", async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const signals = []
  let attempts = 0
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write, signal) => {
      attempts++
      signals.push(signal)
      if (attempts === 1) {
        write(Buffer.from("primeiro"))
        await gate
        return
      }
      write(Buffer.from("ok"))
    },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  const controller = new AbortController()
  const response = await fetch(prepared.streamURL, { signal: controller.signal })
  const reader = response.body.getReader()
  const first = await reader.read()
  assert.equal(Buffer.from(first.value).toString(), "primeiro")
  controller.abort()
  await until(() => signals[0]?.aborted)
  release()
  // The server keeps serving and the registry stays healthy after the drop.
  const next = await handlers.openReplyStream({ content: "Áudio" }, call())
  const second = await fetch(next.streamURL)
  assert.equal(second.status, 200)
  assert.equal(await second.text(), "ok")
  assert.equal(attempts, 2)
})

test("synthesis failing before the first block drops the response and releases the read", async () => {
  let attempts = 0
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write) => {
      attempts++
      if (attempts === 1) throw new Error("falha antes do primeiro bloco")
      write(Buffer.from("ok"))
    },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  try {
    const response = await fetch(prepared.streamURL)
    await response.text().catch(() => "")
  } catch {
    // connection destroyed before headers: an expected failure mode
  }
  const next = await handlers.openReplyStream({ content: "Áudio" }, call())
  const second = await fetch(next.streamURL)
  assert.equal(second.status, 200)
  assert.equal(await second.text(), "ok")
  assert.equal(attempts, 2)
})

test("synthesis failing after the first block truncates the body and releases the read", async () => {
  let attempts = 0
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: async (_text, _settings, write) => {
      attempts++
      if (attempts === 1) {
        write(Buffer.from("parcial"))
        throw new Error("falha depois do primeiro bloco")
      }
      write(Buffer.from("ok"))
    },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  let received = ""
  let failed = false
  try {
    const response = await fetch(prepared.streamURL)
    const reader = response.body.getReader()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      received += Buffer.from(value).toString()
    }
  } catch {
    failed = true
  }
  assert.ok(received.startsWith("parcial") || received === "", `corpo inesperado: ${JSON.stringify(received)}`)
  assert.ok(failed || received === "parcial")
  const next = await handlers.openReplyStream({ content: "Áudio" }, call())
  const second = await fetch(next.streamURL)
  assert.equal(second.status, 200)
  assert.equal(await second.text(), "ok")
  assert.equal(attempts, 2)
})

test("a synchronous writer throw still completes the prepared-read lifecycle", async () => {
  let attempts = 0
  const { handlers } = await fixture({
    cleanForSpeech: (text) => text,
    streamPreparedSpeech: (_text, _settings, write) => {
      attempts++
      if (attempts === 1) throw new Error("falha síncrona antes de retornar uma promise")
      write(Buffer.from("ok"))
      return Promise.resolve()
    },
  })
  const prepared = await handlers.openReplyStream({ content: "Áudio" }, call())
  await fetch(prepared.streamURL).then((response) => response.text()).catch(() => "")
  // cancel waits for `finish` after a claimed read. If the synchronous throw
  // bypasses the delivery promise's finally, this remains pending forever.
  let timeout
  try {
    await Promise.race([
      handlers.closeReplyStream({ streamID: prepared.streamID }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("o ciclo de vida do stream não foi concluído")), 1_000)
      }),
    ])
  } finally {
    clearTimeout(timeout)
  }
  const next = await handlers.openReplyStream({ content: "Áudio" }, call())
  const response = await fetch(next.streamURL)
  assert.equal(response.status, 200)
  assert.equal(await response.text(), "ok")
  assert.equal(attempts, 2)
})

test("lastAssistantText answers not_found when no assistant reply carries text", async () => {
  const { state, handlers } = await fixture({
    // Controllable stand-in for the sessions/messages selection: only the
    // handler contract (success envelope vs not_found) is under test here.
    lastAssistantText: (messages) => {
      const readable = messages.filter((message) =>
        message.type === "assistant" &&
        (message.content ?? []).some((part) => part.type === "text" && (part.text ?? "").trim()),
      )
      const last = readable.at(-1)
      return last ? { messageID: last.id, text: "resposta legível" } : null
    },
    contextMessages: [
      { id: "u1", type: "user", content: [{ type: "text", text: "olá" }] },
      { id: "a1", type: "assistant", content: [{ type: "reasoning", text: "pensamento" }] },
      { id: "a2", type: "assistant", content: [{ type: "text", text: "   " }] },
    ],
  })
  const missing = await handlers.latestAssistantReply({ threadID: "s1" }, call())
  assert.equal(missing.error.code, "not_found")
  assert.deepEqual(missing.error.data, { threadID: "s1" })
  state.contextMessages.push({
    id: "a3",
    type: "assistant",
    content: [{ type: "text", text: "resposta final" }, { type: "text", text: "continuação" }],
  })
  assert.deepEqual(
    await handlers.latestAssistantReply({ threadID: "s1" }, call()),
    { replyID: "a3", replyText: "resposta legível" },
  )
})
