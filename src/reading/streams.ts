import { randomUUID as createUUID } from "node:crypto"
import type { TtsSettings } from "../settings/schema.ts"

const STREAM_LIFETIME_MS = 60_000

export interface PreparedStream {
  id: string
  source: string
  tts: TtsSettings
  abort: AbortController; claimed: boolean
  format?: "wav"
  completion: Promise<void>
  complete: () => void
  expiry: ReturnType<typeof setTimeout>
}

function newAbortController(): AbortController {
  return new AbortController()
}

class StreamRegistry {
  private readonly records = new Map<string, PreparedStream>()

  private releaseLifecycle(entry: PreparedStream): void {
    clearTimeout(entry.expiry)
    const controller = entry.abort
    controller.abort()
  }

  add(source: string, tts: TtsSettings, format?: "wav"): PreparedStream {
    let settle!: () => void
    const completion = new Promise<void>((resolve) => { settle = resolve })
    const entry = {
      id: String(createUUID()),
      source,
      tts,
      format,
      completion,
      complete: settle,
      abort: newAbortController(),
      claimed: false,
    } as PreparedStream
    entry.expiry = setTimeout(() => {
      this.records.delete(entry.id)
      this.releaseLifecycle(entry)
      entry.complete()
    }, STREAM_LIFETIME_MS)
    this.records.set(entry.id, entry)
    return entry
  }

  clear(): void {
    for (const entry of this.records.values()) {
      this.releaseLifecycle(entry)
      if (entry.claimed === false) entry.complete()
    }
    this.records.clear()
  }

  claim(id: string): PreparedStream | undefined {
    const entry = this.records.get(id)
    if (entry === undefined || entry.claimed) return undefined
    entry.claimed = true
    clearTimeout(entry.expiry)
    return entry
  }

  finish(entry: PreparedStream): void {
    this.records.delete(entry.id)
    entry.complete()
  }

  async cancel(id: string): Promise<void> {
    const entry = this.records.get(id)
    if (entry === undefined) return
    this.releaseLifecycle(entry)
    this.records.delete(id)
    if (!entry.claimed) entry.complete()
    await entry.completion
  }
}

/** Owns prepared playback requests, independently of HTTP and RPC. */
export function createSpeechStreams() {
  const registry = new StreamRegistry()
  return {
    prepare: (text: string, tts: TtsSettings, format?: "wav") => registry.add(text, tts, format),
    clear: () => registry.clear(),
    claim: (id: string) => registry.claim(id),
    finish: (entry: PreparedStream) => registry.finish(entry),
    cancel: (id: string) => registry.cancel(id),
  }
}
