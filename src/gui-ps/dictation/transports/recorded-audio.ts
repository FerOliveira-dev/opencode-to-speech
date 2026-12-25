// @ts-nocheck
// Dictation state machine on top of the host's Audio capture and Composer APIs.

import { bytesToBase64, errorMessage, type Runtime } from "../../core"
import { recordingLevel } from "../../../gui/recording-level"
import { createDelivery } from "../delivery"
import { chatTarget } from "../chat-text"

export type DictationPhase = "idle" | "starting" | "recording" | "transcribing" | "sending" | "error"

export interface PendingDictation {
  audioBase64: string
  target: string
  submit: boolean
  transcript?: string
  inserted?: boolean
  draftSessionId?: string
}

export interface DictationState {
  phase: DictationPhase
  level: number
  startedAt: number
  progress: string
  error: string
  target: string
  pending: PendingDictation | null
}

export interface Dictation {
  state: DictationState
  target(): string
  active(): boolean
  recording(): boolean
  toggle(submit?: boolean): Promise<void>
  finish(submit: boolean): Promise<void>
  discard(): void
  retry(): Promise<void>
  dispose(): void
}

export function createRecordedAudio(rt: Runtime): Dictation {
  const S = rt.S
  const state: DictationState = {
    phase: "idle",
    level: 0,
    startedAt: 0,
    progress: "",
    error: "",
    target: "",
    pending: null,
  }
  let capture: any = null
  let disposed = false
  let operation = 0
  let lastLevelFire = 0
  let ticker = 0
  const lifetime = new AbortController()
  const delivery = createDelivery(rt)

  function target(): string {
    return chatTarget(S)
  }

  function resetIdle(): void {
    state.phase = "idle"
    state.level = 0
    state.startedAt = 0
    state.progress = ""
    state.error = ""
    state.target = ""
    state.pending = null
    rt.hold(false)
    rt.refresh()
  }

  function fail(title: string): void {
    state.error = title
    state.phase = "error"
    state.progress = ""
    rt.toastError(title)
    rt.refresh()
  }

  function cancelCapture(): void {
    try {
      if (capture && typeof capture.Cancel === "function") capture.Cancel()
    } catch {
      // capture already stopped
    }
    capture = null
  }

  function tick(): void {
    const generation = ++ticker
    task.spawn(async () => {
      while (!disposed && state.phase === "recording" && generation === ticker) {
        await task.wait(0.25)
        if (generation === ticker) rt.refresh()
      }
    })
  }

  async function start(): Promise<void> {
    if (disposed || state.phase !== "idle") return
    if (!rt.settings.enabled) return
    const key = target()
    if (!key || !S.Composer.Active()) {
      rt.toastError("Campo de mensagem não encontrado")
      return
    }
    const op = ++operation
    state.phase = "starting"
    state.target = key
    state.error = ""
    state.pending = null
    // Hold read-aloud before asking the host to open the microphone. The
    // permission/start request can remain pending while an existing reading
    // continues to play.
    rt.hold(true)
    rt.refresh()
    let handle: any = null
    try {
      handle = await S.Audio.StartCaptureAsync({ format: "wav", sampleRate: 16000, channels: 1, maxSeconds: 600 })
    } catch (error) {
      if (disposed || op !== operation) return
      state.phase = "idle"
      rt.hold(false)
      rt.toastError(`Não foi possível iniciar a gravação: ${errorMessage(error)}`)
      rt.refresh()
      return
    }
    if (disposed || op !== operation) {
      try {
        if (handle) handle.Cancel()
      } catch {
        // ignore
      }
      return
    }
    if (!handle) {
      if (op !== operation) return
      state.phase = "idle"
      rt.hold(false)
      rt.toastError("Não foi possível acessar o microfone")
      rt.refresh()
      return
    }
    capture = handle
    try {
      handle.Level.Connect((level: any) => {
        if (state.phase !== "recording") return
        const raw = typeof level === "number" ? level : Array.isArray(level) ? Number(level[0]) || 0 : 0
        state.level = recordingLevel(state.level, raw)
        const now = Date.now()
        if (now - lastLevelFire >= 80) {
          lastLevelFire = now
          rt.refresh()
        }
      })
    } catch {
      // level meter is cosmetic
    }
    state.phase = "recording"
    state.startedAt = Date.now()
    state.level = 0
    if (target() === key) S.Composer.Focus()
    tick()
    rt.refresh()
    // Adding native composer actions can rebuild the draft editor. Focus only
    // after that frame, otherwise the new editor drops the earlier focus.
    await task.wait()
    if (!disposed && target() === key) S.Composer.Focus()
  }

  async function deliver(op: number): Promise<void> {
    const pending = state.pending
    if (!pending || disposed || op !== operation) return
    if (pending.submit) {
      state.phase = "sending"
      state.progress = "Enviando…"
      rt.refresh()
    }
    await delivery.deliver(pending)
    if (disposed || op !== operation) return
    resetIdle()
  }

  async function transcribe(): Promise<void> {
    const pending = state.pending
    if (!pending) return
    const op = operation
    try {
      state.phase = "transcribing"
      state.error = ""
      if (pending.transcript) {
        state.progress = pending.submit ? "Enviando…" : "Inserindo texto…"
        rt.refresh()
        await deliver(op)
        return
      }
      state.progress = "Transcrevendo…"
      rt.refresh()
      const output = await rt.rpc("transcribe", { audioBase64: pending.audioBase64, format: "wav" }, { timeout: 180 })
      if (disposed || op !== operation) return
      const text = String((output && output.text) || "").trim()
      if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a gravação.")
      pending.transcript = text
      await deliver(op)
    } catch (error) {
      if (disposed || op !== operation) return
      const message = errorMessage(error)
      state.progress = ""
      state.error = message
      state.phase = "error"
      rt.toastError(`O áudio foi mantido: ${message}`)
      rt.refresh()
    }
  }

  async function finish(submit: boolean): Promise<void> {
    if (disposed) return
    if (state.phase === "transcribing" || state.phase === "sending" || state.phase === "starting") return
    if (state.phase === "recording") {
      const op = operation
      const handle = capture
      capture = null
      state.phase = "transcribing"
      state.progress = "Transcrevendo…"
      state.level = 0
      rt.refresh()
      let bytes: Uint8Array | null = null
      try {
        bytes = await handle.StopAsync()
      } catch (error) {
        if (disposed || op !== operation) return
        resetIdle()
        rt.toastError(`O microfone foi interrompido: ${errorMessage(error)}`)
        return
      }
      if (disposed || op !== operation) return
      if (!bytes || !bytes.length) {
        resetIdle()
        state.error = "Gravação vazia"
        rt.toastError("Gravação vazia")
        rt.refresh()
        return
      }
      let audioBase64: string
      try {
        audioBase64 = await bytesToBase64(bytes, lifetime.signal)
      } catch (error) {
        if (disposed || op !== operation) return
        resetIdle()
        rt.toastError(`Não foi possível preparar a gravação: ${errorMessage(error)}`)
        return
      }
      if (disposed || op !== operation) return
      state.pending = {
        audioBase64,
        target: state.target,
        submit,
        transcript: undefined,
        inserted: false,
      }
      await transcribe()
      return
    }
    if (state.phase === "error" && state.pending?.transcript) {
      state.phase = "transcribing"
      state.progress = "Enviando…"
      rt.refresh()
      void transcribe()
      return
    }
    if (state.phase === "error" && state.pending) {
      state.pending.submit = submit
      await transcribe()
    }
  }

  async function toggle(submit = false): Promise<void> {
    if (disposed) return
    if (state.phase === "idle") {
      await start()
      return
    }
    if (state.phase === "recording") {
      await finish(submit)
      return
    }
    if (state.phase === "error" && state.pending) {
      await finish(state.pending.submit || submit)
    }
  }

  function discard(): void {
    if (disposed) return
    operation++
    ticker++
    cancelCapture()
    resetIdle()
  }

  async function retry(): Promise<void> {
    if (state.phase === "error" && state.pending) {
      await transcribe()
    }
  }

  function dispose(): void {
    disposed = true
    operation++
    lifetime.abort()
    ticker++
    cancelCapture()
    rt.hold(false)
  }

  return {
    state,
    target,
    active: () => state.phase !== "idle",
    recording: () => state.phase === "recording",
    toggle,
    finish,
    discard,
    retry,
    sendTranscript: delivery.sendTranscript,
    dispose,
  }
}
