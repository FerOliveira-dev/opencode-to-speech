import assert from "node:assert/strict"
import { test } from "node:test"
import { recoverModel } from "../../src/platform/model-recovery.ts"

function fixture() {
  const controller = new AbortController()
  const waits = []
  let wanted = true, attempts = 0, fail = true
  const options = {
    signal: controller.signal,
    wanted: () => wanted,
    ensure: async () => { attempts++; if (fail) throw new Error("temporary startup failure") },
    wait: (ms, signal) => new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason)
      signal.addEventListener("abort", abort, { once: true })
      waits.push({ ms, resolve: () => {
        signal.removeEventListener("abort", abort)
        resolve()
      } })
    }),
  }
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
  const advance = async () => { const next = waits.shift(); assert.ok(next); next.resolve(); await flush(); return next.ms }
  return { controller, waits, options, flush, advance, attempts: () => attempts,
    disable: () => { wanted = false }, succeed: () => { fail = false } }
}

test("model recovery keeps retrying beyond a fixed budget with delays capped at 30 seconds", async () => {
  const f = fixture()
  const recovery = recoverModel(undefined, f.options)
  const delays = []
  for (let i = 0; i < 9; i++) delays.push(await f.advance())
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000])
  assert.equal(f.attempts(), 9)
  f.succeed()
  await f.advance(); await recovery.done
  assert.equal(recovery.running, false)
})

test("duplicate crash notifications share one recovery loop", async () => {
  const f = fixture()
  const first = recoverModel(undefined, f.options)
  assert.equal(recoverModel(first, f.options), first)
  assert.equal(f.waits.length, 1)
  f.succeed()
  await f.advance(); await first.done
  assert.equal(f.attempts(), 1)
})

test("disable and shutdown cancel recovery without resurrecting a model", async () => {
  for (const shutdown of [false, true]) {
    const f = fixture()
    const recovery = recoverModel(undefined, f.options)
    if (shutdown) f.controller.abort()
    else { f.disable(); await f.advance() }
    await recovery.done
    assert.equal(f.attempts(), 0)
    assert.equal(recovery.running, false)
  }
})

test("a later crash starts a fresh loop and an older lifetime cannot suppress it", async () => {
  const f = fixture()
  f.succeed()
  const first = recoverModel(undefined, f.options)
  await f.advance(); await first.done
  const second = recoverModel(first, f.options)
  assert.notEqual(first, second)
  await f.advance(); await second.done
  assert.equal(f.attempts(), 2)
  const next = fixture()
  const replacement = recoverModel(second, next.options)
  assert.notEqual(replacement, second)
  next.controller.abort(); await replacement.done
})
