import { setTimeout as delay } from "node:timers/promises"

export interface ModelRecovery {
  signal: AbortSignal
  running: boolean
  requested?: boolean
  done: Promise<void>
}

interface RecoveryOptions {
  signal: AbortSignal
  wanted: () => boolean
  ensure: () => Promise<void>
  delaysMs?: readonly number[]
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

// One retry loop per model/lifetime. Failed attempts back off indefinitely,
// rather than leaving a selected model unloaded after a fixed retry budget.
export function recoverModel(existing: ModelRecovery | undefined, options: RecoveryOptions): ModelRecovery {
  if (existing?.running && existing.signal === options.signal) {
    existing.requested = true
    return existing
  }
  const delays = options.delaysMs?.length ? options.delaysMs : [1000, 2000, 4000, 8000, 16000, 30000]
  const wait = options.wait ?? ((ms, signal) => delay(ms, undefined, { signal }))
  const recovery: ModelRecovery = { signal: options.signal, running: true, done: Promise.resolve() }
  recovery.done = (async () => {
    try {
      let attempt = 0
      while (!options.signal.aborted && options.wanted()) {
        await wait(delays[Math.min(attempt++, delays.length - 1)]!, options.signal)
        if (options.signal.aborted || !options.wanted()) return
        recovery.requested = false
        try {
          await options.ensure()
          if (!recovery.requested) return
        } catch {
          // Startup failures are reported by the normal caller. A background
          // retry must not spam alerts or stop supervising a selected model.
        }
      }
    } catch { /* Shutdown aborts a pending delay. */ }
    finally { recovery.running = false }
  })()
  return recovery
}
