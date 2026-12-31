import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { test } from "node:test"

test("GUI transports contain no engine runtime or file/stream crossover", () => {
  const stream = readFileSync("src/ui/dictation/streaming.ts", "utf8")
  assert.doesNotMatch(stream, /Whisper|Nemotron|rpc\("transcribe"/)
  assert.ok(!existsSync("src/ui/dictation/recorded-audio.ts"))
  const delivery = readFileSync("src/ui/dictation/delivery.ts", "utf8")
  assert.doesNotMatch(delivery, /rpc\("transcribe"|StartCaptureAsync|Process\.Spawn/)
})

test("the dictation tree has no recorded, remote or third-party modules", () => {
  for (const path of [
    "src/ui/dictation/recorded-audio.ts",
    "src/ui/dictation/regular.ts",
    "src/dictation/registry.ts",
    "src/dictation/remote/providers.ts",
    "src/dictation/whisper/runtime.ts",
    "src/dictation.ts",
    "src/nemotron.ts",
    "src/stt.ts",
    "src/gui-ps/dictation/transports/recorded-audio.ts",
  ]) {
    assert.equal(existsSync(path), false, path)
  }
  const contracts = readFileSync("src/dictation/contracts.ts", "utf8")
  assert.doesNotMatch(contracts, /dictationTransport|SttProvider|whisper|openrouter|groq/)
})

test("production voice code contains no leftover routine diagnostic logging", () => {
  for (const path of [
    "src/ui/dictation/streaming.ts", "src/dictation/nemotron/session.ts",
    "src/index.ts", "src/server/rpc.ts", "src/reading/libra.ts",
    "tools/nemotron-local/dictate.py", "tools/libra-local/synthesize.py",
    "gui/init.js",
  ]) {
    assert.doesNotMatch(readFileSync(path, "utf8"),
      /debugLog|dictationStartupLog|startupId|capture-progress|dictation-startup\.log|voice-player\.log|libra-worker\.log|VOICE_DIAGNOSTIC|perf_counter|\btrace\(|console\.(?:log|debug|info)\(/, path)
  }
})

test("controller selects streaming only for the local Nemotron adapter", () => {
  const source = readFileSync("src/ui/dictation/controller.ts", "utf8")
  assert.match(source, /createStreaming\(rt, nemotronAdapter\)/)
  assert.doesNotMatch(source, /recorded-audio|regular|whisper|provider/i)
  const adapter = readFileSync("src/dictation/nemotron/adapter.ts", "utf8")
  assert.match(adapter, /createSession:\s*createNemotronSession/)
  assert.match(adapter, /transcriptText/)
})

test("Nemotron feeds a single recognition stream directly from the continuous microphone", () => {
  const worker = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.doesNotMatch(worker, /import subprocess|subprocess\.|wave\.open|b64decode|audio-start|audio-part|audio-end/)
  assert.equal((worker.match(/recognizer\.create_stream\(\)/g) || []).length, 1)
  assert.match(worker, /with Microphone\(stopped\) as microphone/)
  const runtime = readFileSync("src/dictation/nemotron/runtime.ts", "utf8")
  assert.doesNotMatch(runtime, /capture\.program|swift|xcrun/)
  assert.match(runtime, /args: nemotronArgs\(script, model, settings\?\.nemotronLanguage\)/)
})
