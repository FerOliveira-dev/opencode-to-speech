import { createServer as createHttpServer } from "node:http"
import type { IncomingMessage, Server, ServerResponse } from "node:http"
import type { TtsSettings } from "../settings/schema.ts"
import type { PreparedStream } from "../reading/streams.ts"
import type { createSpeechStreams } from "../reading/streams.ts"

// Loopback-only HTTP adapter for prepared audio reads (read-aloud streaming).
//
// Every request goes through one ordered decision chain:
//   1. interpretation — the target must name the /voice route;
//   2. authorization — the per-instance token must match before anything is
//      acquired, so an unauthorized caller never triggers synthesis;
//   3. acquisition — the prepared read is claimed exactly once; streams.ts
//      owns claim-once, expiry and completion, independently of HTTP;
//   4. delivery — this module owns the response lifecycle until synthesis
//      settles or the client disconnects, and always hands the entry back.
//
// Shutdown transitions, with a single owner each:
//   - client disconnect   → the entry's abort signal fires, later writes are
//                           dropped and the response is never ended;
//   - synthesis success   → the response is ended when still connected;
//   - synthesis failure   → the response is destroyed when still connected;
//   - any of the above    → streams.finish releases the entry exactly once;
//   - plugin teardown     → stop() closes the listener and open connections.
//
// Text preparation stays behind the injected `deliver` function: this adapter
// never normalizes text, and the audio writer receives the client's abort
// signal so cancellation propagates into the synthesizer.

const LOOPBACK = "127.0.0.1"
const VOICE_ROUTE = "/voice"

function disposeResponse(response: ServerResponse): void {
  try {
    response.destroy?.()
  } catch {
    // Connection already closed.
  }
}

/** Streams already-prepared audio; the signal aborts on disconnect/cancel. */
export type PreparedAudioWriter = (
  text: string,
  settings: TtsSettings,
  write: (chunk: Buffer) => void,
  signal: AbortSignal,
  format?: "wav",
) => Promise<void>

/** The prepared-read registry from streams.ts, typed without importing it at runtime. */
type PreparedReads = ReturnType<typeof createSpeechStreams>

export interface VoiceTransport {
  /** Bound loopback port; 0 while unbound or when binding failed. */
  boundPort(): number
  /** Bind the loopback listener; resolves to the port, or 0 when it fails. */
  start(): Promise<number>
  /** Stop accepting reads and drop any open connection. */
  stop(): void
  /** Player-facing URL of a prepared read (the route contract). */
  streamUrl(id: string): string
}

type Admission = { kind: "reject"; status: number } | { kind: "serve"; entry: PreparedStream }

type TransferPhase = "created" | "streaming" | "cancelled" | "settled"

/** One owner coordinates response setup, registry cancellation and writer lifetime. */
class AudioTransfer {
  private phase: TransferPhase = "created"
  private readonly entry: PreparedStream
  private readonly response: ServerResponse
  private readonly reads: PreparedReads
  private readonly deliver: PreparedAudioWriter
  private readonly settled: () => void
  private readonly onAbort = (): void => this.cancel("registry")
  private readonly onClose = (): void => this.cancel("disconnect", false)
  private writerStarted = false
  private released = false

  constructor(
    entry: PreparedStream,
    response: ServerResponse,
    reads: PreparedReads,
    deliver: PreparedAudioWriter,
    settled: () => void,
  ) {
    this.entry = entry
    this.response = response
    this.reads = reads
    this.deliver = deliver
    this.settled = settled
  }

  begin(): void {
    if (this.entry.abort.signal.aborted) {
      this.cancel("registry")
      return
    }

    this.phase = "streaming"
    this.entry.abort.signal.addEventListener("abort", this.onAbort, { once: true })
    this.response.once("close", this.onClose)
    try {
      const headers: Record<string, string> = {
        "Content-Type": this.entry.format === "wav" ? "audio/wav" : "application/x-libra-pcm",
      }
      headers["Cache-Control"] = "no-store"
      headers["Access-Control-Allow-Origin"] = "*"
      this.response.writeHead(200, headers)
    } catch {
      this.fail()
      return
    }
    if (this.phase === "streaming") {
      this.writerStarted = true
      void this.writeAudio()
    }
  }

  cancel(_reason: "registry" | "disconnect" | "shutdown", closeResponse = true): void {
    if (this.phase !== "created" && this.phase !== "streaming") return
    this.phase = "cancelled"
    if (!this.entry.abort.signal.aborted) this.entry.abort.abort()
    if (closeResponse) this.destroyResponse()
    if (!this.writerStarted) this.release()
  }

  private async writeAudio(): Promise<void> {
    try {
      await this.deliver(
        this.entry.source,
        this.entry.tts,
        (chunk) => this.forward(chunk),
        this.entry.abort.signal,
        this.entry.format,
      )
      if (this.phase !== "streaming") return
      this.response.end?.()
      this.phase = "settled"
    } catch {
      if (this.phase === "streaming") this.fail()
    } finally {
      this.release()
    }
  }

  private forward(chunk: Buffer): void {
    if (this.phase === "streaming" && !this.entry.abort.signal.aborted) {
      this.response.write(chunk)
    }
  }

  private fail(): void {
    if (this.phase === "settled") return
    this.phase = "settled"
    this.destroyResponse()
    this.release()
  }

  private destroyResponse(): void {
    disposeResponse(this.response)
  }

  private release(): void {
    if (this.released) return
    this.released = true
    if (this.phase !== "cancelled") this.phase = "settled"
    this.entry.abort.signal.removeEventListener("abort", this.onAbort)
    this.response.removeListener("close", this.onClose)
    this.reads.finish(this.entry)
    this.settled()
  }
}

export function createVoiceTransport(options: {
  reads: PreparedReads
  secret: string
  deliver: PreparedAudioWriter
  server?: Server
}): VoiceTransport {
  const { reads, secret, deliver } = options
  let boundPort = 0
  let state: "new" | "starting" | "listening" | "unavailable" | "stopped" = "new"
  let startPromise: Promise<number> | undefined
  let settleStart: ((port: number) => void) | undefined
  let startupListeners: { failure: () => void; listening: () => void } | undefined
  let bindRequested = false
  const transfers = new Set<AudioTransfer>()

  const server = options.server ?? createHttpServer()
  server.on("request", (request, response) => {
    try {
      const decision = admit(request)
      if (decision.kind === "reject") return rejectResponse(response, decision.status)
      serveEntry(decision.entry, response)
    } catch {
      // The target could not be interpreted or the response is already
      // unusable: dropping the connection is the only remaining transition.
      disposeResponse(response)
    }
  })

  /** Route, token and acquisition decide the request before any audio work. */
  function admit(request: IncomingMessage): Admission {
    const target = new URL(request.url ?? "/", `http://${LOOPBACK}`)
    if (target.pathname !== VOICE_ROUTE) return { kind: "reject", status: 404 }
    if (target.searchParams.get("token") !== secret) return { kind: "reject", status: 403 }
    const entry = reads.claim(target.searchParams.get("id") ?? "")
    if (!entry) return { kind: "reject", status: 404 }
    return { kind: "serve", entry }
  }

  function rejectResponse(response: ServerResponse, status: number): void {
    response.writeHead(status)
    response.end()
  }

  /** Delivery lifecycle: one owner completes the response and the entry. */
  function serveEntry(entry: PreparedStream, response: ServerResponse): void {
    const transfer = new AudioTransfer(entry, response, reads, deliver, () => {
      transfers.delete(transfer)
    })
    transfers.add(transfer)
    transfer.begin()
  }

  return {
    boundPort: () => boundPort,

    start() {
      if (state === "stopped") return Promise.resolve(0)
      if (startPromise) return startPromise
      if (state !== "new") return Promise.resolve(boundPort)
      state = "starting"
      startPromise = new Promise<number>((resolve) => {
        settleStart = resolve
        const onFailure = (): void => {
          clearStartupListeners()
          if (state !== "stopped") state = "unavailable"
          boundPort = 0
          settleStart = undefined
          resolve(0)
        }
        const onListening = (): void => {
          if (state === "stopped") {
            clearStartupListeners()
            closeListener()
            return
          }
          clearStartupListeners()
          const endpoint = server.address()
          boundPort = endpoint !== null && typeof endpoint === "object" ? endpoint.port : 0
          state = boundPort ? "listening" : "unavailable"
          settleStart = undefined
          resolve(boundPort)
        }
        startupListeners = { failure: onFailure, listening: onListening }
        server.once("error", onFailure)
        server.once("listening", onListening)
        queueMicrotask(() => {
          if (state !== "starting") {
            clearStartupListeners()
            return
          }
          bindRequested = true
          try {
            server.listen(0, LOOPBACK)
          } catch {
            onFailure()
          }
        })
      })
      return startPromise
    },

    stop() {
      if (state === "stopped") return
      const wasStarting = state === "starting"
      state = "stopped"
      boundPort = 0
      if (wasStarting) {
        settleStart?.(0)
        settleStart = undefined
        if (!bindRequested) clearStartupListeners()
        else closeListener()
      }
      for (const transfer of transfers) transfer.cancel("shutdown")
      server.closeAllConnections?.()
      if (!wasStarting) closeListener()
    },

    streamUrl(id: string) {
      return `http://${LOOPBACK}:${boundPort}${VOICE_ROUTE}?id=${id}&token=${secret}`
    },
  }

  function clearStartupListeners(): void {
    if (!startupListeners) return
    server.removeListener("error", startupListeners.failure)
    server.removeListener("listening", startupListeners.listening)
    startupListeners = undefined
  }

  function closeListener(): void {
    try {
      server.close((error) => {
        // A bind may still be pending in a test double or platform adapter.
        // Keep the listeners until its eventual listening/error event.
        if (!error && (state !== "stopped" || !startupListeners)) clearStartupListeners()
      })
    } catch {
      // A pending bind can report not-running; late startup listeners own it.
    }
  }
}
