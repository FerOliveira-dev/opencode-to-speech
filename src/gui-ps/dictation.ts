// @ts-nocheck
// Dictation state machine on top of the host's Audio capture and Composer APIs.

import { bytesToBase64, errorMessage, type Runtime } from "./core"
import { recordingLevel } from "../gui/recording-level"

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

export function createDictation(rt: Runtime): Dictation {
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
  let lastLevelFire = 0
  let ticker = 0
  const lifetime = new AbortController()

  function target(): string {
    const routed = S.Sessions.Routed()
    if (routed && routed.id) return `session:${routed.serverId || "local"}:${routed.id}`
    const tab = S.Tabs.List().find((item: any) => item.active && item.kind === "draft")
    if (tab) return `draft:${tab.server || "local"}:${tab.directory || S.Composer.Directory()}`
    return ""
  }

  function draftTab(): any {
    return S.Tabs.List().find((item: any) => item.active && item.kind === "draft")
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
    state.phase = "starting"
    state.target = key
    state.error = ""
    state.pending = null
    rt.refresh()
    let handle: any = null
    try {
      handle = await S.Audio.StartCaptureAsync({ format: "wav", sampleRate: 16000, channels: 1, maxSeconds: 600 })
    } catch (error) {
      state.phase = "idle"
      rt.toastError(`Não foi possível iniciar a gravação: ${errorMessage(error)}`)
      rt.refresh()
      return
    }
    if (disposed) {
      try {
        if (handle) handle.Cancel()
      } catch {
        // ignore
      }
      return
    }
    if (!handle) {
      state.phase = "idle"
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
    rt.hold(true)
    tick()
    rt.refresh()
    // Adding native composer actions can rebuild the draft editor. Focus only
    // after that frame, otherwise the new editor drops the earlier focus.
    await task.wait()
    if (!disposed && target() === key) S.Composer.Focus()
  }

  async function insertText(text: string): Promise<void> {
    S.Composer.Focus()
    S.Composer.InsertText(text)
  }

  function apiPrefix(serverId: string): string {
    return serverId === "local" || !serverId ? "local:" : ""
  }

  function composerModel(): any {
    try {
      const model = S.Composer.Model()
      if (!model) return null
      return {
        providerID: model.providerId || model.providerID,
        modelID: model.modelId || model.modelID,
        ...(model.variant ? { variant: model.variant } : {}),
      }
    } catch {
      return null
    }
  }

  async function sendToSession(text: string, routed: any): Promise<void> {
    const serverId = routed.serverId || "local"
    const model = composerModel()
    const metadata: any = {}
    if (model) metadata.model = model
    const payload: any = {
      id: `msg_${S.System.RandomId()}`,
      text,
      delivery: "queue",
      metadata,
    }
    const opts: any = { timeout: 30 }
    if (routed.directory) opts.directory = routed.directory
    if (serverId && serverId !== "local") opts.server = serverId
    const response = await S.Server.RequestAsync(
      "POST",
      `${apiPrefix(serverId)}/api/session/${S.Server.EncodeUri(routed.id)}/prompt`,
      payload,
      opts,
    )
    if (!response || !response.ok) throw new Error(response ? response.error || response.text || "Não foi possível enviar a mensagem" : "Não foi possível enviar a mensagem")
  }

  async function sendFromDraft(text: string, pending: PendingDictation): Promise<void> {
    const tab = draftTab()
    const directory = (tab && tab.directory) || S.Composer.Directory()
    const serverId = (tab && tab.server) || "local"
    const model = composerModel()
    const opts: any = { timeout: 30 }
    if (directory) opts.directory = directory
    if (serverId && serverId !== "local") opts.server = serverId
    let id = pending.draftSessionId
    if (!id) {
      const createBody: any = { title: text.slice(0, 80) }
      if (directory) createBody.location = { directory }
      if (model) {
        createBody.model = {
          id: model.modelID,
          providerID: model.providerID,
          ...(model.variant ? { variant: model.variant } : {}),
        }
      }
      const created = await S.Server.RequestAsync(
        "POST",
        `${apiPrefix(serverId)}/api/session`,
        createBody,
        opts,
      )
      if (!created || !created.ok) throw new Error(created ? created.error || created.text || "Não foi possível criar a sessão" : "Não foi possível criar a sessão")
      const createdId = created.json && created.json.data && created.json.data.id
      if (!createdId) throw new Error("Não foi possível criar a sessão")
      id = String(createdId)
      pending.draftSessionId = id
    }
    const payload: any = {
      id: `msg_${S.System.RandomId()}`,
      text,
      delivery: "queue",
      metadata: model ? { model } : {},
    }
    const sent = await S.Server.RequestAsync(
      "POST",
      `${apiPrefix(serverId)}/api/session/${S.Server.EncodeUri(id)}/prompt`,
      payload,
      opts,
    )
    if (!sent || !sent.ok) throw new Error(sent ? sent.error || sent.text || "Não foi possível enviar a mensagem" : "Não foi possível enviar a mensagem")
    if (tab && tab.kind === "draft" && tab.id) S.Tabs.Close(tab.id)
    S.Tabs.Open({ sessionId: id, server: serverId })
  }

  async function deliver(): Promise<void> {
    const pending = state.pending
    if (!pending) return
    const current = target()
    if (current !== pending.target) {
      throw new Error(
        pending.submit
          ? "A transcrição está salva. Volte à conversa original para enviar junto com o rascunho."
          : "A transcrição está salva. Volte à conversa original para inserir o texto.",
      )
    }
    const text = pending.transcript || ""
    if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a gravação.")
    if (!pending.submit) {
      if (!S.Composer.Active()) throw new Error("Campo de mensagem indisponível. O áudio foi mantido.")
      if (!pending.inserted) {
        await insertText(text)
        pending.inserted = true
      }
      resetIdle()
      return
    }
    state.phase = "sending"
    state.progress = "Enviando…"
    rt.refresh()
    const routed = S.Sessions.Routed()
    if (routed && routed.id) {
      if (!pending.inserted) {
        await insertText(text)
        pending.inserted = true
      }
      let outbound = text
      try {
        const current = String(S.Composer.Text() || "")
        if (current.trim()) outbound = current
      } catch {
        // keep the transcript as the outgoing text
      }
      await sendToSession(outbound, routed)
      try {
        S.Composer.SetText("")
      } catch {
        // ignore
      }
    } else {
      if (!pending.inserted) {
        await insertText(text)
        pending.inserted = true
      }
      let outbound = text
      try {
        const current = String(S.Composer.Text() || "")
        if (current.trim()) outbound = current
      } catch {
        // keep the transcript as the outgoing text
      }
      await sendFromDraft(outbound, pending)
      try {
        S.Composer.SetText("")
      } catch {
        // ignore
      }
    }
    resetIdle()
  }

  async function transcribe(): Promise<void> {
    const pending = state.pending
    if (!pending) return
    try {
      state.phase = "transcribing"
      state.error = ""
      if (pending.transcript) {
        state.progress = pending.submit ? "Enviando…" : "Inserindo texto…"
        rt.refresh()
        await deliver()
        return
      }
      state.progress = "Transcrevendo…"
      rt.refresh()
      const output = await rt.rpc("transcribe", { audioBase64: pending.audioBase64, format: "wav" }, { timeout: 180 })
      const text = String((output && output.text) || "").trim()
      if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a gravação.")
      pending.transcript = text
      await deliver()
    } catch (error) {
      if (disposed) return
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
        if (disposed) return
        resetIdle()
        rt.toastError(`O microfone foi interrompido: ${errorMessage(error)}`)
        return
      }
      if (disposed) return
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
        if (disposed) return
        resetIdle()
        rt.toastError(`Não foi possível preparar a gravação: ${errorMessage(error)}`)
        return
      }
      if (disposed) return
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
    if (state.phase === "recording") {
      ticker++
      cancelCapture()
      resetIdle()
      return
    }
    if (state.pending && state.phase === "error") {
      if (!state.pending.inserted) resetIdle()
      else resetIdle()
    }
  }

  async function retry(): Promise<void> {
    if (state.phase === "error" && state.pending) {
      await transcribe()
    }
  }

  function dispose(): void {
    disposed = true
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
    dispose,
  }
}
