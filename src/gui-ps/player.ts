// @ts-nocheck
// Read-aloud player on top of the host's Audio clip playback. The sidecar
// splits text into chunks and synthesizes each one; this module plays them in
// sequence with pause, resume and stop.

import { errorMessage, type Runtime } from "./core"
import { speechBlocks } from "../speech/blocks"

export type PlayerPhase = "idle" | "planning" | "speaking" | "paused" | "error"

export interface ReadingSource {
  messageID: string
  turnID?: string
  partID?: string
  sessionKey?: string
}

export interface PlayerState {
  phase: PlayerPhase
  source: ReadingSource | null
  chunk: number
  chunks: number
  elapsed: number
  error: string
  title: string
  bars: number[]
}

export interface Player {
  state: PlayerState
  active(): boolean
  play(input: string | AsyncIterable<string>, source?: ReadingSource): Promise<void>
  retry(): void
  stop(): void
  togglePause(): void
  hold(held: boolean): void
  dispose(): void
}

function makeBars(seed: string): number[] {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  const bars: number[] = []
  for (let index = 0; index < 36; index++) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0
    bars.push(0.22 + ((hash >>> 8) % 1000) / 1000 * 0.78)
  }
  return bars
}

export function createPlayer(rt: Runtime): Player {
  const S = rt.S
  const state: PlayerState = {
    phase: "idle",
    source: null,
    chunk: 0,
    chunks: 0,
    elapsed: 0,
    error: "",
    title: "",
    bars: makeBars("voice"),
  }
  let generation = 0
  let controller: AbortController | null = null
  let lastText = ""
  let disposed = false
  let startedAt = 0
  let elapsedBase = 0
  let pausedAt = 0
  let ticker = 0
  let held = false
  let heldAt = 0
  let holdWaiters: (() => void)[] = []
  let replayText = ""
  let replaySource: ReadingSource | undefined
  let stream: { id: string; gen: number } | null = null
  let cancelling: Promise<unknown> = Promise.resolve()

  function cancelStream(): Promise<unknown> {
    const current = stream
    stream = null
    if (current) {
      cancelling = cancelling.then(() => rt.rpc("speakCancel", { id: current.id })).catch(() => {})
    }
    return cancelling
  }

  function releaseHold(): void {
    const waiters = holdWaiters
    holdWaiters = []
    for (const wake of waiters) {
      try {
        wake()
      } catch {
        // ignore
      }
    }
  }

  function waitHold(): Promise<void> {
    if (!held) return Promise.resolve()
    return new Promise((resolve) => {
      holdWaiters.push(resolve)
    })
  }

  function setHeld(value: boolean): void {
    if (held === value) return
    held = value
    if (held) {
      heldAt = Date.now()
      if (state.phase === "speaking") {
        try {
          S.Audio.Pause()
        } catch {
          // ignore
        }
      }
      return
    }
    if (heldAt) {
      const pausedFor = Date.now() - heldAt
      heldAt = 0
      if (startedAt && state.phase !== "idle") startedAt += pausedFor
    }
    releaseHold()
    if (state.phase === "speaking") {
      try {
        S.Audio.Resume()
      } catch {
        // ignore
      }
    }
  }

  function reset(): void {
    state.phase = "idle"
    state.source = null
    state.chunk = 0
    state.chunks = 0
    state.elapsed = 0
    state.error = ""
    state.title = ""
    controller = null
    elapsedBase = 0
    pausedAt = 0
  }

  function stop(): void {
    generation++
    ticker++
    void cancelStream()
    const current = controller
    controller = null
    lastText = ""
    try {
      if (current) current.abort(new Error("Leitura interrompida"))
    } catch {
      // ignore
    }
    try {
      S.Audio.Stop()
    } catch {
      // ignore
    }
    reset()
    rt.refresh()
  }

  function tick(gen: number): void {
    const current = ++ticker
    task.spawn(async () => {
      while (!disposed && gen === generation && current === ticker && (state.phase === "speaking" || state.phase === "paused")) {
        await task.wait(0.25)
        if (gen !== generation || current !== ticker) return
        if (state.phase === "speaking" && !held) state.elapsed = elapsedBase + (Date.now() - startedAt) / 1000
        rt.refresh()
      }
    })
  }

  function togglePause(): void {
    if (state.phase === "speaking") {
      state.phase = "paused"
      pausedAt = Date.now()
      try {
        S.Audio.Pause()
      } catch {
        // ignore
      }
      rt.refresh()
      return
    }
    if (state.phase === "paused") {
      state.phase = "speaking"
      if (pausedAt) elapsedBase += 0 // elapsed uses elapsedBase only across chunks
      pausedAt = 0
      startedAt = Date.now() - (state.elapsed - elapsedBase) * 1000
      try {
        S.Audio.Resume()
      } catch {
        // ignore
      }
      rt.refresh()
    }
  }

  async function playBlock(gen: number, text: string, signal: AbortSignal): Promise<void> {
    await waitHold()
    await cancelling
    if (gen !== generation || signal.aborted) return
    const prepared = await rt.rpc("speakPrepare", { text, format: "wav" }, { timeout: 20 })
    if (gen !== generation || signal.aborted) {
      if (prepared?.id) await rt.rpc("speakCancel", { id: prepared.id })
      return
    }
    if (prepared?.empty) return
    if (!prepared?.id || !prepared.url) throw new Error("Não foi possível preparar o streaming de áudio.")
    const current = { id: prepared.id, gen }
    stream = current
    const volume = Math.max(0, Math.min(1, (rt.settings.tts.volume ?? 100) / 100))
    try {
      await waitHold()
      if (gen !== generation || signal.aborted) return
      const started = Date.now()
      state.phase = "speaking"
      startedAt = started
      tick(gen)
      rt.refresh()
      const playback = S.Audio.PlayFileAsync(prepared.url, { volume })
      if (held) {
        try {
          S.Audio.Pause()
        } catch {
          // ignore
        }
      }
      const completed = await playback
      if (gen !== generation || signal.aborted) return
      if (!completed) throw new Error("O player nativo não conseguiu reproduzir o streaming de áudio.")
      elapsedBase += (Date.now() - started) / 1000
      state.elapsed = elapsedBase
      rt.refresh()
    } finally {
      // Release the model's request before the next block can reach its worker.
      if (stream === current) await cancelStream()
      else await cancelling
    }
  }

  async function* blocksOf(input: string | AsyncIterable<string>, signal: AbortSignal): AsyncGenerator<string> {
    if (typeof input === "string") {
      yield* speechBlocks(input, true).blocks
      return
    }
    const iterator = input[Symbol.asyncIterator]()
    try {
      while (!signal.aborted && genAlive()) {
        const next = await iterator.next()
        if (next.done) return
        if (next.value && String(next.value).trim()) yield String(next.value)
      }
    } finally {
      try {
        if (iterator.return) await iterator.return()
      } catch {
        // ignore
      }
    }
  }

  let currentGen = 0
  function genAlive(): boolean {
    return currentGen === generation
  }

  async function run(input: string | AsyncIterable<string>, gen: number, signal: AbortSignal): Promise<void> {
    currentGen = gen
    try {
      for await (const block of blocksOf(input, signal)) {
        if (signal.aborted || gen !== generation) return
        state.chunks = state.chunk + 1
        state.phase = "planning"
        rt.refresh()
        await playBlock(gen, block, signal)
        if (signal.aborted || gen !== generation) return
        state.chunk += 1
        rt.refresh()
      }
      if (gen === generation && !signal.aborted) {
        reset()
        rt.refresh()
      }
    } catch (error) {
      if (gen !== generation || signal.aborted || disposed) return
      state.phase = "error"
      state.error = errorMessage(error)
      rt.toastError(`Não foi possível ler em voz alta: ${state.error}`)
      rt.refresh()
    }
  }

  async function play(input: string | AsyncIterable<string>, source?: ReadingSource): Promise<void> {
    if (disposed) return
    const compare = typeof input === "string" ? input.trim() : ""
    if (!compare && typeof input === "string") return
    if (state.phase !== "idle" && state.phase !== "error" && compare && lastText === compare) return
    stop()
    const gen = ++generation
    const abort = new AbortController()
    controller = abort
    lastText = compare
    replayText = compare
    replaySource = source || undefined
    state.phase = "planning"
    state.error = ""
    state.source = source || null
    state.title = source && source.messageID ? "Lendo resposta" : "Lendo"
    state.elapsed = 0
    state.chunk = 0
    state.chunks = 0
    state.bars = makeBars(source ? `${source.sessionKey || ""}:${source.messageID}:${source.partID || ""}` : "voice")
    rt.refresh()
    await run(input, gen, abort.signal)
  }

  function retry(): void {
    if (state.phase !== "error" || !replayText) return
    void play(replayText, replaySource)
  }

  function dispose(): void {
    disposed = true
    stop()
  }

  return {
    state,
    active: () => state.phase !== "idle",
    play,
    retry,
    stop,
    togglePause,
    hold: setHeld,
    dispose,
  }
}
