import assert from "node:assert/strict"
import { EventEmitter } from "node:events"
import { connect } from "node:net"
import { Server } from "node:http"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { createVoiceTransport } = await importBuild({
  entryPoints: ["src/server/audio-transport.ts"],
})
const { createSpeechStreams } = await importBuild({
  entryPoints: ["src/reading/streams.ts"],
})

const makeTransport = () => createVoiceTransport({
  reads: {
    claim: () => undefined,
    finish: () => {},
  },
  secret: "test-secret",
  deliver: async () => {},
})

test("transport startup is shared and shutdown is idempotent", async () => {
  const transport = makeTransport()
  const [first, concurrent] = await Promise.all([transport.start(), transport.start()])
  assert.ok(first > 0)
  assert.equal(concurrent, first)
  assert.equal(transport.boundPort(), first)
  transport.stop()
  transport.stop()
  assert.equal(transport.boundPort(), 0)
  assert.equal(await transport.start(), 0)
})

test("a synchronous listen failure resolves unavailable and can be stopped", async () => {
  const originalListen = Server.prototype.listen
  Server.prototype.listen = function () {
    throw Object.assign(new Error("listener refused"), { code: "EACCES" })
  }
  const transport = makeTransport()
  try {
    assert.equal(await transport.start(), 0)
    assert.equal(transport.boundPort(), 0)
  } finally {
    Server.prototype.listen = originalListen
    transport.stop()
  }
})

test("stopping during startup settles the pending start and closes the real socket", async () => {
  const transport = makeTransport()
  try {
    const pending = transport.start()
    transport.stop()
    assert.equal(await pending, 0)
    assert.equal(transport.boundPort(), 0)
    assert.equal(await transport.start(), 0)
  } finally {
    transport.stop()
  }
})

test("a bind scheduled after stop is closed and late errors remain handled", async () => {
  const server = new Server()
  const nativeListen = Server.prototype.listen
  let bindQueued
  const bindWasQueued = new Promise((resolve) => { bindQueued = resolve })
  server.listen = (...args) => {
    setImmediate(() => nativeListen.apply(server, args))
    bindQueued()
    return server
  }
  const transport = createVoiceTransport({
    reads: { claim: () => undefined, finish: () => {} },
    secret: "test-secret",
    deliver: async () => {},
    server,
  })
  const pending = transport.start()
  await bindWasQueued
  transport.stop()
  assert.equal(await pending, 0)
  const lateListening = new Promise((resolve) => server.once("listening", resolve))
  await lateListening
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(server.listening, false)
  assert.equal(server.address(), null)
  assert.equal(transport.boundPort(), 0)
})

test("a delayed bind error after stop is consumed without reviving startup", async () => {
  const server = new Server()
  let bindQueued
  const bindWasQueued = new Promise((resolve) => { bindQueued = resolve })
  server.listen = () => {
    setImmediate(() => server.emit("error", new Error("late bind failure")))
    bindQueued()
    return server
  }
  const transport = createVoiceTransport({
    reads: { claim: () => undefined, finish: () => {} },
    secret: "test-secret",
    deliver: async () => {},
    server,
  })
  const pending = transport.start()
  await bindWasQueued
  transport.stop()
  assert.equal(await pending, 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(transport.boundPort(), 0)
})

test("stop closes an already bound loopback socket", async () => {
  const transport = makeTransport()
  const port = await transport.start()
  assert.ok(port > 0)
  transport.stop()
  try {
    const accepted = await new Promise((resolve) => {
      const socket = connect({ host: "127.0.0.1", port })
      socket.once("connect", () => {
        socket.destroy()
        resolve(true)
      })
      socket.once("error", () => resolve(false))
    })
    assert.equal(accepted, false)
    assert.equal(transport.boundPort(), 0)
  } finally {
    transport.stop()
  }
})

function transferFixture(deliver, responseOverrides = {}) {
  const reads = createSpeechStreams()
  const nativeFinish = reads.finish
  let finishes = 0
  reads.finish = (entry) => {
    finishes++
    nativeFinish(entry)
  }
  const entry = reads.prepare("prepared text", {})
  const server = new Server()
  server.listen = () => server
  server.close = (callback) => {
    callback?.()
    return server
  }
  const response = new EventEmitter()
  response.chunks = []
  response.endCalls = 0
  response.destroyCalls = 0
  response.writeHead = () => {}
  response.write = (chunk) => {
    response.chunks.push(chunk.toString())
    return true
  }
  response.end = () => { response.endCalls++ }
  response.destroy = () => {
    response.destroyCalls++
    response.emit("close")
    return response
  }
  Object.assign(response, responseOverrides)
  const transport = createVoiceTransport({ reads, secret: "audit", deliver, server })
  server.emit("request", { url: `/voice?id=${entry.id}&token=audit` }, response)
  return { reads, entry, response, transport, finishCount: () => finishes }
}

test("transfer success ends once and releases its registry entry once", async () => {
  const fixture = transferFixture((_text, _settings, write) => {
    write(Buffer.from("audio"))
  })
  await fixture.entry.completion
  assert.deepEqual(fixture.response.chunks, ["audio"])
  assert.equal(fixture.response.endCalls, 1)
  assert.equal(fixture.finishCount(), 1)
  fixture.transport.stop()
})

test("transfer synchronous throws and rejected writers release exactly once", async () => {
  for (const deliver of [
    () => { throw new Error("sync writer failure") },
    async () => { throw new Error("async writer failure") },
  ]) {
    const fixture = transferFixture(deliver)
    await fixture.entry.completion
    assert.equal(fixture.response.destroyCalls, 1)
    assert.equal(fixture.finishCount(), 1)
    fixture.transport.stop()
  }
})

test("disconnect aborts synthesis, drops later audio and waits for the writer", async () => {
  let unblock
  let signal
  const fixture = transferFixture(async (_text, _settings, write, abortSignal) => {
    signal = abortSignal
    write(Buffer.from("before"))
    await new Promise((resolve) => { unblock = resolve })
    write(Buffer.from("after"))
  })
  fixture.response.emit("close")
  assert.equal(signal.aborted, true)
  assert.equal(fixture.finishCount(), 0)
  unblock()
  await fixture.entry.completion
  assert.deepEqual(fixture.response.chunks, ["before"])
  assert.equal(fixture.finishCount(), 1)
  fixture.transport.stop()
})

test("registry cancel aborts the writer and suppresses chunks produced afterward", async () => {
  let unblock
  const fixture = transferFixture(async (_text, _settings, write) => {
    write(Buffer.from("before"))
    await new Promise((resolve) => { unblock = resolve })
    write(Buffer.from("after-abort"))
  })
  const cancellation = fixture.reads.cancel(fixture.entry.id)
  assert.equal(fixture.entry.abort.signal.aborted, true)
  assert.equal(fixture.finishCount(), 0)
  unblock()
  await cancellation
  assert.deepEqual(fixture.response.chunks, ["before"])
  assert.equal(fixture.finishCount(), 1)
  fixture.transport.stop()
})

test("shutdown cancels active transfers but keeps registry completion tied to writer exit", async () => {
  let unblock
  let signal
  const fixture = transferFixture(async (_text, _settings, _write, abortSignal) => {
    signal = abortSignal
    await new Promise((resolve) => { unblock = resolve })
  })
  fixture.transport.stop()
  assert.equal(signal.aborted, true)
  assert.equal(fixture.finishCount(), 0)
  unblock()
  await fixture.entry.completion
  assert.equal(fixture.finishCount(), 1)
})

test("header failure releases the claimed entry without starting synthesis", async () => {
  let writerCalls = 0
  const fixture = transferFixture(() => { writerCalls++ }, {
    writeHead: () => { throw new Error("header failure") },
  })
  await fixture.entry.completion
  assert.equal(writerCalls, 0)
  assert.equal(fixture.response.destroyCalls, 1)
  assert.equal(fixture.finishCount(), 1)
  fixture.transport.stop()
})
