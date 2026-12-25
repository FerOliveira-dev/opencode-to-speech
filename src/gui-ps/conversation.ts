// @ts-nocheck
// Conversation-mode UI state. The audio/session backend is injected by the
// window entry so the composer control can be rendered and tested on its own.

import { errorMessage, type Runtime } from "./core"

export type ConversationPhase = "idle" | "starting" | "listening" | "thinking" | "speaking" | "stopping" | "error"

export interface ConversationBackend {
  start(): Promise<void>
  stop(force?: boolean): Promise<void>
  dispose?(): void
  setMuted?(muted: boolean): void
  setVolume?(volume: number): void
}

export interface ConversationSounds {
  start(): void
  stop(): void
}

export interface ConversationOptions {
  sounds?: Partial<ConversationSounds>
}

export interface ConversationController {
  readonly state: { phase: ConversationPhase; error: string; muted: boolean; level: number; transcript: string }
  active(): boolean
  busy(): boolean
  setBackend(backend: ConversationBackend | null): void
  setPhase(phase: ConversationPhase, error?: string): void
  start(): Promise<void>
  stop(): Promise<void>
  toggle(): Promise<void>
  toggleMuted(): void
  setLevel(level: number): void
  setTranscript(text: string): void
  setVolume(percent: number): void
  dispose(): void
}

export function createConversationController(rt: Runtime, options: ConversationOptions = {}): ConversationController {
  const state = { phase: "idle" as ConversationPhase, error: "", muted: false, level: 0, transcript: "" }
  const sounds = options.sounds
  let backend: ConversationBackend | null = null
  let disposed = false
  let generation = 0
  // True from the moment the live session actually becomes active until it
  // returns to idle or errors. Guards start/stop chimes against cancelled or
  // failed startups and against intermediate busy phases.
  let live = false

  function play(cue: "start" | "stop"): void {
    try {
      sounds?.[cue]?.()
    } catch {
      // Sound is decorative; never let it block conversation state changes.
    }
  }

  function apply(phase: ConversationPhase, error = ""): void {
    const wasActive = active()
    const previousPhase = state.phase
    state.phase = phase
    state.error = error
    if (active() && !wasActive) {
      live = true
      // The microphone mute is the user's "quiet" switch in live mode.
      if (!state.muted) play("start")
    } else if (phase === "idle") {
      if (live && previousPhase !== "idle" && !state.muted) play("stop")
      live = false
    } else if (phase === "error") {
      live = false
    }
  }

  function active(): boolean {
    return state.phase === "listening" || state.phase === "thinking" || state.phase === "speaking"
  }

  function busy(): boolean {
    return state.phase === "starting" || state.phase === "stopping"
  }

  function notify(): void {
    rt.refresh()
    try {
      if (typeof rt.refreshComposer === "function") rt.refreshComposer(true)
    } catch {
      // Composer may not be mounted yet.
    }
  }

  async function start(): Promise<void> {
    if (disposed || busy() || active()) return
    const version = ++generation
    state.muted = false
    state.level = 0
    state.transcript = ""
    apply("starting")
    notify()
    try {
      if (!backend) throw new Error("A conversa por voz ainda não está conectada ao motor de áudio.")
      await backend.start()
      if (disposed || version !== generation) return
      apply("listening")
    } catch (error) {
      if (disposed || version !== generation) return
      apply("error", errorMessage(error))
      rt.toastError(state.error)
      try { await backend?.stop() } catch { /* ignore */ }
    }
    if (version === generation) notify()
  }

  async function stop(): Promise<void> {
    if (disposed || state.phase === "idle") return
    const force = state.phase === "stopping"
    const version = ++generation
    apply("stopping")
    notify()
    try {
      await backend?.stop(force)
    } catch {
      // Stopping must always return the control to idle.
    }
    if (disposed || version !== generation) return
    // apply() plays the stop chime before the mute flag is cleared, so a
    // muted session stays silent through teardown as well.
    apply("idle")
    state.muted = false
    state.level = 0
    state.transcript = ""
    notify()
  }

  function toggle(): Promise<void> {
    // Cancellation must bypass a pending startup, not queue behind it.
    return active() || busy() ? stop() : start()
  }

  return {
    get state() { return state },
    active,
    busy,
    setBackend(next) {
      backend = next
    },
    setPhase(phase, error = "") {
      if (disposed) return
      if (state.phase === phase && state.error === error) return
      apply(phase, error)
      notify()
    },
    start,
    stop,
    toggle,
    toggleMuted() {
      if (disposed || !active()) return
      state.muted = !state.muted
      backend?.setMuted?.(state.muted)
      notify()
    },
    setLevel(level) {
      if (disposed || !active() || !Number.isFinite(level)) return
      const next = Math.round(Math.max(0, Math.min(1, level)) * 16) / 16
      if (next === state.level) return
      state.level = next
      rt.refresh()
    },
    setTranscript(text) {
      if (disposed || !active() || typeof text !== "string") return
      if (text === state.transcript) return
      state.transcript = text
      rt.refresh()
    },
    setVolume(percent) {
      if (disposed || (!active() && !busy()) || !Number.isFinite(percent)) return
      backend?.setVolume?.(Math.max(0, Math.min(1, percent / 100)))
    },
    dispose() {
      disposed = true
      const current = backend
      backend = null
      if (current) {
        void Promise.resolve()
          .then(() => typeof current.dispose === "function" ? current.dispose() : current.stop())
          .catch(() => undefined)
        notify()
      }
    },
  }
}
