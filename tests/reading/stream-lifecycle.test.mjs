import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { createSpeechStreams } from "../../src/reading/streams.ts"

// Lifecycle regressions for the prepared-read registry, isolated from HTTP:
// acquisition (claim once), expiry, completion and cancellation each have a
// single owner and never leave a stream hanging.

const settle = () => new Promise((resolve) => setImmediate(resolve))

test("a prepared read is claimed exactly once and finish releases it", async () => {
  const streams = createSpeechStreams()
  const entry = streams.prepare("texto preparado", {})
  assert.equal(entry.claimed, false)
  assert.equal(streams.claim(entry.id), entry)
  assert.equal(entry.claimed, true)
  assert.equal(streams.claim(entry.id), undefined)
  streams.finish(entry)
  await entry.completion
  assert.equal(streams.claim(entry.id), undefined)
})

test("cancel releases an unclaimed read and waits for a claimed one", async () => {
  const streams = createSpeechStreams()
  const idle = streams.prepare("ocioso", {})
  await streams.cancel(idle.id)
  assert.ok(idle.abort.signal.aborted)
  await idle.completion

  const busy = streams.prepare("ocupado", {})
  streams.claim(busy.id)
  let cancelled = false
  const pending = streams.cancel(busy.id).then(() => { cancelled = true })
  await settle()
  assert.equal(cancelled, false) // waits for the deliverer, not just the abort
  assert.ok(busy.abort.signal.aborted)
  streams.finish(busy)
  await pending
  assert.equal(cancelled, true)
})

test("clear aborts every pending read and completes the unclaimed ones", async () => {
  const streams = createSpeechStreams()
  const idle = streams.prepare("a", {})
  const busy = streams.prepare("b", {})
  streams.claim(busy.id)
  streams.clear()
  assert.ok(idle.abort.signal.aborted)
  assert.ok(busy.abort.signal.aborted)
  await idle.completion
  assert.equal(streams.claim(idle.id), undefined)
  // The claimed entry completes when its deliverer calls finish.
  streams.finish(busy)
  await busy.completion
})

test("an unclaimed read expires on its own and stops being claimable", async () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  try {
    const streams = createSpeechStreams()
    const entry = streams.prepare("esquecido", {})
    mock.timers.tick(60_000)
    assert.ok(entry.abort.signal.aborted)
    await entry.completion
    assert.equal(streams.claim(entry.id), undefined)
  } finally {
    mock.timers.reset()
  }
})

test("a claimed read outlives the expiry window until its deliverer finishes", async () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  try {
    const streams = createSpeechStreams()
    const entry = streams.prepare("assumido", {})
    streams.claim(entry.id)
    mock.timers.tick(120_000)
    assert.equal(entry.abort.signal.aborted, false)
    streams.finish(entry)
    await entry.completion
    assert.equal(streams.claim(entry.id), undefined)
  } finally {
    mock.timers.reset()
  }
})
