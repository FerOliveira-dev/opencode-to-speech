import { spawnOwned } from "../../owned-process.ts"
import { randomUUID } from "node:crypto"
import { request } from "node:http"
import { mkdtempSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { createServer } from "node:net"
import { setTimeout as delay } from "node:timers/promises"
import { cudaDeviceEnv, resolveGpu, type GpuInfo } from "../../gpus.ts"
import { whisperRuntime } from "./runtime.ts"
import type { SttSettings } from "../../settings"

const model = join(homedir(), ".local/share/opencode/voice-models/whisper-cpp/ggml-large-v3-turbo-q5_0.bin")
const root = join(homedir(), ".local/share/opencode/voice-models/whisper-cpp")
const endpoint = "/v1/audio/transcriptions"

const workerKey = Symbol.for("opencode-to-speech.whisper-worker.v2")
const shutdownKey = Symbol.for("opencode-to-speech.whisper-shutdown")
type WhisperWorker = Awaited<ReturnType<typeof start>>
interface SharedWorker {
  gpu: string | null
  promise: Promise<WhisperWorker>
}
const shared = globalThis as typeof globalThis & {
  [workerKey]?: SharedWorker | Promise<WhisperWorker>
  [shutdownKey]?: AbortController
}
shared[shutdownKey] ??= new AbortController()
const RETRY_DELAYS_MS = [250, 500, 1000]

// A previously loaded module instance stored the worker promise directly.
// Wrap it once so GPU identity stays shared across compatible hot reloads.
function sharedWorker(): SharedWorker | undefined {
  const raw = shared[workerKey]
  if (!raw) return undefined
  if (typeof (raw as SharedWorker).promise !== "undefined") return raw as SharedWorker
  const legacy = raw as Promise<WhisperWorker>
  const entry: SharedWorker = { gpu: null, promise: legacy }
  shared[workerKey] = entry
  const clear = () => { if (shared[workerKey] === entry) delete shared[workerKey] }
  void legacy.then((value) => value.closed.then(clear), clear)
  return entry
}

async function localPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const reservation = createServer()
    reservation.once("error", reject)
    reservation.listen(0, "127.0.0.1", () => {
      const address = reservation.address()
      if (!address || typeof address === "string") { reservation.close(); reject(new Error("Não foi possível reservar uma porta local.")); return }
      reservation.close((error) => error ? reject(error) : resolve(address.port))
    })
  })
}

async function start(device?: GpuInfo) {
  const runtime = whisperRuntime(root)
  const port = runtime.transport === "tcp" ? await localPort() : undefined
  const prefix = runtime.transport === "tcp" ? `/${randomUUID()}` : ""
  // macOS limits Unix socket paths to 103 bytes. mkdtemp makes this directory private.
  const directory = mkdtempSync("/tmp/nk-whisper-")
  const socket = join(directory, "asr.sock")
  const address = port ? { hostname: "127.0.0.1", port } : { socketPath: socket }
  const args = port ? ["--host", "127.0.0.1", "--port", String(port), "--request-path", prefix] : ["--host", socket]
  // Never serve files from the user's current project or forward shell credentials.
  const env = Object.fromEntries(["HOME", "PATH", "LANG", "TMPDIR"].filter((key) => process.env[key]).map((key) => [key, process.env[key]]))
  if (device !== undefined) Object.assign(env, cudaDeviceEnv(device))
  let child: ReturnType<typeof spawnOwned>
  try {
    child = spawnOwned(runtime.executable, ["-m", model, ...args, "--inference-path", endpoint, "--public", directory], { stdio: "pipe", cwd: directory, env })
  } catch (error) {
    rmSync(directory, { recursive: true, force: true })
    throw error
  }
  child.stdout.resume()
  child.stderr.resume()
  const lifetime = new AbortController()
  const closed = new Promise<void>((resolve) => {
    child.once("error", (error) => lifetime.abort(new Error("Não foi possível iniciar o Whisper local. Execute o setup novamente.", { cause: error })))
    child.once("close", () => {
      lifetime.abort(new Error("O Whisper local encerrou. Verifique a instalação e os pesos do modelo."))
      try { rmSync(directory, { recursive: true, force: true }) } catch { /* The worker has already exited. */ }
      resolve()
    })
  })
  const ready = (async () => {
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(35_000)])
    try {
      while (!signal.aborted) {
        const health = await call(address, prefix + "/health", signal).catch(() => undefined)
        if (health?.status === 200) return
        await delay(150, undefined, { signal })
      }
      signal.throwIfAborted()
    } catch {
      child.kill("SIGKILL")
      throw lifetime.signal.reason ?? new Error("O Whisper local não ficou pronto a tempo.")
    }
  })()
  void ready.catch(() => {})
  return { child, address, prefix, lifetime, ready, closed }
}

async function retire(pending: Promise<WhisperWorker>) {
  const current = await pending.catch(() => undefined)
  if (!current) return
  try { current.child.kill("SIGKILL") } catch { /* already gone */ }
  await current.closed
}

async function worker(gpu?: number | null) {
  const device = gpu == null ? undefined : await resolveGpu(gpu)
  const key = device ? device.uuid ?? `index:${device.index}` : null
  for (;;) {
    const current = sharedWorker()
    if (!current) {
      const pending = start(device)
      const entry: SharedWorker = { gpu: key, promise: pending }
      shared[workerKey] = entry
      const clear = () => { if (shared[workerKey] === entry) delete shared[workerKey] }
      void pending.then((value) => value.closed.then(clear), clear)
      return pending
    }
    if (current.gpu === key) return current.promise
    await retire(current.promise)
    if (shared[workerKey] === current) delete shared[workerKey]
  }
}

function call(address: { socketPath: string } | { hostname: string; port: number }, path: string, signal: AbortSignal, body?: Buffer, type?: string) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const outgoing = request({ ...address, path, signal, method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": type!, "Content-Length": body.length } : undefined,
    }, (response) => {
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => chunks.push(chunk))
      response.on("error", reject)
      response.on("end", () => resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }))
    })
    outgoing.on("error", reject)
    outgoing.end(body)
  })
}

export async function warmWhisper(gpu?: number | null): Promise<void> {
  await (await worker(gpu)).ready
}

export async function stopWhisper(): Promise<void> {
  shared[shutdownKey]!.abort(new Error("Ditado interrompido ao encerrar o Whisper local."))
  shared[shutdownKey] = new AbortController()
  const entry = sharedWorker()
  if (!entry) return
  const current = await entry.promise.catch(() => undefined)
  if (!current) {
    if (shared[workerKey] === entry) delete shared[workerKey]
    return
  }
  current.child.kill("SIGKILL")
  await current.closed
  if (shared[workerKey] === entry) delete shared[workerKey]
}

export interface WhisperTranscript {
  text: string
  avgLogprob: number | null
  detectedLanguage: string
  detectedProbability: number
}

function transcriptDetails(payload: Record<string, unknown>): WhisperTranscript {
  const text = typeof payload.text === "string" ? payload.text : (() => { throw new Error("O Whisper local devolveu uma transcrição inválida.") })()
  let avgLogprob: number | null = null
  const values: number[] = []
  if (Array.isArray(payload.segments)) {
    for (const segment of payload.segments) {
      if (!segment || typeof segment !== "object") continue
      const value = (segment as { avg_logprob?: unknown }).avg_logprob
      if (typeof value === "number" && Number.isFinite(value)) values.push(value)
    }
  }
  if (values.length) avgLogprob = values.reduce((sum, value) => sum + value, 0) / values.length
  else {
    const direct = payload.avg_logprob ?? payload.avgLogprob
    if (typeof direct === "number" && Number.isFinite(direct)) avgLogprob = direct
  }
  const rawLanguage = payload.detected_language ?? payload.detectedLanguage ?? payload.language
  const detectedLanguage = typeof rawLanguage === "string" ? rawLanguage.trim().toLowerCase() : ""
  const rawProbability = payload.detected_language_probability ?? payload.detectedProbability ?? payload.language_probability
  const detectedProbability = typeof rawProbability === "number" && Number.isFinite(rawProbability) ? rawProbability : 0
  return { text: text.trim(), avgLogprob, detectedLanguage, detectedProbability }
}

export async function transcribeWhisperDetailed(audio: Buffer, settings: SttSettings, signal?: AbortSignal): Promise<WhisperTranscript> {
  signal?.throwIfAborted()
  // Keep the complete retry sequence inside the desktop's 180-second RPC limit.
  const operationSignal = AbortSignal.any([
    shared[shutdownKey]!.signal, AbortSignal.timeout(165_000), ...(signal ? [signal] : []),
  ])
  const boundary = `voice-${randomUUID()}`
  const fields = [["language", settings.language.trim() || "auto"], ["response_format", "verbose_json"]]
  if (settings.prompt.trim()) fields.push(["prompt", settings.prompt.trim()])
  if (settings.temperature > 0) fields.push(["temperature", String(settings.temperature)])
  const body = Buffer.concat([
    ...fields.map(([name, value]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`)),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.wav"\r\nContent-Type: audio/wav\r\n\r\n`),
    audio,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  for (let attempt = 0; ; attempt++) {
    operationSignal.throwIfAborted()
    let current: WhisperWorker | undefined
    let retryable = false
    let restart = true
    try {
      current = await untilAborted(worker(settings.whisperGpu), operationSignal)
      retryable = true
      await untilAborted(current.ready, operationSignal)
      const requestSignal = AbortSignal.any([current.lifetime.signal, AbortSignal.timeout(43_000), operationSignal])
      requestSignal.throwIfAborted()
      const result = await call(current.address, current.prefix + endpoint, requestSignal, body, `multipart/form-data; boundary=${boundary}`)
      restart = false
      retryable = result.status === 408 || result.status === 429 || result.status >= 500
      if (result.status !== 200) throw new Error(`Whisper local: HTTP ${result.status} ao transcrever.`)
      const payload = JSON.parse(result.text) as Record<string, unknown> | null
      if (!payload || typeof payload !== "object") throw new Error("O Whisper local devolveu uma transcrição inválida.")
      return transcriptDetails(payload)
    } catch (error) {
      // A lost/timed-out worker must be reaped before resending the same audio.
      // Do not stop a healthy worker for an HTTP rejection or a bad transcript.
      if (current && restart) {
        current.child.kill("SIGKILL")
        await current.closed
      }
      operationSignal.throwIfAborted()
      const code = (error as { cause?: { code?: string } } | null)?.cause?.code
      const setupError = code && ["ENOENT", "EACCES", "ENOEXEC", "ENOTDIR"].includes(code)
      if (!retryable || setupError || attempt >= RETRY_DELAYS_MS.length) throw error
      await delay(RETRY_DELAYS_MS[attempt]!, undefined, { signal: operationSignal }).catch((error) => {
        throw operationSignal.reason ?? error
      })
    }
  }
}

export async function transcribeWhisper(audio: Buffer, settings: SttSettings, signal?: AbortSignal): Promise<string> {
  return (await transcribeWhisperDetailed(audio, settings, signal)).text
}

/** Waiting for model startup must remain cancellable as well as HTTP inference. */
function untilAborted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort)
      reject(signal.reason)
    }
    signal.addEventListener("abort", abort, { once: true })
    void pending.then(
      (value) => { signal.removeEventListener("abort", abort); resolve(value) },
      (error) => { signal.removeEventListener("abort", abort); reject(error) },
    )
    if (signal.aborted) abort()
  })
}
