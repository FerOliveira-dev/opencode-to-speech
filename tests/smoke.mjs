// Offline smoke checks. Add --synthesize to exercise an installed Libra runtime.
// Run from the project root: node tests/smoke.mjs [--synthesize]
import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { build } from "esbuild"

async function load(path) {
  const result = await build({ entryPoints: [path], bundle: true, platform: "node", format: "esm", write: false })
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`)
}

const { DEFAULT_SETTINGS, normalizeSettings, LIBRA_VOICES } = await load("src/settings.ts")
const { lastAssistantText } = await load("src/service.ts")
const { GROQ_MODELS } = await load("src/stt/remote/providers.ts")
const { synthesize, cleanForSpeech, ttsMimeType } = await load("src/tts.ts")

const settings = normalizeSettings({})
assert.equal(settings.stt.provider, "whisper")
assert.equal(settings.tts.engine, "libra")
assert.ok(LIBRA_VOICES.includes(settings.tts.voice))
assert.equal(LIBRA_VOICES.length, 8)
const partial = normalizeSettings({ stt: { temperature: 0.2 } })
assert.equal(partial.stt.temperature, 0.2)
assert.equal(partial.stt.provider, DEFAULT_SETTINGS.stt.provider)

const messages = [
  { id: "1", type: "user", content: [{ type: "text", text: "hi" }] },
  { id: "2", type: "assistant", content: [{ type: "reasoning", text: "thinking" }, { type: "text", text: "hello" }] },
  { id: "3", type: "assistant", content: [{ type: "tool", text: "call" }] },
]
assert.deepEqual(lastAssistantText(messages), { messageID: "2", text: "hello" })
assert.equal(lastAssistantText([]), undefined)
assert.equal(cleanForSpeech("Olá, **mundo**!", "pt"), "Olá, mundo!")
assert.equal(ttsMimeType(settings.tts), "audio/wav")
assert.ok(GROQ_MODELS.length > 0)
console.log("PASS  offline settings, voices, assistant text and speech preparation")

if (process.argv.includes("--synthesize")) {
  const audio = await synthesize("Olá! Teste local do Libra.", settings.tts)
  assert.ok(audio.length > 44)
  assert.equal(audio.toString("ascii", 0, 4), "RIFF")
  assert.equal(audio.toString("ascii", 8, 12), "WAVE")
  await mkdir(new URL("./out/", import.meta.url), { recursive: true })
  await writeFile(new URL("./out/smoke-libra.wav", import.meta.url), audio)
  console.log("PASS  installed Libra synthesis; saved tests/out/smoke-libra.wav")
}
