import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

function fixture(mode, checks) {
  const home = mkdtempSync(join(tmpdir(), "whisper-retry-"))
  try {
    const root = join(home, ".local/share/opencode/voice-models/whisper-cpp")
    const executable = "runtimes/openwhispr-0.0.12-linux-x64-cuda/whisper-server"
    mkdirSync(join(root, executable, ".."), { recursive: true })
    writeFileSync(join(root, "runtime.json"), JSON.stringify({
      provider: "openwhispr", version: "0.0.12", platform: "linux-x64-cuda",
      transport: "tcp", executable,
    }))
    writeFileSync(join(root, executable), `#!${process.execPath}
const http = require("node:http")
const fs = require("node:fs")
const home = process.env.HOME
const mode = ${JSON.stringify(mode)}
const read = (name, fallback) => { try { return JSON.parse(fs.readFileSync(home + "/" + name)) } catch { return fallback } }
const write = (name, value) => fs.writeFileSync(home + "/" + name, JSON.stringify(value))
const starts = read("starts", 0) + 1
write("starts", starts)
write("pid", process.pid)
if (mode === "startup-once" && starts === 1) process.exit(1)
const args = process.argv.slice(2)
const get = (name) => args[args.indexOf(name) + 1]
http.createServer((req, res) => {
  if (req.url.endsWith("/health")) {
    if (mode === "startup-hang") res.writeHead(503)
    res.end("{}")
    return
  }
  const parts = []
  req.on("data", (part) => parts.push(part))
  req.on("end", () => {
    const requests = read("requests", [])
    requests.push(Buffer.concat(parts).toString("base64"))
    write("requests", requests)
    if (mode === "hang" || (mode === "timeout-once" && requests.length === 1)) return
    if (mode === "crash-once" && requests.length === 1) process.exit(1)
    if (mode === "always-503" || (mode === "http-503" && requests.length === 1)) { res.writeHead(503); res.end("{}"); return }
    if (mode === "http-429" && requests.length === 1) { res.writeHead(429); res.end("{}"); return }
    if (mode === "http-400") { res.writeHead(400); res.end("{}"); return }
    if (mode === "bad-json") { res.end("{"); return }
    if (mode === "bad-text") { res.end(JSON.stringify({text:42})); return }
    res.end(JSON.stringify({text: mode === "empty" ? "" : "  Ditado preservado.  "}))
  })
}).listen(Number(get("--port")), get("--host"))
`, { mode: 0o755 })
    const module = new URL("../src/stt/whisper/transcribe.ts", import.meta.url).href
    const child = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", `
      import assert from "node:assert/strict"
      import { readFileSync } from "node:fs"
      import { setTimeout as delay } from "node:timers/promises"
      import { transcribeWhisper, stopWhisper, warmWhisper } from ${JSON.stringify(module)}
      const settings = {language:"pt", prompt:"contexto do ditado", temperature:0}
      const audio = Buffer.from("gravação original")
      const read = (name, fallback) => { try { return JSON.parse(readFileSync(process.env.HOME + "/" + name)) } catch { return fallback } }
      async function waitFor(name) {
        for (let attempt = 0; attempt < 500; attempt++) {
          if (read(name, null) !== null) return
          await delay(10)
        }
        throw new Error("fixture timeout: " + name)
      }
      try { ${checks} } finally { await stopWhisper() }
    `], { encoding: "utf8", timeout: 20_000, env: { ...process.env, HOME: home } })
    assert.equal(child.status, 0, child.stderr || child.error?.message)
  } finally { rmSync(home, { recursive: true, force: true }) }
}

for (const mode of ["crash-once", "http-503", "http-429", "startup-once"]) {
  test(`Whisper retries ${mode} with the original recording`, () => fixture(mode, `
    assert.equal(await transcribeWhisper(audio, settings), "Ditado preservado.")
    const requests = read("requests", [])
    assert.equal(requests.length, ${mode === "startup-once" ? 1 : 2})
    assert.equal(read("starts"), ${mode === "crash-once" || mode === "startup-once" ? 2 : 1})
    for (const body of requests) {
      const decoded = Buffer.from(body, "base64").toString()
      assert.ok(decoded.includes(audio.toString()))
      assert.ok(decoded.includes(settings.prompt))
    }
    if (requests.length > 1) assert.equal(requests[0], requests[1])
  `))
}

test("Whisper stops after three retries on persistent failures", () => fixture("always-503", `
  await assert.rejects(transcribeWhisper(audio, settings), /HTTP 503/)
  assert.equal(read("requests").length, 4)
`))

for (const mode of ["http-400", "bad-json", "bad-text"]) {
  test(`Whisper does not retry a permanent ${mode} response`, () => fixture(mode, `
    await assert.rejects(transcribeWhisper(audio, settings))
    assert.equal(read("requests").length, 1)
    assert.equal(read("starts"), 1)
  `))
}

test("Whisper does not retry silence", () => fixture("empty", `
  assert.equal(await transcribeWhisper(audio, settings), "")
  assert.equal(read("requests").length, 1)
`))

for (const stop of [false, true]) {
  test(`Whisper ${stop ? "shutdown" : "cancellation"} interrupts retry backoff`, () => fixture("always-503", `
    const controller = new AbortController()
    const pending = transcribeWhisper(audio, settings, controller.signal)
    const rejected = assert.rejects(pending, /cancelado|interrompido/)
    await waitFor("requests")
    await delay(80)
    if (${stop}) await stopWhisper()
    else controller.abort(new Error("Ditado cancelado"))
    await rejected
    await delay(300)
    assert.equal(read("requests").length, 1)
    assert.equal(read("starts"), 1)
  `))
}

for (const mode of ["hang", "startup-hang"]) {
  test(`Whisper cancellation interrupts ${mode} and reaps the worker`, () => fixture(mode, `
    const controller = new AbortController()
    const pending = transcribeWhisper(audio, settings, controller.signal)
    const rejected = assert.rejects(pending, /Ditado cancelado/)
    await waitFor(${JSON.stringify(mode === "hang" ? "requests" : "pid")})
    controller.abort(new Error("Ditado cancelado"))
    await rejected
    assert.equal(read("starts"), 1)
    assert.throws(() => process.kill(read("pid"), 0), {code:"ESRCH"})
  `))
}

test("already cancelled dictation never starts Whisper", () => fixture("normal", `
  await assert.rejects(transcribeWhisper(audio, settings, AbortSignal.abort()))
  assert.equal(read("starts", 0), 0)
`))

test("a timed-out transcription restarts Whisper before resending the recording", () => fixture("timeout-once", `
  const timeout = AbortSignal.timeout.bind(AbortSignal)
  AbortSignal.timeout = (ms) => timeout(ms === 43_000 ? 100 : ms)
  assert.equal(await transcribeWhisper(audio, settings), "Ditado preservado.")
  assert.equal(read("starts"), 2)
  const requests = read("requests")
  assert.equal(requests.length, 2)
  assert.equal(requests[0], requests[1])
`))

test("the total retry deadline stops a hung transcription", () => fixture("hang", `
  await warmWhisper()
  const timeout = AbortSignal.timeout.bind(AbortSignal)
  AbortSignal.timeout = (ms) => timeout(ms === 165_000 ? 100 : ms)
  await assert.rejects(transcribeWhisper(audio, settings), {name:"TimeoutError"})
  assert.equal(read("starts"), 1)
  assert.equal(read("requests").length, 1)
  assert.throws(() => process.kill(read("pid"), 0), {code:"ESRCH"})
`))
