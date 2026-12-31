// @ts-nocheck
// Read-aloud state over a host-supervised incremental PCM output helper.
// Blocks are synthesized and streamed in sequence with pause, resume and stop.

import { errorMessage, type Runtime } from "../runtime.ts"
import { speechBlocks } from "../../speech/blocks.ts"
import { createPcmPlayback } from "./pcm-player.ts"

export type PlayerPhase = "planning" | "speaking" | "paused" | "error" | "idle"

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

// The session key is `${serverID}|${sessionId}`: reading RPCs must target the
// session's own server, never the server the window currently shows, so a
// reply keeps playing when the user navigates to another tab.
function serverOf(source?: ReadingSource): string | undefined {
  const key = source?.sessionKey
  if (!key) return undefined
  const bar = key.indexOf("|")
  return bar > 0 ? key.slice(0, bar) : undefined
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
  const pcm = createPcmPlayback(rt)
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
  let runEpoch = 0
  let activeAbort: AbortController | null = null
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
  let stream: { id: string; gen: number; server?: string } | null = null
  let cancelling: Promise<unknown> = Promise.resolve()

  function cancelStream(): Promise<unknown> {
    const current = stream
    stream = null
    if (current) {
      cancelling = cancelling.then(() => rt.rpc("closeReplyStream", { streamID: current.id }, current.server ? { server: current.server } : undefined)).catch(() => {})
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
      if (state.phase !== "idle" && state.phase !== "error") {
        try {
          pcm.pause(true)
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
    if (state.phase !== "idle" && state.phase !== "error") {
      try {
        pcm.pause(state.phase === "paused")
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
    activeAbort = null
    elapsedBase = 0
    pausedAt = 0
  }

  function stop(): void {
    runEpoch++
    ticker++
    void cancelStream()
    const current = activeAbort
    activeAbort = null
    lastText = ""
    try {
      if (current) current.abort(new Error(rt.i18n.t("errors.readingInterrupted")))
    } catch {
      // ignore
    }
    try {
      pcm.stop()
      pcm.pause(held)
    } catch {
      // ignore
    }
    reset()
    rt.refresh()
  }

  function tick(gen: number): void {
    const current = ++ticker
    task.spawn(async () => {
      while (!disposed && gen === runEpoch && current === ticker && (state.phase === "speaking" || state.phase === "paused")) {
        await task.wait(0.25)
        if (gen !== runEpoch || current !== ticker) return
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
        pcm.pause(true)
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
        pcm.pause(held)
      } catch {
        // ignore
      }
      rt.refresh()
    }
  }

  async function playBlock(gen: number, text: string, signal: AbortSignal, server?: string): Promise<void> {
    await waitHold()
    await cancelling
    if (gen !== runEpoch || signal.aborted) return
    const prepared = await pcm.prepare(text, server)
    if (gen !== runEpoch || signal.aborted) {
      if (prepared?.streamID) await rt.rpc("closeReplyStream", { streamID: prepared.streamID }, server ? { server } : undefined)
      return
    }
    if (prepared?.empty) return
    if (!prepared?.streamID || !prepared.streamURL) throw new Error(rt.i18n.t("errors.audioPreparation"))
    const current = { id: prepared.streamID, gen, server }
    stream = current
    const volume = Math.max(0, Math.min(1, (rt.settings.tts.volume ?? 100) / 100))
    try {
      await waitHold()
      if (gen !== runEpoch || signal.aborted) return
      let started = 0
      await pcm.play(prepared.streamURL, volume, () => {
        if (gen !== runEpoch || signal.aborted) return
        started = Date.now()
        state.phase = "speaking"
        startedAt = started
        tick(gen)
        rt.refresh()
      })
      if (gen !== runEpoch || signal.aborted) return
      if (started) elapsedBase += (Date.now() - started) / 1000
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
    return currentGen === runEpoch
  }

  async function run(input: string | AsyncIterable<string>, gen: number, signal: AbortSignal, server?: string): Promise<void> {
    currentGen = gen
    try {
      for await (const block of blocksOf(input, signal)) {
        if (signal.aborted || gen !== runEpoch) return
        state.chunks = state.chunk + 1
        state.phase = "planning"
        rt.refresh()
        await playBlock(gen, block, signal, server)
        if (signal.aborted || gen !== runEpoch) return
        state.chunk += 1
        rt.refresh()
      }
      if (gen === runEpoch && !signal.aborted) {
        reset()
        rt.refresh()
      }
    } catch (error) {
      if (gen !== runEpoch || signal.aborted || disposed) return
      state.phase = "error"
      state.error = errorMessage(error)
      rt.toastError(rt.i18n.t("errors.reading", { error: state.error }))
      rt.refresh()
    }
  }

  async function play(input: string | AsyncIterable<string>, source?: ReadingSource): Promise<void> {
    if (disposed) return
    const compare = typeof input === "string" ? input.trim() : ""
    if (!compare && typeof input === "string") return
    if (state.phase !== "idle" && state.phase !== "error" && compare && lastText === compare) return
    stop()
    const gen = ++runEpoch
    const abort = new AbortController()
    activeAbort = abort
    lastText = compare
    replayText = compare
    replaySource = source || undefined
    state.phase = "planning"
    state.error = ""
    state.source = source || null
    state.title = rt.i18n.t(source && source.messageID ? "reading.playingReply" : "reading.playing")
    state.elapsed = 0
    state.chunk = 0
    state.chunks = 0
    state.bars = makeBars(source ? `${source.sessionKey || ""}:${source.messageID}:${source.partID || ""}` : "voice")
    rt.refresh()
    await run(input, gen, abort.signal, serverOf(source))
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
