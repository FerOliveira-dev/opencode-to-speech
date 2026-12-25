import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createRequire } from "node:module"
import { prepareCommonJs, runCommonJs } from "./helpers/build-module.mjs"

test("GUI transports contain no engine runtime or file/stream crossover", () => {
  const stream = readFileSync("src/gui-ps/dictation/transports/streaming.ts", "utf8")
  const record = readFileSync("src/gui-ps/dictation/transports/recorded-audio.ts", "utf8")
  assert.doesNotMatch(stream, /Whisper|Nemotron|captureRuntime|rpc\("transcribe"|regular\.sendTranscript/)
  assert.doesNotMatch(record, /Nemotron|createNemotronSession|Process\.Spawn|\.resident/)
  const delivery = readFileSync("src/gui-ps/dictation/delivery.ts", "utf8")
  assert.doesNotMatch(delivery, /rpc\("transcribe"|StartCaptureAsync|Process\.Spawn/)
})

test("live conversation uses only resident Nemotron for transcription", () => {
  const worker = readFileSync("tools/conversation/worker.py", "utf8")
  assert.doesNotMatch(worker, /WhisperFallback|whisper_fallback|self\.whisper|no_whisper/)
  assert.match(worker, /from nemotron_client import NemotronClient/)
  assert.match(worker, /from continuous_stt import ContinuousRecognizer/)
  assert.doesNotMatch(worker, /self\.nemotron\.(?:finalize|cancel|start_stream)\(/)
})

test("Silero VAD belongs only to live conversation, never normal dictation", () => {
  const live = readFileSync("tools/conversation/worker.py", "utf8")
  const dictate = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.match(live, /class SileroVoiceGate/)
  assert.match(live, /VOICE_VAD_MODEL/)
  assert.doesNotMatch(dictate, /sherpa_onnx|SileroVoiceGate|silero_vad|VOICE_VAD_MODEL/)
})

test("controller selects streaming only for Nemotron", async () => {
  const module = await runCommonJs({ entryPoints: ["src/stt/contracts.ts"] })
  assert.equal(module.dictationTransport("nemotron"), "streaming")
  for (const provider of ["whisper", "groq", "openrouter", "local"]) assert.equal(module.dictationTransport(provider), "recorded-audio")
})

test("Nemotron feeds a single recognition stream directly from the continuous microphone", () => {
  const worker = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.doesNotMatch(worker, /import subprocess|subprocess\.|wave\.open|b64decode|audio-start|audio-part|audio-end/)
  assert.equal((worker.match(/recognizer\.create_stream\(\)/g) || []).length, 1)
  assert.match(worker, /with Microphone\(stopped\) as microphone/)
  const runtime = readFileSync("src/stt/nemotron/runtime.ts", "utf8")
  assert.doesNotMatch(runtime, /capture\.program|swift|xcrun/)
  assert.match(runtime, /args: nemotronArgs\(script, model, settings\?\.nemotronLanguage\)/)
})

test("capture registry rejects unsupported engines before preparing native capture", async () => {
  const module = await runCommonJs({ entryPoints: ["src/stt/registry.ts"] }, {
    require: createRequire(import.meta.url), AbortController, process, URL,
  })
  await assert.rejects(module.captureRuntime("unsupported"), /não suportada/)
})

test("recorded audio retries without duplicate insertion or stream worker", async () => {
  const prepared = await prepareCommonJs({ entryPoints: ["src/gui-ps/dictation/transports/recorded-audio.ts"],
    external: ["@opencode/plugin", "@opencode/ui"] })
  const calls = []
  let chat = "Texto existente ", fail = true
  const rt = { settings: { enabled: true }, refresh() {}, hold() {}, toastError() {},
    rpc: async () => { calls.push("transcribe"); if (fail) throw new Error("falha temporária"); return { text: "Fala reconhecida." } },
    S: { Sessions: { Routed: () => ({ id: "original" }) }, Tabs: { List: () => [] },
      Audio: { StartCaptureAsync: async () => ({ Cancel() {}, Level: { Connect() {} }, StopAsync: async () => new Uint8Array([1, 2]) }) },
      Composer: { Active: () => true, Focus() {}, Text: () => chat, InsertText: (text) => { chat += text; calls.push("insert") } },
    } }
  const module = prepared.run({ require: () => ({}), AbortController,
    btoa: (value) => Buffer.from(value, "binary").toString("base64"),
    task: { spawn() {}, wait: async () => {} } })
  const record = module.createRecordedAudio(rt)
  await record.toggle(); await record.finish(false)
  assert.equal(record.state.phase, "error")
  assert.equal(chat, "Texto existente ")
  fail = false
  await record.retry()
  assert.equal(record.state.phase, "idle")
  assert.equal(chat, "Texto existente Fala reconhecida.")
  assert.deepEqual(calls, ["transcribe", "transcribe", "insert"])
  record.dispose()
})

test("recorded dictation holds read-aloud while the host is opening microphone capture", async () => {
  const prepared = await prepareCommonJs({ entryPoints: ["src/gui-ps/dictation/transports/recorded-audio.ts"],
    external: ["@opencode/plugin", "@opencode/ui"] })
  const calls = []
  let resolveCapture
  const rt = { settings: { enabled: true }, refresh() {}, hold: (held) => calls.push(["hold", held]), toastError() {},
    rpc: async () => ({ text: "fala" }),
    S: { Sessions: { Routed: () => ({ id: "original" }) }, Tabs: { List: () => [] },
      Audio: { StartCaptureAsync: () => new Promise((resolve) => { resolveCapture = resolve }) },
      Composer: { Active: () => true, Focus() {}, Text: () => "", InsertText() {} },
    } }
  const module = prepared.run({ require: () => ({}), AbortController, task: { spawn() {}, wait: async () => {} } })
  const record = module.createRecordedAudio(rt)
  const starting = record.toggle()
  assert.deepEqual(calls, [["hold", true]])
  resolveCapture({ Cancel() {}, Level: { Connect() {} }, StopAsync: async () => new Uint8Array([1]) })
  await starting
  record.discard()
  assert.deepEqual(calls, [["hold", true], ["hold", false]])
  record.dispose()
})

test("isolated remote adapters preserve their request contracts", async () => {
  const calls = []
  const module = await runCommonJs({ entryPoints: ["src/stt/remote/providers.ts"] }, {
    Buffer, FormData, Blob, Uint8Array,
    fetch: async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({ text: " Texto. " }) } },
  })
  const settings = { provider: "openrouter", openrouterModel: "test-model", language: "pt", temperature: 0.2, prompt: "hint",
    groqModel: "groq-model", localModel: "local-model", localBaseUrl: "http://localhost:8000/", localApiKey: "local-key" }
  assert.equal(await module.transcribeAudio(Buffer.from([1]), settings, "test-key"), "Texto.")
  const body = JSON.parse(calls[0].options.body)
  assert.deepEqual(body, { model: "test-model", input_audio: { data: "AQ==", format: "wav" }, language: "pt",
    temperature: 0.2, provider: { options: { groq: { prompt: "hint" } } } })
  await module.transcribeAudio(Buffer.from([1]), { ...settings, provider: "groq" }, "test-key")
  assert.equal(calls[1].options.body.get("model"), "groq-model")
  assert.equal(calls[1].options.body.get("prompt"), "hint")
  await module.transcribeAudio(Buffer.from([1]), { ...settings, provider: "local" }, "")
  assert.equal(calls[2].url, "http://localhost:8000/v1/audio/transcriptions")
  assert.equal(calls[2].options.headers.Authorization, "Bearer local-key")
  await assert.rejects(module.transcribeAudio(Buffer.from([1]), { ...settings, provider: "nemotron" }, ""), /streaming/)
  await assert.rejects(module.transcribeAudio(Buffer.from([1]), { ...settings, provider: "whisper" }, ""), /processo local/)
  assert.equal(calls.length, 3)
})
