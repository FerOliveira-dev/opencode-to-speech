// Resident Libra process and synthesis protocol.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { spawnOwned } from "../platform/owned-process.ts"
import { cudaDeviceEnv, resolveGpu, type GpuInfo } from "../platform/gpus.ts"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { recoverModel, type ModelRecovery } from "../platform/model-recovery.ts"

interface LibraOptions {
  engine?: "libra"
  python?: string
  modelPath?: string
  script?: string
  timeoutMs?: number
  idleTimeoutMs?: number
  retryDelaysMs?: readonly number[]
  style?: string
  voice?: string
  lang?: string
  pace?: string
  seed?: number
  temperature?: number
  gap?: number
  gpu?: number | null
  warm?: boolean
  recoveryDelaysMs?: readonly number[]
  onAudio?: (pcm: Buffer) => void
}

interface Generation {
  resolve: (audio: Buffer) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
  signal?: AbortSignal
  abort: () => void
  header: Buffer
  size?: number
  parts: Buffer[]
  bytes: number
  idleTimeoutMs: number
  onAudio?: (pcm: Buffer) => void
  streamedBytes?: number
  cancelled?: boolean
  drained: Promise<void>
  finishDrain: () => void
}

interface Worker {
  child: ChildProcessWithoutNullStreams
  key: string
  requestedGpu?: number
  closed: Promise<void>
  closing: boolean
  failure?: Error
  pending?: Generation
  idle?: ReturnType<typeof setTimeout>
  stderr: string
  retryable: boolean
}

const retryableError = Symbol.for("opencode-to-speech.retryable-generation-error")
class RetryableGenerationError extends Error {
  readonly [retryableError] = true
}

const MAX_AUDIO_BYTES = 128 * 1024 * 1024
interface LibraState {
  active?: Worker
  libraEnabled: boolean
  libraWarming?: Promise<void>
  owners: Set<symbol>
  shutdown?: AbortController
  recovery?: ModelRecovery
  residentOptions?: LibraOptions
}

// Locations load separate module instances inside the same OpenCode service.
// Keep the historical key so hot reloads share the existing worker and owners.
const stateKey = Symbol.for("opencode-to-speech.pocket-worker")
const shared = globalThis as typeof globalThis & { [stateKey]?: LibraState }
const state = shared[stateKey] ??= { libraEnabled: false, owners: new Set() }
state.shutdown ??= new AbortController()

function recoverLibra(): void {
  if (!state.libraEnabled || !state.owners.size) return
  const signal = state.shutdown!.signal
  state.recovery = recoverModel(state.recovery, {
    signal,
    wanted: () => state.libraEnabled && state.owners.size > 0,
    ensure: async () => {
      signal.throwIfAborted()
      await warmLibra(undefined, state.residentOptions)
    },
    delaysMs: state.residentOptions?.recoveryDelaysMs,
  })
}

function terminate(worker: Worker, error?: Error, retryable = true): Promise<void> {
  if (!retryable) worker.retryable = false
  worker.failure ??= error
  worker.closing = true
  clearTimeout(worker.idle)
  worker.child.kill("SIGKILL")
  return worker.closed
}

export function stopLibra(): Promise<void> {
  state.libraEnabled = false
  state.residentOptions = undefined
  const error = new Error("Leitura interrompida ao encerrar o Libra TTS.")
  state.shutdown!.abort(error)
  state.shutdown = new AbortController()
  return state.active ? terminate(state.active, error, false) : Promise.resolve()
}

export function retainLibra(owner: symbol): void {
  state.owners.add(owner)
}

export function releaseLibra(owner: symbol): Promise<void> {
  if (!state.owners.delete(owner) || state.owners.size) return Promise.resolve()
  return stopLibra()
}

function detach(worker: Worker): Generation | undefined {
  const pending = worker.pending
  if (!pending) return
  clearTimeout(pending.timer)
  pending.signal?.removeEventListener("abort", pending.abort)
  worker.pending = undefined
  pending.finishDrain?.() // Compatible with a generation begun before a hot reload.
  return pending
}

function receive(worker: Worker, part: Buffer): void {
  if (worker.closing) return
  const pending = worker.pending
  if (!pending) { void terminate(worker, new Error("O Libra TTS devolveu uma resposta inesperada.")); return }
  if (pending.onAudio) {
    receiveStream(worker, pending, part)
    return
  }
  if (pending.header.length < 4) {
    const needed = 4 - pending.header.length
    pending.header = Buffer.concat([pending.header, part.subarray(0, needed)])
    part = part.subarray(needed)
    if (pending.header.length < 4) return
    pending.size = pending.header.readUInt32LE(0)
    if (pending.size <= 44 || pending.size > MAX_AUDIO_BYTES) {
      void terminate(worker, new Error("O Libra TTS devolveu um áudio inválido ou acima do limite de memória."))
      return
    }
  }
  pending.bytes += part.length
  if (pending.bytes > pending.size!) {
    void terminate(worker, new Error("O Libra TTS devolveu um áudio inválido."))
    return
  }
  if (part.length) pending.parts.push(part)
  if (pending.bytes !== pending.size) return
  const audio = Buffer.concat(pending.parts, pending.bytes)
  if (audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE") {
    void terminate(worker, new Error("O Libra TTS devolveu um áudio inválido."))
    return
  }
  detach(worker)
  if (pending.idleTimeoutMs > 0) {
    worker.idle = setTimeout(() => { void terminate(worker) }, pending.idleTimeoutMs)
    worker.idle.unref()
  }
  pending.resolve(audio)
}

function receiveStream(worker: Worker, pending: Generation, part: Buffer): void {
  while (part.length) {
    if (pending.size === undefined) {
      const needed = 4 - pending.header.length
      pending.header = Buffer.concat([pending.header, part.subarray(0, needed)])
      part = part.subarray(needed)
      if (pending.header.length < 4) return
      pending.size = pending.header.readUInt32LE(0)
      pending.header = Buffer.alloc(0)
      if (!pending.size) {
        if (!pending.streamedBytes || part.length) { void terminate(worker, new Error("Stream Libra inválido.")); return }
        detach(worker)
        pending.resolve(Buffer.alloc(0))
        return
      }
      if (pending.size % 2 || pending.size > MAX_AUDIO_BYTES || (pending.streamedBytes ?? 0) + pending.size > MAX_AUDIO_BYTES) {
        void terminate(worker, new Error("Stream Libra acima do limite ou inválido."))
        return
      }
    }
    const length = Math.min(part.length, pending.size - pending.bytes)
    pending.parts.push(part.subarray(0, length))
    pending.bytes += length
    part = part.subarray(length)
    if (pending.bytes !== pending.size) continue
    const audio = Buffer.concat(pending.parts, pending.bytes)
    pending.streamedBytes = (pending.streamedBytes ?? 0) + pending.bytes
    pending.parts = []
    pending.bytes = 0
    pending.size = undefined
    try { if (!pending.cancelled) pending.onAudio!(audio) } catch (error) {
      void terminate(worker, error instanceof Error ? error : new Error("Falha no stream Libra."), false)
      return
    }
    if (worker.closing) return
  }
}

function startWorker(python: string, modelPath: string, script: string, key: string, engine?: LibraOptions["engine"], device?: GpuInfo, requestedGpu?: number): Worker {
  const args = ["-u", script, "--model", modelPath]
  if (engine) args.push("--engine", engine)
  const name = "Libra TTS"
  const child = spawnOwned(python, args, {
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      HOME: homedir(), PATH: engine ? `${process.env.PATH || "/usr/bin:/bin"}:/opt/homebrew/bin` : process.env.PATH, TMPDIR: process.env.TMPDIR,
      LANG: process.env.LANG || "en_US.UTF-8",
      HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1", HF_HUB_DISABLE_TELEMETRY: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      ...(device === undefined ? {} : cudaDeviceEnv(device)),
    },
  })
  let closed!: () => void
  const worker: Worker = { child, key, requestedGpu, closed: new Promise<void>((resolve) => { closed = resolve }), closing: false, stderr: "", retryable: true }
  child.stdout.on("data", (part: Buffer) => receive(worker, part))
  child.stderr.on("data", (part: Buffer) => {
    worker.stderr = (worker.stderr + part.toString()).slice(-4000)
  })
  child.stdin.on("error", () => { void terminate(worker, new Error("Não foi possível enviar o texto ao Libra TTS.")) })
  child.on("error", () => {
    worker.retryable = false
    worker.failure ??= new Error("Não foi possível iniciar o processo local do Libra TTS.")
  })
  child.on("close", () => {
    clearTimeout(worker.idle)
    if (state.active === worker) state.active = undefined
    const pending = detach(worker)
    const detail = worker.stderr.split("\n").find((line) => /^VOICE_ERROR:/.test(line))
    const error = worker.failure ?? new Error(detail?.replace(/^VOICE_ERROR:/, `${name}:`) || `O ${name} local não conseguiu gerar o áudio.`)
    pending?.reject(worker.retryable ? new RetryableGenerationError(error.message, { cause: error }) : error)
    closed()
    recoverLibra()
  })
  return worker
}

export async function synthesizeLibra(
  chunks: string[],
  signal?: AbortSignal,
  options: LibraOptions = {},
): Promise<Buffer> {
  const shutdown = state.shutdown!.signal
  const retrySignal = signal ? AbortSignal.any([signal, shutdown]) : shutdown
  const delays = options.retryDelaysMs ?? [250, 500, 1000]
  let delivered = 0
  for (let attempt = 0; ; attempt++) {
    retrySignal.throwIfAborted()
    // Regenerate the same seeded request, but never send previously delivered
    // samples again. Incomplete frames were never delivered and are regenerated.
    let skip = delivered
    try {
      const audio = await synthesizeOnce(chunks, signal, {
        ...options,
        onAudio: options.onAudio ? (pcm) => {
          const skipped = Math.min(skip, pcm.length)
          skip -= skipped
          const remaining = pcm.subarray(skipped)
          if (!remaining.length) return
          options.onAudio!(remaining)
          delivered += remaining.length
        } : undefined,
      }, shutdown)
      if (skip) throw new RetryableGenerationError("O áudio regenerado pelo Libra terminou antes do ponto de retomada.")
      return audio
    } catch (error) {
      if (!(error instanceof Error) || !(retryableError in error) || attempt >= delays.length || retrySignal.aborted) throw error
      await retryDelay(delays[attempt]!, retrySignal)
    }
  }
}

function retryDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      signal.removeEventListener("abort", abort)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort)
      resolve()
    }, ms)
    signal.addEventListener("abort", abort, { once: true })
    if (signal.aborted) abort()
  })
}

async function synthesizeOnce(
  chunks: string[],
  signal?: AbortSignal,
  options: LibraOptions = {},
  shutdown?: AbortSignal,
): Promise<Buffer> {
  signal?.throwIfAborted()
  shutdown?.throwIfAborted()
  if (options.warm && !state.libraEnabled) throw new Error("O Libra TTS foi desativado durante a pré-carga.")
  if (options.engine === "libra" && !options.warm && state.libraWarming) {
    await state.libraWarming
    signal?.throwIfAborted()
    shutdown?.throwIfAborted()
  }
  if (!options.warm && (!chunks.length || !chunks.some((text) => text.trim()))) throw new Error("Não há texto para ler.")
  const base = join(homedir(), ".local/share/opencode/voice-models/libra-tts")
  const engine = "libra"
  const name = "Libra TTS"
  const python = options.python || join(base, ".venv/bin/python")
  const modelPath = options.modelPath || join(base, "model")
  const script = options.script || fileURLToPath(new URL("../../tools/libra-local/synthesize.py", import.meta.url))
  if ((python.includes("/") && !existsSync(python)) || !existsSync(script)) throw new Error(`O ambiente local do ${name} não foi encontrado.`)
  const files = ["config.json", "model.safetensors", "codec.safetensors", "tokenizer.json", "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json"]
  for (const file of files) {
    if (!existsSync(join(modelPath, file))) throw new Error(`Arquivo local do ${name} ausente: ${file}`)
  }
  const requestedGpu = options.gpu == null ? undefined : options.gpu
  const device = requestedGpu === undefined ? undefined : await resolveGpu(requestedGpu)
  signal?.throwIfAborted()
  shutdown?.throwIfAborted()
  if (options.warm && !state.libraEnabled) throw new Error("O Libra TTS foi desativado durante a pré-carga.")
  const key = JSON.stringify([python, modelPath, script, engine, device?.uuid ?? device?.index ?? null])
  if (state.active?.closing) {
    await state.active.closed
    return synthesizeOnce(chunks, signal, options, shutdown)
  }
  if (state.active?.pending) {
    if (!state.active.pending.cancelled) throw new Error("O Libra TTS já está gerando outra leitura. Tente novamente.")
    const signals = [signal, shutdown].filter((value): value is AbortSignal => !!value)
    await waitForDrain(state.active.pending, signals.length ? AbortSignal.any(signals) : undefined)
    return synthesizeOnce(chunks, signal, options, shutdown)
  }
  if (state.active && state.active.key !== key) {
    await terminate(state.active)
    return synthesizeOnce(chunks, signal, options, shutdown)
  }
  const worker = state.active ??= startWorker(python, modelPath, script, key, engine, device, requestedGpu)
  clearTimeout(worker.idle)
  worker.stderr = ""
  return new Promise<Buffer>((resolve, reject) => {
    const abort = () => {
      if (state.libraEnabled) {
        // Stop delivery immediately, but drain this request's framed output.
        // The model stays loaded and the next request waits for its own turn.
        const pending = worker.pending
        if (pending && !pending.cancelled) {
          pending.cancelled = true
          pending.signal?.removeEventListener("abort", pending.abort)
          pending.reject(new Error("Leitura cancelada."))
        }
        return
      }
      void terminate(worker, new Error("Leitura cancelada."), false).then(() => {
        if (state.libraEnabled && engine === "libra") void warmLibra(undefined, options).catch(() => {})
      })
    }
    const timer = setTimeout(() => { void terminate(worker, new Error("O Libra TTS demorou demais para gerar o áudio. Tente novamente.")) },
      options.timeoutMs ?? Math.min(600_000, 60_000 + chunks.length * 20_000))
    let finishDrain!: () => void
    const drained = new Promise<void>((resolve) => { finishDrain = resolve })
    worker.pending = {
      resolve, reject, timer, signal, abort, header: Buffer.alloc(0), parts: [], bytes: 0,
      idleTimeoutMs: state.libraEnabled ? 0 : options.idleTimeoutMs ?? 0,
      onAudio: options.onAudio,
      drained, finishDrain,
    }
    if (signal) signal.addEventListener("abort", abort, { once: true })
    if (signal?.aborted) { abort(); return }
    worker.child.stdin.write(JSON.stringify({ chunks, ...(options.engine === "libra" ? { voice: options.voice || "aliya", style: options.style || "", lang: options.lang ?? "pt", pace: options.pace || "", seed: options.seed ?? 0, temperature: options.temperature ?? 0.5, gap: options.gap ?? 0.3, warm: options.warm || false, stream: Boolean(options.onAudio) } : {}) }) + "\n")
  })
}

function waitForDrain(pending: Generation, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal?.removeEventListener("abort", abort)
      reject(signal?.reason)
    }
    signal?.addEventListener("abort", abort, { once: true, capture: false })
    void pending.drained.then(() => {
      signal?.removeEventListener("abort", abort)
      resolve()
    })
    if (signal?.aborted) abort()
  })
}

export function warmLibra(owner?: symbol, options: LibraOptions = {}): Promise<void> {
  if (owner) state.owners.add(owner)
  if (owner || !state.residentOptions) state.residentOptions = { ...options, onAudio: undefined }
  state.libraEnabled = true
  if (state.libraWarming) return state.libraWarming
  if (state.active && !state.active.closing && state.active.key.includes('"libra"') && state.active.requestedGpu === (options.gpu ?? undefined)) return Promise.resolve()
  state.libraWarming = synthesizeLibra([], undefined, { ...options, onAudio: undefined, engine: "libra", warm: true })
    .then(() => {}).catch((error) => { recoverLibra(); throw error })
    .finally(() => { state.libraWarming = undefined })
  return state.libraWarming
}
