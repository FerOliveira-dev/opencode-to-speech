import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const external = ["@opencode/plugin", "@opencode/ui"]
const soundModule = await prepareCommonJs({ entryPoints: ["src/gui-ps/live-sound.ts"], external })
const controllerModule = await prepareCommonJs({ entryPoints: ["src/gui-ps/conversation.ts"], external })

function loadSound() {
  return soundModule.run({ require: () => ({}) })
}
const { LIVE_CHIME_NOTES, LIVE_SOUND_TIMING, liveSoundWav, createLiveSoundPlayer } = loadSound()

function wavPcm(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = (offset, length) => String.fromCharCode(...bytes.subarray(offset, offset + length))
  assert.equal(text(0, 4), "RIFF")
  assert.equal(text(8, 4), "WAVE")
  assert.equal(text(12, 4), "fmt ")
  assert.equal(view.getUint16(20, true), 1, "PCM format")
  assert.equal(view.getUint16(22, true), 1, "mono")
  const sampleRate = view.getUint32(24, true)
  assert.equal(view.getUint16(32, true), 2, "block align")
  assert.equal(view.getUint16(34, true), 16, "16-bit samples")
  assert.equal(text(36, 4), "data")
  const dataBytes = view.getUint32(40, true)
  assert.equal(view.getUint32(4, true), 36 + dataBytes)
  assert.equal(bytes.length, 44 + dataBytes)
  const samples = []
  for (let offset = 44; offset < bytes.length; offset += 2) {
    samples.push(view.getInt16(offset, true) / 32768)
  }
  return { sampleRate, samples }
}

function notePitchHz(samples, sampleRate, startIndex, length) {
  // Positive-going zero crossings in the steady middle of a note.
  const from = startIndex + Math.floor(length * 0.2)
  const to = startIndex + Math.floor(length * 0.75)
  let crossings = 0
  let previous = samples[from]
  for (let index = from + 1; index < to; index++) {
    const current = samples[index]
    if (previous <= 0 && current > 0) crossings++
    previous = current
  }
  return (crossings * sampleRate) / (to - from)
}

test("the start and stop chimes are mirrored two-note WAVs with soft low volume", () => {
  for (const cue of ["start", "stop"]) {
    const { sampleRate, samples } = wavPcm(liveSoundWav(cue))
    assert.equal(sampleRate, LIVE_SOUND_TIMING.sampleRate)
    const noteSamples = Math.round(LIVE_SOUND_TIMING.noteSeconds * sampleRate)
    const gapSamples = Math.round(LIVE_SOUND_TIMING.gapSeconds * sampleRate)
    assert.equal(samples.length, noteSamples * 2 + gapSamples)
    const peak = Math.max(...samples.map((value) => Math.abs(value)))
    assert.ok(peak > 0.05 && peak <= 0.18, `gentle peak amplitude, got ${peak}`)
    // Edges and the gap must be silent to avoid clicks.
    assert.ok(Math.abs(samples[0]) < 0.001)
    assert.ok(Math.abs(samples.at(-1)) < 0.001)
    assert.ok(samples.slice(noteSamples, noteSamples + gapSamples).every((value) => value === 0))
    const first = notePitchHz(samples, sampleRate, 0, noteSamples)
    const second = notePitchHz(samples, sampleRate, noteSamples + gapSamples, noteSamples)
    const [a, b] = LIVE_CHIME_NOTES[cue]
    assert.ok(Math.abs(first - a) < 25, `${cue} first note ${first}Hz should be ~${a}Hz`)
    assert.ok(Math.abs(second - b) < 25, `${cue} second note ${second}Hz should be ~${b}Hz`)
  }
  assert.ok(LIVE_CHIME_NOTES.start[0] < LIVE_CHIME_NOTES.start[1], "start rises")
  assert.ok(LIVE_CHIME_NOTES.stop[0] > LIVE_CHIME_NOTES.stop[1], "stop descends")
  assert.deepEqual(Array.from(LIVE_CHIME_NOTES.stop), [...LIVE_CHIME_NOTES.start].reverse())
})

function soundPlayerFixture(overrides = {}) {
  const calls = []
  const rt = {
    settings: { enabled: true, tts: { volume: 90, liveSounds: true, ...(overrides.tts || {}) }, ...(overrides.enabled === undefined ? {} : { enabled: overrides.enabled }) },
    S: {},
    ...(overrides.S || {}),
  }
  if (!overrides.noAudio) {
    rt.S = {
      ...rt.S,
      Audio: {
        PlayBytesAsync(bytes, mimeType, options) {
          calls.push({ bytes, mimeType, options })
          return Promise.resolve(true)
        },
        ...(overrides.audio || {}),
      },
    }
  }
  return { rt, calls, player: createLiveSoundPlayer(rt) }
}

test("live sounds play through the host audio API at the plugin volume", () => {
  const { player, calls } = soundPlayerFixture({ tts: { volume: 60 } })
  assert.equal(player.start(), true)
  assert.equal(player.stop(), true)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].mimeType, "audio/wav")
  assert.equal(Object.prototype.toString.call(calls[0].bytes), "[object Uint8Array]")
  assert.equal(calls[0].options.volume, 0.6)
  assert.deepEqual(calls.map((call) => call.bytes.length), [liveSoundWav("start").length, liveSoundWav("stop").length])
  assert.equal(calls[0].bytes[44 + 100], liveSoundWav("start")[44 + 100])
})

test("live sounds respect the disable switch, zero volume and plugin shutdown", () => {
  for (const overrides of [
    { tts: { liveSounds: false } },
    { tts: { volume: 0 } },
    { enabled: false },
  ]) {
    const { player, calls } = soundPlayerFixture(overrides)
    assert.equal(player.start(), false)
    assert.equal(player.stop(), false)
    assert.equal(calls.length, 0)
  }
})

test("a missing or failing host audio service never breaks conversation control", async () => {
  const missing = soundPlayerFixture({ noAudio: true })
  assert.equal(missing.player.start(), false)

  const failing = soundPlayerFixture({ audio: { PlayBytesAsync: () => { throw new Error("audio busy") } } })
  assert.equal(failing.player.start(), false)

  let rejected = false
  const asyncFailure = soundPlayerFixture({ audio: { PlayBytesAsync: () => Promise.reject(new Error("device gone")) } })
  assert.equal(asyncFailure.player.start(), true)
  await new Promise((resolve) => setImmediate(resolve))
  rejected = true
  assert.equal(rejected, true)
})

const flush = () => new Promise((resolve) => setImmediate(resolve))

function controllerFixture(sounds, backendOverrides = {}) {
  const rt = {
    settings: { enabled: true, tts: { volume: 90, liveSounds: true } },
    refresh() {},
    toastError() {},
  }
  const controller = controllerModule.run({ require: () => ({}) }).createConversationController(rt, { sounds })
  let releaseStart = null
  const backend = {
    start: () => new Promise((resolve, reject) => { releaseStart = { resolve, reject } }),
    stop: async () => {},
    ...backendOverrides,
  }
  controller.setBackend(backend)
  return { controller, releaseStart: () => releaseStart, backend }
}

test("conversation chimes once on becoming active and once on returning to idle", async () => {
  const events = []
  const { controller, releaseStart } = controllerFixture({
    start: () => events.push("start"),
    stop: () => events.push("stop"),
  })
  const starting = controller.start()
  assert.equal(controller.state.phase, "starting")
  assert.deepEqual(events, [], "no sound during loading")
  releaseStart().resolve()
  await starting
  assert.equal(controller.state.phase, "listening")
  assert.deepEqual(events, ["start"])

  // Intermediate active phases are not new activations.
  controller.setPhase("thinking")
  controller.setPhase("speaking")
  controller.setPhase("listening")
  controller.setPhase("listening")
  assert.deepEqual(events, ["start"])

  const stopping = controller.stop()
  assert.equal(controller.state.phase, "stopping")
  assert.deepEqual(events, ["start"], "stop waits until the conversation is really idle")
  await stopping
  assert.equal(controller.state.phase, "idle")
  assert.deepEqual(events, ["start", "stop"])

  // Starting again plays a fresh start chime.
  const restarting = controller.start()
  releaseStart().resolve()
  await restarting
  assert.deepEqual(events, ["start", "stop", "start"])
  await controller.stop()
  assert.deepEqual(events, ["start", "stop", "start", "stop"])
})

test("a cancelled or failed startup never chimes", async () => {
  const cancelled = []
  const first = controllerFixture({
    start: () => cancelled.push("start"),
    stop: () => cancelled.push("stop"),
  })
  const pending = first.controller.start()
  await first.controller.stop()
  first.releaseStart().resolve()
  await pending
  await flush()
  assert.equal(first.controller.state.phase, "idle")
  assert.deepEqual(cancelled, [])

  const failed = []
  const second = controllerFixture(
    { start: () => failed.push("start"), stop: () => failed.push("stop") },
    { start: async () => { throw new Error("microfone indisponível") } },
  )
  await second.controller.start()
  assert.equal(second.controller.state.phase, "error")
  assert.deepEqual(failed, [])
  await second.controller.stop()
  assert.deepEqual(failed, [])
})

test("a muted live session stays quiet when it ends", async () => {
  const events = []
  const { controller, releaseStart } = controllerFixture({
    start: () => events.push("start"),
    stop: () => events.push("stop"),
  })
  const starting = controller.start()
  releaseStart().resolve()
  await starting
  assert.deepEqual(events, ["start"])
  controller.toggleMuted()
  assert.equal(controller.state.muted, true)
  await controller.stop()
  assert.deepEqual(events, ["start"], "muted session neither rings on stop nor replays start")
  assert.equal(controller.state.muted, false)
})

test("an error after the conversation was active does not ring the stop chime on close", async () => {
  const events = []
  const { controller, releaseStart } = controllerFixture({
    start: () => events.push("start"),
    stop: () => events.push("stop"),
  })
  const starting = controller.start()
  releaseStart().resolve()
  await starting
  controller.setPhase("error", "falha fatal")
  assert.equal(controller.state.phase, "error")
  await controller.stop()
  assert.deepEqual(events, ["start"])
})
