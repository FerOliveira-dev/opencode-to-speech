import assert from "node:assert/strict"
import { test } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { synthesizeLibra, stopLibra, warmLibra, retainLibra, releaseLibra } from "../../src/reading/libra.ts"

async function fixture(run) {
  const modelPath = await mkdtemp(join(tmpdir(), "libra-test-"))
  await mkdir(join(modelPath, "frontend"))
  for (const file of ["config.json", "model.safetensors", "tokenizer.json", "codec.safetensors", "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json"]) await writeFile(join(modelPath, file), "synthetic")
  const options = { python: process.env.TEST_PYTHON || "python3", modelPath, script: fileURLToPath(new URL("../fixtures/libra-worker.py", import.meta.url)), timeoutMs: 2000, idleTimeoutMs: 5000, retryDelaysMs: [] }
  try { await run(options) } finally { await stopLibra(); await rm(modelPath, { recursive: true, force: true }) }
}

async function assertExited(modelPath) {
  const pid = Number(await readFile(join(modelPath, "worker.pid"), "utf8"))
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" })
}

test("Libra keeps the historical shared state for compatible service reloads", async () => {
  const state = globalThis[Symbol.for("opencode-to-speech.pocket-worker")]
  const owner = Symbol("reload-compatibility")
  assert.ok(state)
  try {
    retainLibra(owner)
    assert.ok(state.owners.has(owner))
  } finally {
    await releaseLibra(owner)
  }
  assert.equal(state.owners.has(owner), false)
})

test("Libra reuses one offline, credential-free worker for successive WAVs", () => fixture(async (options) => {
  const audio = await synthesizeLibra(["Olá, mundo."], undefined, options)
  assert.equal(audio.toString("ascii", 0, 4), "RIFF")
  assert.equal(audio.readUInt32LE(24), 24000)
  const pid = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
  process.kill(pid, 0)
  assert.ok((await synthesizeLibra(["Segunda leitura."], undefined, options)).length > 44)
  assert.equal(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), pid)
  await stopLibra()
  await assertExited(options.modelPath)
}))

test("Libra passes the selected CUDA GPU to workers and restarts when it changes", async () => {
  const bin = await mkdtemp(join(tmpdir(), "libra-gpu-bin-"))
  const previous = process.env.PATH
  try {
    await writeFile(join(bin, "nvidia-smi"), "#!/bin/sh\nprintf '0, GPU-00000000-0000-0000-0000-000000000000, GPU Zero, 24576\\n1, GPU-11111111-1111-1111-1111-111111111111, GPU One, 24576\\n'\n", { mode: 0o755 })
    process.env.PATH = `${bin}:${previous ?? ""}`
    await fixture(async (options) => {
      await synthesizeLibra(["gpu one"], undefined, { ...options, gpu: 1 })
      assert.equal(await readFile(join(options.modelPath, "cuda.txt"), "utf8"), "GPU-11111111-1111-1111-1111-111111111111")
      assert.equal(await readFile(join(options.modelPath, "cuda-order.txt"), "utf8"), "")
      const pid = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
      await synthesizeLibra(["automatic"], undefined, { ...options, gpu: null })
      assert.equal(await readFile(join(options.modelPath, "cuda.txt"), "utf8"), "")
      assert.equal(await readFile(join(options.modelPath, "cuda-order.txt"), "utf8"), "")
      assert.notEqual(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), pid)
      await synthesizeLibra(["missing gpu"], undefined, { ...options, gpu: 9 })
      assert.equal(await readFile(join(options.modelPath, "cuda.txt"), "utf8"), "")
      assert.equal(await readFile(join(options.modelPath, "cuda-order.txt"), "utf8"), "")
      assert.equal((await synthesizeLibra(["still works"], undefined, { ...options, gpu: 9 })).toString("ascii", 0, 4), "RIFF")
      await stopLibra()
      await assertExited(options.modelPath)
    })
  } finally {
    process.env.PATH = previous
    await rm(bin, { recursive: true, force: true })
  }
})

test("Libra validates its complete local assets and reuses the offline worker", () => fixture(async (options) => {
  await mkdir(join(options.modelPath, "frontend"), { recursive: true })
  for (const file of ["config.json", "codec.safetensors", "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json"]) {
    await writeFile(join(options.modelPath, file), "synthetic")
  }
  const settings = { ...options, engine: "libra", style: "cheerful" }
  assert.equal((await synthesizeLibra(["Nina."], undefined, settings)).readUInt32LE(24), 24000)
  const pid = await readFile(join(options.modelPath, "worker.pid"), "utf8")
  assert.equal(await readFile(join(options.modelPath, "style.txt"), "utf8"), "cheerful")
  assert.equal(await readFile(join(options.modelPath, "voice.txt"), "utf8"), "aliya")
  await synthesizeLibra(["Segunda leitura."], undefined, { ...settings, voice: "aliya", style: "documentary" })
  assert.equal(await readFile(join(options.modelPath, "voice.txt"), "utf8"), "aliya")
  assert.equal(await readFile(join(options.modelPath, "style.txt"), "utf8"), "documentary")
  assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), pid)
  await delay(150)
  process.kill(Number(pid), 0)
  await rm(join(options.modelPath, "codec.safetensors"))
  await assert.rejects(synthesizeLibra(["Sem codec."], undefined, settings), /Libra TTS ausente: codec/)
}))

async function libraFixture(run) {
  return fixture(async (options) => {
    await mkdir(join(options.modelPath, "frontend"), { recursive: true })
    for (const file of ["config.json", "codec.safetensors", "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json"]) {
      await writeFile(join(options.modelPath, file), "synthetic")
    }
    await run({ ...options, engine: "libra", idleTimeoutMs: 0 })
  })
}

test("separate location modules share Libra prewarm, worker and owner lifetime", () => libraFixture(async (options) => {
  const other = await import("../../src/reading/libra.ts?second-location")
  const firstOwner = Symbol("first")
  const secondOwner = Symbol("second")
  try {
    const firstWarm = warmLibra(firstOwner, options)
    assert.equal(other.warmLibra(secondOwner, options), firstWarm)
    const audio = await other.synthesizeLibra(["after prewarm"], undefined, options)
    assert.equal(audio.toString("ascii", 0, 4), "RIFF")
    const pid = await readFile(join(options.modelPath, "worker.pid"), "utf8")
    await releaseLibra(firstOwner)
    await delay(150)
    process.kill(Number(pid), 0)
    await synthesizeLibra(["same model"], undefined, options)
    assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), pid)
    await other.releaseLibra(secondOwner)
    await assertExited(options.modelPath)
  } finally {
    await releaseLibra(firstOwner)
    await other.releaseLibra(secondOwner)
  }
}))

test("global disable stops the shared Libra worker even with multiple locations", () => libraFixture(async (options) => {
  const other = await import("../../src/reading/libra.ts?disable-location")
  const owner = Symbol("active")
  try {
    await warmLibra(owner, options)
    await other.stopLibra()
    await assertExited(options.modelPath)
  } finally { await releaseLibra(owner) }
}))

test("Libra streams PCM before completion, then reuses the resident worker", () => libraFixture(async (options) => {
  const chunks = []
  let completed = false
  await synthesizeLibra(["one complete text"], undefined, { ...options, onAudio: (pcm) => {
    assert.equal(completed, false)
    chunks.push(pcm)
  } })
  completed = true
  assert.equal(chunks.length, 2)
  assert.equal(Buffer.concat(chunks).length, 4800)
  const pid = await readFile(join(options.modelPath, "worker.pid"), "utf8")
  await synthesizeLibra(["buffered replay"], undefined, options)
  assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), pid)
}))

test("Libra forwards every synthesis parameter in buffered and streaming requests", () => libraFixture(async (options) => {
  for (const stream of [false, true]) {
    await synthesizeLibra(["parameter test"], undefined, { ...options, voice: "omar", lang: "en", style: "calm", pace: "slow", seed: 42, temperature: 0.7, gap: 0.6, ...(stream ? { onAudio: () => {} } : {}) })
    const request = JSON.parse(await readFile(join(options.modelPath, "request.json"), "utf8"))
    for (const [key, value] of Object.entries({ voice: "omar", lang: "en", style: "calm", pace: "slow", seed: 42, temperature: 0.7, gap: 0.6, stream })) assert.equal(request[key], value)
  }
}))

test("cancelled Libra generation keeps the preloaded model and drains before the next reading", () => libraFixture(async (options) => {
  const owner = Symbol("cancel")
  try {
    await warmLibra(owner, options)
    const original = await readFile(join(options.modelPath, "worker.pid"), "utf8")
    const controller = new AbortController()
    const pending = synthesizeLibra(["slow"], controller.signal, options)
    await delay(25)
    controller.abort()
    await assert.rejects(pending, /cancelada/)
    await warmLibra(owner, options)
    const next = await synthesizeLibra(["after cancel"], undefined, options)
    assert.ok(next.length > 44)
    assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), original)
    await stopLibra()
    await assertExited(options.modelPath)
  } finally { await releaseLibra(owner) }
}))

test("enabled Libra cancellation stops PCM delivery without unloading its model", () => libraFixture(async (options) => {
  const owner = Symbol("cancel-stream-resident")
  try {
    await warmLibra(owner, options)
    const original = await readFile(join(options.modelPath, "worker.pid"), "utf8")
    const controller = new AbortController()
    let received = 0
    await assert.rejects(synthesizeLibra(["normal stream"], controller.signal, { ...options, onAudio() {
      received++
      controller.abort()
    } }), /cancelada/)
    assert.equal(received, 1)
    await synthesizeLibra(["next reading"], undefined, options)
    assert.equal(received, 1)
    assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), original)
  } finally { await releaseLibra(owner) }
}))

test("enabled Libra ignores idle expiry and keeps its model until disable", () => libraFixture(async (options) => {
  const owner = Symbol("resident-idle")
  try {
    await warmLibra(owner, options)
    const original = await readFile(join(options.modelPath, "worker.pid"), "utf8")
    await synthesizeLibra(["first reading"], undefined, { ...options, idleTimeoutMs: 10 })
    await delay(100)
    process.kill(Number(original), 0)
    await synthesizeLibra(["after inactivity"], undefined, options)
    assert.equal(await readFile(join(options.modelPath, "worker.pid"), "utf8"), original)
  } finally { await releaseLibra(owner) }
  await assertExited(options.modelPath)
}))

test("an idle Libra worker is restored automatically after process death", () => libraFixture(async (options) => {
  const owner = Symbol("recover-idle")
  try {
    await warmLibra(owner, { ...options, recoveryDelaysMs: [10, 20, 30] })
    const original = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
    process.kill(original, "SIGKILL")
    await delay(500)
    assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "2")
    const replacement = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
    assert.notEqual(replacement, original)
    process.kill(replacement, 0)
    await synthesizeLibra(["already warm after crash"], undefined, options)
    assert.equal(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), replacement)
  } finally { await releaseLibra(owner) }
}))

test("Libra recovery survives repeated failed startups and restores the selected model", () => libraFixture(async (options) => {
  const owner = Symbol("recover-failures")
  try {
    await warmLibra(owner, { ...options, recoveryDelaysMs: [10, 20, 30] })
    await writeFile(join(options.modelPath, "warm.failures"), "5")
    const original = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
    process.kill(original, "SIGKILL")
    for (let attempt = 0; attempt < 500; attempt++) {
      if (Number(await readFile(join(options.modelPath, "worker.starts"), "utf8")) >= 7) break
      await delay(20)
    }
    assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "7")
    await synthesizeLibra(["recovered after five startup failures"], undefined, options)
    assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "7")
  } finally { await releaseLibra(owner) }
}))

test("Libra is restored after death during synthesis, without waiting for another reading", () => libraFixture(async (options) => {
  const owner = Symbol("recover-busy")
  try {
    await warmLibra(owner, { ...options, recoveryDelaysMs: [10, 20, 30] })
    const original = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
    const failed = assert.rejects(synthesizeLibra(["hang"], undefined, options))
    await delay(30)
    process.kill(original, "SIGKILL")
    await failed
    await delay(500)
    assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "2")
    process.kill(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), 0)
  } finally { await releaseLibra(owner) }
}))

test("disabling Libra during crash recovery prevents a background resurrection", () => libraFixture(async (options) => {
  const owner = Symbol("stop-recovery")
  try {
    await warmLibra(owner, { ...options, recoveryDelaysMs: [100, 100] })
    process.kill(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), "SIGKILL")
    await stopLibra()
    await delay(250)
    assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "1")
    await assertExited(options.modelPath)
  } finally { await releaseLibra(owner) }
}))

test("invalid streamed frames retire the worker and allow retry", () => libraFixture(async (options) => {
  await assert.rejects(synthesizeLibra(["invalid-stream"], undefined, { ...options, onAudio: () => {} }), /inválido/)
  await assertExited(options.modelPath)
  await synthesizeLibra(["retry-stream"], undefined, { ...options, onAudio: () => {} })
}))

test("cancellation after first PCM frame never delivers later audio", () => libraFixture(async (options) => {
  const controller = new AbortController()
  let received = 0
  await assert.rejects(synthesizeLibra(["hang-stream"], controller.signal, { ...options, onAudio: () => {
    received++
    controller.abort()
  } }), /cancelada/)
  assert.equal(received, 1)
  await assertExited(options.modelPath)
}))

test("worker failures and invalid output are explicit, without online fallback", () => fixture(async (options) => {
  await assert.rejects(synthesizeLibra(["fail"], undefined, options), /falha sintética/)
  await assertExited(options.modelPath)
  await assert.rejects(synthesizeLibra(["invalid"], undefined, options), /áudio inválido/)
  await assertExited(options.modelPath)
}))

test("deadline kills and reaps a stuck worker, allowing retry", () => fixture(async (options) => {
  await assert.rejects(synthesizeLibra(["hang"], undefined, { ...options, timeoutMs: 300 }), /demorou demais/)
  await assertExited(options.modelPath)
  assert.ok((await synthesizeLibra(["retry"], undefined, options)).length > 44)
}))

test("cancelling generation releases the model process", () => fixture(async (options) => {
  const controller = new AbortController()
  const pending = synthesizeLibra(["hang"], controller.signal, options)
  const timer = setTimeout(() => controller.abort(), 300)
  try { await assert.rejects(pending, /cancelada/) } finally { clearTimeout(timer) }
  await assertExited(options.modelPath)
}))

test("unloading the plugin stops an active model process", () => fixture(async (options) => {
  const pending = synthesizeLibra(["hang"], undefined, options)
  const timer = setTimeout(() => { void stopLibra() }, 300)
  try { await assert.rejects(pending, /interrompida/) } finally { clearTimeout(timer) }
  await assertExited(options.modelPath)
}))

test("idle expiry reaps the worker, then a later request loads a new one", () => fixture(async (options) => {
  await synthesizeLibra(["first"], undefined, { ...options, idleTimeoutMs: 50 })
  const first = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
  await delay(150)
  await assertExited(options.modelPath)
  await synthesizeLibra(["second"], undefined, options)
  assert.notEqual(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), first)
}))

test("idle deadline restarts after each use and never interrupts active generation", () => fixture(async (options) => {
  await synthesizeLibra(["first"], undefined, { ...options, idleTimeoutMs: 100 })
  const pid = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
  await synthesizeLibra(["slow"], undefined, { ...options, idleTimeoutMs: 200 })
  await delay(125)
  process.kill(pid, 0)
  await delay(175)
  await assertExited(options.modelPath)
}))

test("an abort after delivery does not unload the now-idle worker", () => fixture(async (options) => {
  const controller = new AbortController()
  await synthesizeLibra(["first"], controller.signal, options)
  const pid = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
  controller.abort()
  await synthesizeLibra(["second"], undefined, options)
  assert.equal(Number(await readFile(join(options.modelPath, "worker.pid"), "utf8")), pid)
}))

test("accepts fragmented frames and rejects oversized, truncated or missing output", () => fixture(async (options) => {
  assert.ok((await synthesizeLibra(["fragmented"], undefined, options)).length > 44)
  for (const mode of ["oversized", "truncated", "exit"]) {
    await assert.rejects(synthesizeLibra([mode], undefined, options), /inválido|não conseguiu/)
    await assertExited(options.modelPath)
  }
}))

test("changing worker configuration retires the idle process before loading another", () => fixture(async (options) => {
  await synthesizeLibra(["first"], undefined, options)
  const pid = Number(await readFile(join(options.modelPath, "worker.pid"), "utf8"))
  await fixture(async (other) => {
    await synthesizeLibra(["second"], undefined, other)
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" })
  })
}))

test("rejects missing local files, cancelled requests, empty input and concurrent loads", () => fixture(async (options) => {
  await assert.rejects(synthesizeLibra(["text"], undefined, { ...options, modelPath: join(options.modelPath, "missing") }), /ausente/)
  await assert.rejects(synthesizeLibra(["text"], AbortSignal.abort(), options))
  await assert.rejects(synthesizeLibra(["  "], undefined, options), /Não há texto/)
  const pending = synthesizeLibra(["hang"], undefined, { ...options, timeoutMs: 300 })
  await assert.rejects(synthesizeLibra(["second"], undefined, options), /outra leitura/)
  await assert.rejects(pending, /demorou demais/)
}))

test("spawn failure clears the guard so a later valid request can run", () => fixture(async (options) => {
  await assert.rejects(synthesizeLibra(["text"], undefined, { ...options, python: options.modelPath }), /iniciar/)
  assert.ok((await synthesizeLibra(["retry"], undefined, options)).length > 44)
}))

test("transient Libra failure restarts the worker and retries the same request by default", () => libraFixture(async (options) => {
  const audio = await synthesizeLibra(["retry-once"], undefined, { ...options, retryDelaysMs: undefined })
  assert.equal(audio.toString("ascii", 0, 4), "RIFF")
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "2")
  const request = JSON.parse(await readFile(join(options.modelPath, "request.json"), "utf8"))
  assert.deepEqual(request.chunks, ["retry-once"])
}))

test("stream retries resume after delivered samples even when frame boundaries change", () => libraFixture(async (options) => {
  const frames = []
  await synthesizeLibra(["retry-partial-stream"], undefined, { ...options, retryDelaysMs: [10, 20, 30], onAudio: (pcm) => frames.push(pcm) })
  assert.deepEqual(frames.map((pcm) => pcm.length), [200, 200, 4400])
  const expected = Buffer.alloc(4800)
  for (let index = 0; index < expected.length; index += 2) expected.writeInt16LE(1, index)
  assert.deepEqual(Buffer.concat(frames), expected)
}))

test("failure after all PCM but before EOF retries without duplicate audio", () => libraFixture(async (options) => {
  let bytes = 0
  await synthesizeLibra(["retry-eof"], undefined, { ...options, retryDelaysMs: [10], onAudio: (pcm) => { bytes += pcm.length } })
  assert.equal(bytes, 4800)
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "2")
}))

test("persistent failures stop after the configured retry budget", () => libraFixture(async (options) => {
  await assert.rejects(synthesizeLibra(["retry-always"], undefined, { ...options, retryDelaysMs: [10, 20, 30] }), /falha transitória/)
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "4")
  await assertExited(options.modelPath)
}))

for (const stop of [false, true]) test(`${stop ? "shutdown" : "abort"} interrupts retry backoff without restarting the worker`, () => libraFixture(async (options) => {
  const controller = new AbortController()
  const pending = synthesizeLibra(["retry-always"], controller.signal, { ...options, retryDelaysMs: [5000] })
  const rejected = assert.rejects(pending, stop ? /interrompida/ : /abort/i)
  // Wait for the first worker to fail and enter backoff, not for a fixed startup time.
  for (let index = 0; index < 100; index++) {
    try { await readFile(join(options.modelPath, "retry.attempts")); break } catch { await delay(10) }
  }
  await delay(100)
  if (stop) await stopLibra()
  else controller.abort()
  await rejected
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "1")
}))

test("audio consumer errors are not retried", () => libraFixture(async (options) => {
  await assert.rejects(synthesizeLibra(["consumer"], undefined, {
    ...options, retryDelaysMs: [10, 20, 30], onAudio: () => { throw new Error("consumer failed") },
  }), /consumer failed/)
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "1")
}))

test("retry works when another location created the shared worker", () => libraFixture(async (options) => {
  await synthesizeLibra(["first location"], undefined, options)
  const other = await import("../../src/reading/libra.ts?retry-location")
  const audio = await other.synthesizeLibra(["retry-once"], undefined, { ...options, retryDelaysMs: [10] })
  assert.equal(audio.toString("ascii", 0, 4), "RIFF")
  assert.equal(await readFile(join(options.modelPath, "worker.starts"), "utf8"), "2")
}))
