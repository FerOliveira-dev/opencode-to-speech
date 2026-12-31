// Explicit hardware integration: VOICE_NATIVE_PCM_TEST=1 node --test tests/native-pcm.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"
import { createServer } from "node:http"
import { spawn } from "node:child_process"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createInterface } from "node:readline"

const enabled = process.platform === "darwin" && process.env.VOICE_NATIVE_PCM_TEST === "1"
const python = process.env.VOICE_NATIVE_PYTHON || join(homedir(), ".local/share/opencode/voice-models/libra-tts/.venv/bin/python")
const helper = fileURLToPath(new URL("../../tools/libra-local/play-stream.py", import.meta.url))

async function fixture(handler) {
  const requests = []
  const server = createServer((request, response) => {
    requests.push({ method: request.method, range: request.headers.range })
    response.writeHead(200, { "Content-Type": "application/x-libra-pcm" })
    handler(response)
  })
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve))
  const child = spawn(python, ["-u", helper, `http://127.0.0.1:${server.address().port}/voice`, "0"], {
    stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  })
  const events = []
  const waiters = new Map()
  const timer = setTimeout(() => child.kill(), 15_000)
  let stderr = ""
  child.stderr.on("data", chunk => { stderr += chunk })
  createInterface({ input: child.stdout }).on("line", line => {
    const event = JSON.parse(line)
    events.push(event)
    waiters.get(event.event)?.(event)
  })
  const done = new Promise(resolve => child.on("close", code => { clearTimeout(timer); resolve({ code, stderr }) }))
  return {
    events, requests, done,
    wait: name => events.find(event => event.event === name) || new Promise(resolve => waiters.set(name, resolve)),
    command: command => child.stdin.write(JSON.stringify({ command }) + "\n"),
    close: async () => { child.kill(); await done; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) },
  }
}

function frame(samples = 48000) {
  const pcm = Buffer.alloc(samples * 2)
  const header = Buffer.alloc(4)
  header.writeUInt32LE(pcm.length)
  return Buffer.concat([header, pcm])
}

test("macOS PCM output starts before EOF, resumes after pause and drains before completion", { skip: !enabled, timeout: 20_000 }, async () => {
  let response
  const fx = await fixture(res => {
    response = res
    const bytes = frame()
    res.write(bytes.subarray(0, 1))
    res.write(bytes.subarray(1, 19))
    res.write(bytes.subarray(19))
  })
  try {
    await fx.wait("started")
    assert.ok(!fx.events.some(event => event.event === "synthesis-ended"))
    fx.command("pause")
    await fx.wait("paused")
    fx.command("resume")
    await fx.wait("resumed")
    response.end(Buffer.alloc(4))
    assert.equal((await fx.done).code, 0)
    assert.deepEqual(fx.events.filter(event => !["paused", "resumed"].includes(event.event)).map(event => event.event), ["started", "synthesis-ended", "completed"])
    assert.equal(fx.events.at(-1).bytes, 96000)
    assert.deepEqual(fx.requests, [{ method: "GET", range: undefined }])
  } finally { await fx.close() }
})

test("macOS PCM stop during paused streaming terminates without completion", { skip: !enabled, timeout: 20_000 }, async () => {
  const fx = await fixture(res => res.write(frame()))
  try {
    await fx.wait("started")
    fx.command("pause")
    await fx.wait("paused")
    fx.command("stop")
    const started = Date.now()
    assert.equal((await fx.done).code, 0)
    assert.ok(Date.now() - started < 2000, "stop must not wait for the network timeout")
    assert.ok(!fx.events.some(event => event.event === "completed"))
  } finally { await fx.close() }
})

test("macOS PCM rejects a truncated frame rather than reporting completion", { skip: !enabled, timeout: 20_000 }, async () => {
  const fx = await fixture(res => res.end(frame().subarray(0, 5000)))
  try {
    assert.equal((await fx.done).code, 1)
    assert.ok(fx.events.some(event => event.event === "error" && /incompleto/.test(event.message)))
    assert.ok(!fx.events.some(event => event.event === "completed"))
  } finally { await fx.close() }
})
