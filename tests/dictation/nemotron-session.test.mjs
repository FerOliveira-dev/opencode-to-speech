import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs, importBuild } from "../helpers/build-module.mjs"
import { serverStubs } from "../helpers/server-module.mjs"

const module = await prepareCommonJs({ entryPoints: ["src/dictation/nemotron/session.ts"] })
// The real server contract: captureRuntime takes no input, so GUI callers must
// send an empty object instead of any engine selector.
const { SpeechRpcContract } = await importBuild({ entryPoints: ["src/server/rpc.ts"], plugins: [serverStubs()] })
const captureInputSchema = SpeechRpcContract.methods.captureRuntime.input

function fixture() {
  const children = [], waits = [], rpcCalls = []
  const { createNemotronSession } = module.run({
    task: { wait: (seconds) => new Promise((resolve) => waits.push({ seconds, resolve })) },
  })
  const rt = {
    settings: { enabled: true, stt: { provider: "nemotron" } },
    rpc: async (method, input) => { rpcCalls.push([method, input]); return { program: "worker", args: [], resident: true } },
    S: { Process: { Spawn() {
      let output, exit
      const closed = new Promise((resolve) => { exit = resolve })
      const child = {
        writes: [], kills: 0,
        Write(line) { this.writes.push(line) },
        Kill() { this.kills++; exit({ code: 1 }) },
        WaitAsync: () => closed,
        Output: { Connect(callback) {
          output = callback
          return { Disconnect() { output = undefined } }
        } },
        event: (event) => output?.("stdout", JSON.stringify(event)),
        exit: () => exit({ code: 1 }),
      }
      children.push(child)
      return child
    } } },
  }
  const session = createNemotronSession(rt)
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
  const advance = async (seconds) => {
    const index = waits.findLastIndex((wait) => wait.seconds === seconds)
    assert.notEqual(index, -1, `missing ${seconds}s timer`)
    waits.splice(index, 1)[0].resolve()
    await flush()
  }
  const ready = async () => {
    const pending = session.prepare()
    await flush()
    children.at(-1).event({ event: "ready" })
    await pending
  }
  return { rt, children, waits, rpcCalls, session, flush, advance, ready }
}

test("an unexpectedly exited resident is preloaded again before the next dictation", async () => {
  const f = fixture()
  await f.ready()
  f.children[0].exit(); await f.flush()
  await f.advance(1)
  assert.equal(f.children.length, 2)
  assert.deepEqual(f.children[1].writes, [])
  f.children[1].event({ event: "ready" }); await f.flush()
  assert.equal((await f.session.prepare()).child, f.children[1])
  f.session.dispose(); await f.flush()
})

test("Nemotron keeps recovering through repeated startup failures rather than giving up after three retries", async () => {
  const f = fixture()
  await f.ready()
  const originalRpc = f.rt.rpc
  let attempts = 0
  f.rt.rpc = async (...args) => {
    if (++attempts <= 5) throw new Error("temporary failure")
    return originalRpc(...args)
  }
  f.children[0].exit(); await f.flush()
  for (const seconds of [1, 2, 4, 8, 16]) await f.advance(seconds)
  assert.equal(f.children.length, 1)
  await f.advance(30)
  assert.equal(f.children.length, 2)
  f.children[1].event({ event: "ready" }); await f.flush()
  assert.equal((await f.session.prepare()).child, f.children[1])
  f.session.dispose(); await f.flush()
})

test("a process that dies during initial model loading is also restored", async () => {
  const f = fixture()
  const rejected = assert.rejects(f.session.prepare(), /encerrou/)
  await f.flush()
  f.children[0].exit(); await f.flush(); await rejected
  await f.advance(1)
  assert.equal(f.children.length, 2)
  f.children[1].event({ event: "ready" }); await f.flush()
  assert.equal((await f.session.prepare()).child, f.children[1])
  f.session.dispose(); await f.flush()
})

test("disable while recovery is waiting never reloads a model", async () => {
  const f = fixture()
  await f.ready()
  f.children[0].exit(); await f.flush()
  f.rt.settings.enabled = false
  f.session.syncSettings()
  await f.advance(1)
  assert.equal(f.children.length, 1)
  f.session.dispose()
})

test("worker exit while reusing a warm session cannot return a dead process", async () => {
  const f = fixture()
  await f.ready()
  const prepared = f.session.prepare()
  f.children[0].exit(); await f.flush()
  assert.equal(f.children.length, 2)
  f.children[1].event({ event: "ready" }); await f.flush()
  assert.equal((await prepared).child, f.children[1])
  f.session.dispose(); await f.flush()
})

test("cancel releases microphone ownership without unloading the resident model", async () => {
  const f = fixture()
  await f.ready()
  f.session.start()
  f.session.cancel()
  f.session.cancel()
  assert.deepEqual(f.children[0].writes, ["start\n", "stop\n"])
  f.children[0].event({ event: "stop-forwarded" })
  await f.advance(2)
  await f.advance(2)
  assert.equal(f.children[0].kills, 0)
  assert.ok(f.waits.some((wait) => wait.seconds === 86))
  f.children[0].event({ event: "ready" }); await f.flush()
  await f.advance(86)
  assert.equal((await f.session.prepare()).child, f.children[0])
  assert.equal(f.children.length, 1)
  f.session.dispose(); await f.flush()
})

test("an already acknowledged stop is not mistaken for an unresponsive worker", async () => {
  const f = fixture()
  await f.ready()
  f.session.start()
  f.children[0].event({ event: "stop-forwarded" })
  f.session.release()
  await f.advance(2); await f.advance(2)
  assert.equal(f.children[0].kills, 0)
  f.children[0].event({ event: "ready" }); await f.flush()
  f.session.dispose(); await f.flush()
})

test("a genuinely unresponsive capture is reaped and its model preloaded again", async () => {
  const f = fixture()
  await f.ready()
  f.session.start()
  f.session.release()
  await f.advance(2); await f.advance(2)
  assert.equal(f.children[0].kills, 1)
  assert.equal(f.children.length, 2)
  f.children[1].event({ event: "ready" }); await f.flush()
  f.session.dispose(); await f.flush()
})

test("captureRuntime callers send only the empty input the real contract allows", async () => {
  // Shape of the actual server-side schema for captureRuntime.
  assert.equal(captureInputSchema.type, "object")
  assert.deepEqual(Object.keys(captureInputSchema.properties ?? {}), [])
  assert.equal(captureInputSchema.additionalProperties, false)

  // A double that consults the real schema (properties/additionalProperties
  // loaded from src/server/rpc.ts) — it is not the host's decoder. It fails on
  // any key outside the schema, so an engine-selector payload cannot pass
  // unnoticed in these tests.
  const validate = async (method, input) => {
    if (method !== "captureRuntime") return
    for (const key of Object.keys(input ?? {})) {
      if (!(key in (captureInputSchema.properties ?? {}))) throw new Error(`Expected never at ["${key}"]`)
    }
  }
  // Boundary: through this double, the obsolete engine payload fails against
  // the shape the real schema requires, while the empty object passes.
  await assert.rejects(validate("captureRuntime", { engine: "nemotron" }), /Expected never at \["engine"\]/)
  await assert.doesNotReject(validate("captureRuntime", {}))

  // Exercise prepare, settings-driven reload and recovery against the double.
  const f = fixture()
  f.rt.rpc = async (method, input) => {
    f.rpcCalls.push([method, input])
    await validate(method, input)
    return { program: "worker", args: [], resident: true }
  }
  await f.ready()
  assert.equal(f.rpcCalls.length, 1)
  f.rt.settings.stt.nemotronLanguage = "auto"
  f.session.syncSettings(); await f.flush()
  assert.equal(f.children.length, 2)
  f.children[1].exit(); await f.flush()
  await f.advance(1)
  assert.equal(f.children.length, 3)
  f.session.dispose(); await f.flush()
  const runtimeCalls = f.rpcCalls.filter(([method]) => method === "captureRuntime")
  assert.ok(runtimeCalls.length >= 3, `esperava prepare + recarga + recuperação, obtive ${runtimeCalls.length}`)
  for (const [, input] of runtimeCalls) {
    // The session module runs in a fresh V8 context; spread normalizes the
    // realm before the strict comparison so only the shape is checked.
    assert.equal(typeof input, "object")
    assert.deepEqual({ ...input }, {})
  }
})
