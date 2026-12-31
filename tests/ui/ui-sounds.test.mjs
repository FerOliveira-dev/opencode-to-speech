import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "../helpers/build-module.mjs"

const sounds = await prepareCommonJs({ entryPoints: ["src/ui/dictation/sounds.ts"] })
const core = await prepareCommonJs({ entryPoints: ["src/ui/runtime.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })
const settings = await prepareCommonJs({ entryPoints: ["src/settings/schema.ts"] })

test("dictation sounds default on and persist false through normalization", () => {
  const { normalizeSettings } = settings.run()
  for (const value of [undefined, {}, { dictationSounds: "false" }, { dictationSounds: null }]) {
    assert.equal(normalizeSettings(value).dictationSounds, true)
  }
  const saved = JSON.parse(JSON.stringify(normalizeSettings({ dictationSounds: false })))
  assert.equal(normalizeSettings(saved).dictationSounds, false)
})

test("runtime patch saves dictation sound preference without changing recognition settings", async () => {
  const { createRuntime } = core.run({ require: () => ({}) })
  const saved = []
  const rt = createRuntime({
    services: { Server: { RpcAsync: async (_plugin, method, value) => {
      assert.equal(method, "writeVoiceConfig")
      saved.push(value)
      return { ok: true }
    } } },
    CreateSignal: () => ({ Version: () => 0, Fire() {} }),
  })
  const stt = JSON.stringify(rt.settings.stt)
  await rt.patch({ dictationSounds: false })
  await rt.patch({ tts: { volume: 50 } })
  assert.equal(saved.length, 2)
  assert.ok(saved.every((value) => value.dictationSounds === false))
  assert.equal(JSON.stringify(rt.settings.stt), stt)
})

test("muting all cues leaves error toasts intact and takes effect immediately", () => {
  const { playDictationCue, reportDictationError } = sounds.run()
  const calls = [], errors = []
  const rt = { settings: { dictationSounds: false },
    S: { Audio: { PlayBytesAsync: (...args) => { calls.push(args); return Promise.resolve(true) } } },
    toastError: (message) => errors.push(message) }
  for (const cue of ["ready", "sent", "cancelled", "kept", "error"]) playDictationCue(rt, cue)
  reportDictationError(rt, "Nenhuma fala reconhecida")
  assert.equal(calls.length, 0)
  assert.deepEqual(errors, ["Nenhuma fala reconhecida"])
  rt.settings.dictationSounds = true
  playDictationCue(rt, "ready")
  assert.equal(calls.length, 1)
  rt.settings.dictationSounds = false
  playDictationCue(rt, "sent")
  assert.equal(calls.length, 1)
  rt.settings.dictationSounds = true
  rt.settings.enabled = false
  playDictationCue(rt, "cancelled")
  assert.equal(calls.length, 1)
})

test("dictation cues are distinct, short, faded mono PCM WAV clips", () => {
  const module = sounds.run()
  const clips = ["ready", "sent", "cancelled", "kept", "error"].map((cue) => Buffer.from(module.dictationCueBytes(cue)))
  for (const clip of clips) {
    assert.equal(clip.toString("ascii", 0, 4), "RIFF")
    assert.equal(clip.toString("ascii", 8, 12), "WAVE")
    assert.equal(clip.readUInt32LE(4), clip.length - 8)
    assert.equal(clip.readUInt16LE(20), 1)
    assert.equal(clip.readUInt16LE(22), 1)
    assert.equal(clip.readUInt32LE(24), 16000)
    assert.equal(clip.readUInt16LE(34), 16)
    assert.equal(clip.readUInt32LE(40), clip.length - 44)
    assert.ok((clip.length - 44) / 32000 <= 0.18)
    assert.equal(clip.readInt16LE(44), 0)
    assert.ok(Math.abs(clip.readInt16LE(clip.length - 2)) < 100)
  }
  for (let i = 0; i < clips.length; i++) {
    for (let j = i + 1; j < clips.length; j++) assert.ok(!clips[i].equals(clips[j]))
    for (let offset = 44; offset < clips[i].length; offset += 2) {
      assert.ok(Math.abs(clips[i].readInt16LE(offset)) < 16000)
    }
  }
})

test("unavailable or rejected cue playback never breaks dictation", async () => {
  const { playDictationCue } = sounds.run()
  assert.doesNotThrow(() => playDictationCue({ S: {} }, "ready"))
  assert.doesNotThrow(() => playDictationCue({ S: { Audio: { PlayBytesAsync() { throw new Error("offline") } } } }, "ready"))
  playDictationCue({ S: { Audio: { PlayBytesAsync: () => Promise.reject(new Error("offline")) } } }, "sent")
  await new Promise((resolve) => setImmediate(resolve))
})

test("readiness retries a host playback failure once without delaying the caller", async () => {
  const { playDictationCue } = sounds.run()
  for (const first of ["interrupted", "rejected", "completed"]) {
    let attempts = 0
    const rt = { S: { Audio: { PlayBytesAsync: async () => {
      attempts++
      if (attempts === 1 && first === "rejected") throw new Error("audio busy")
      return attempts > 1 || first === "completed"
    } } } }
    assert.equal(playDictationCue(rt, "ready"), undefined)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    assert.equal(attempts, first === "completed" ? 1 : 2)
  }
})

test("readiness retries are bounded and never outlive cancel, mute, disable or capture", async () => {
  const { playDictationCue } = sounds.run()
  for (const stop of ["cancel", "mute", "disable", "capture", "none"]) {
    let release, attempts = 0, relevant = true
    const rt = { settings: { enabled: true, dictationSounds: true }, S: { Audio: {
      PlayBytesAsync: () => {
        attempts++
        return attempts === 1 ? new Promise((resolve) => { release = resolve }) : Promise.resolve(false)
      },
    } } }
    playDictationCue(rt, "ready", () => relevant)
    if (stop === "cancel") playDictationCue(rt, "cancelled")
    if (stop === "mute") rt.settings.dictationSounds = false
    if (stop === "disable") rt.settings.enabled = false
    if (stop === "capture") relevant = false
    release(false)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    assert.equal(attempts, stop === "none" || stop === "cancel" ? 2 : 1, stop)
  }
})

test("cancel and error remain short single pings with a fading envelope", () => {
  const module = sounds.run()
  const cancel = Buffer.from(module.dictationCueBytes("cancelled"))
  const error = Buffer.from(module.dictationCueBytes("error"))
  assert.equal((cancel.length - 44) / 32000, 0.10)
  assert.equal((error.length - 44) / 32000, 0.16)
  const energy = (from, to) => {
    let total = 0
    for (let i = Math.round(from * 16000); i < Math.round(to * 16000); i++) {
      total += error.readInt16LE(44 + i * 2) ** 2
    }
    return total
  }
  assert.ok(energy(0.025, 0.045) > energy(0.055, 0.075))
  assert.ok(energy(0.055, 0.075) > energy(0.085, 0.105))
})

test("approved readiness ping is preserved sample for sample", () => {
  const clip = Buffer.from(sounds.run().dictationCueBytes("ready"))
  assert.equal((clip.length - 44) / 32000, 0.18)
  for (let i = 0; i < 2880; i++) {
    const t = i / 16000
    const edge = Math.min(1, t / 0.006, (0.18 - t) / 0.018)
    const sample = (Math.sin(2 * Math.PI * 740 * t) * 0.70 +
      Math.sin(2 * Math.PI * 1183 * t) * 0.19 * Math.exp(-t * 28)) * Math.exp(-t * 22)
    // Normalize negative zero as PCM stores it as zero.
    assert.equal(clip.readInt16LE(44 + i * 2), Math.round(sample * edge * 14000) || 0)
  }
})

