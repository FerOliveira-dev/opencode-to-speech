// @ts-nocheck
// Streaming transport: engine session, chat ownership and immediate acceptance.
import { errorMessage, type Runtime } from "../../core"
import { chatTarget, createChatText } from "../chat-text"
import { createDelivery } from "../delivery"

export function createStreaming(rt: Runtime, regular: any, adapter: any) {
  const S = rt.S
  let disposed = false
  let active = false
  let stopping = false
  let submit = false
  let destination = ""
  let text = ""
  let status = ""
  let process: any = null
  let finalSeen = false
  let failure = ""
  let generation = 0
  let delivering = false
  let confirmed = ""
  let microphoneReady = false
  let nativeSendPending = false
  let startedAt = 0
  let sentConnection: any = null
  let endCapture: ((exit: any) => void) | null = null
  let streaming = false
  const engine = adapter.createSession(rt, trace)
  const chat = createChatText(S)
  const delivery = createDelivery(rt)
  function syncSettings() {
    if (!engine.syncSettings()) return
    generation++
    endCapture?.({ code: 0 }); endCapture = null
    process = null
    active = false; stopping = false; microphoneReady = false
    text = ""; destination = ""; failure = ""
    rt.hold(false); refresh()
  }
  function releaseCapture() {
    generation++
    engine.output = null
    endCapture?.({ code: 0 })
    endCapture = null
    engine.release()
    process = null
    active = false
    stopping = false
    microphoneReady = false
    text = ""
    destination = ""
    failure = ""
    rt.hold(false)
    refresh()
  }
  function trace(message: string) {
    void rt.rpc("debugLog", { message: `live-dictation ${message}` }).catch(() => {})
  }

  function target() {
    return chatTarget(S)
  }
  function refresh() {
    if (!disposed) rt.refresh()
  }
  function render(preview = text) {
    if (disposed) return false
    const result = chat.update(preview)
    if (result === "unavailable") return false
    if (result !== "updated") {
      if (result === "cleared" && active) {
        // The native composer can clear before its server acknowledgement.
        // Stop capture without writing back or claiming an edit/send yet.
        nativeSendPending = true
        stopping = true
        submit = false
        process?.Write("stop\n")
        return false
      }
      trace(`chat text changed submit=${submit} stopping=${stopping}`)
      failure = "O texto do chat foi editado durante o ditado. A transcrição foi mantida na prévia."
      stopping = true
      submit = false
      process?.Write("stop\n")
      return false
    }
    return true
  }
  async function run() {
    const gen = ++generation
    let connection: any = null
    let current: any = null
    let received = 0
    let diagnostics = ""
    let lastPunctuation = ""
    let persistent = false
    let finishCapture: any = null
    try {
      const prepared = await engine.prepare()
      const runtime = prepared.runtime
      streaming = !!runtime.resident
      if (disposed || gen !== generation) return
      if (stopping) return
      // Let the host supply initial stdin when it actually starts the child;
      // an immediate Write can run before the child's stdin is available.
      persistent = !!prepared.child
      current = prepared.child || S.Process.Spawn({ program: runtime.program, args: runtime.args, stdin: "start\n", keepStdin: true })
      const completed = persistent ? new Promise((resolve) => { finishCapture = resolve }) : current.WaitAsync()
      if (persistent) endCapture = finishCapture
      if (persistent) void prepared.exit.then((exit) => finishCapture(exit))
      process = current
      const receive = (_stream, line) => {
        if (disposed || gen !== generation) return
        try {
          if (Array.isArray(_stream) && line === undefined) [_stream, line] = _stream
          if (_stream === "stderr") { diagnostics = (diagnostics + String(line)).slice(-1200); return }
          const event = JSON.parse(line)
          received++
          if (event.event === "stop-forwarded") trace("stop forwarded to capture")
          if (persistent && event.event === "ready") {
            trace("capture closed; worker ready")
            // The resident worker has closed its capture and returned to idle.
            // A missing final event must not leave read-aloud held forever.
            finishCapture({ code: 0 })
          }
          if (event.event === "started") {
            microphoneReady = true
            status = `Microfone ativo — ${adapter.label}`
            trace("microphone active")
            refresh()
          }
          if (event.event === "loading") { status = `Carregando ${adapter.label}`; refresh() }
          if (event.event === "error") {
            failure = event.message || "Falha no capturador"
            if (persistent) finishCapture({ code: 1, error: failure })
          }
          if (event.event === "transcript") {
            const decoded = adapter.transcriptText(event)
            const stable = decoded.confirmed
            if (confirmed && stable !== confirmed && !stable.startsWith(`${confirmed} `)) {
              failure = "O reconhecedor alterou um trecho já confirmado"
              submit = false
              current.Write("stop\n")
              return
            }
            confirmed = stable
            const hypothesis = decoded.text
            finalSeen ||= event.final === true
            if (event.final) trace("final transcript received")
            if (hypothesis) {
              text = hypothesis
              const updated = !nativeSendPending && render()
              const count = (value: string) => [".", ",", "?"].map((mark) => value.split(mark).length - 1).join(",")
              const punctuation = `received=${count(hypothesis)} chat=${count(String(S.Composer.Text() || ""))} updated=${updated}`
              if (punctuation !== lastPunctuation) {
                lastPunctuation = punctuation
                trace(`punctuation ${punctuation}`)
              }
            }
            if (event.final && !hypothesis) { failure = "Nenhuma fala reconhecida. O texto parcial foi mantido."; submit = false }
            status = event.final ? "Transcrição pronta" : `Ditado contínuo — ${adapter.label}`
            refresh()
            // Wait for ready: it confirms that the capture and its command
            // reader have both closed before another recording may start.
          }
        } catch { diagnostics = (diagnostics + String(line)).slice(-1200) }
      }
      if (persistent) engine.output = receive
      else connection = current.Output.Connect(receive)
      if (persistent) current.Write("start\n")
      if (persistent && typeof task !== "undefined") void (async () => {
        await task.wait(10)
        if (disposed || gen !== generation || microphoneReady) return
        failure = "O microfone não confirmou o início. O rascunho foi mantido; tente novamente."
        finishCapture({ code: 1, error: failure })
        current.Kill()
      })()
      const exit = await completed
      if (disposed || gen !== generation) return
      stopping = true
      if (persistent) {
        if (exit.code !== 0 || failure) throw new Error(failure || exit.error || "O capturador local encerrou com erro")
        // The composer owns streaming text, including manual edits. Never
        // retain a second transcript that can block the next recording.
        text = ""
        destination = ""
        return
      }
      // A resident streaming capture stops without a final audio/transcript.
       // Nonresident streaming requires a final transcript.
      if ((!persistent && !finalSeen) || exit.code !== 0) throw new Error(failure || exit.error ||
        `A captura terminou sem a transcrição final (saída ${exit.code ?? "desconhecida"}, ${received} eventos). ${diagnostics}`)
      if (failure) throw new Error(failure)
      if (nativeSendPending) {
        text = ""
        destination = ""
        return
      }
      if (submit) {
        if (!text) throw new Error("Nenhuma fala reconhecida para enviar. O rascunho foi mantido.")
        if (target() !== destination) throw new Error("Volte à conversa original para enviar o ditado")
        // The final hypothesis has already been rendered. Do not write
        // the composer again here: delivery consumes its current draft.
        trace("sending final transcript")
        await delivery.sendTranscript(text, destination)
        trace("delivery completed")
      } else if (target() !== destination) throw new Error("Volte à conversa original para recuperar a transcrição")
      status = submit ? "Ditado enviado" : "Transcrição pronta — envie ou finalize sem enviar"
       if (submit) { text = ""; destination = "" }
    } catch (error) {
      if (disposed || gen !== generation) return
      status = "Falha — texto parcial mantido"
      failure = errorMessage(error)
      rt.toastError(failure)
    } finally {
      connection?.Disconnect()
      if (!persistent) { try { current?.Kill() } catch { /* Already exited. */ } }
      if (gen === generation) {
        if (persistent) { engine.output = null; endCapture = null }
        if (streaming) { text = ""; destination = ""; failure = "" }
        process = null
        active = false
        stopping = false
        microphoneReady = false
        rt.hold(false)
        refresh()
        if (persistent && !disposed && rt.settings.enabled) void engine.prepare().catch(() => {})
      }
    }
  }
  async function stop(send = false) {
    if (active && streaming && !microphoneReady) {
      if (process && engine.resident) releaseCapture()
      else {
        generation++
        active = false; stopping = false; text = ""; destination = ""; failure = ""
        rt.hold(false); refresh()
      }
      return
    }
    if (active && engine.resident && microphoneReady) {
      if (target() !== destination) { rt.toastError("Volte à conversa original para finalizar o ditado"); return }
      const owner = destination
      const draft = String(S.Composer.Text() || "")
      trace(`punctuation sending=${[".", ",", "?"].map((mark) => draft.split(mark).length - 1).join(",")}`)
      releaseCapture()
      if (!send || !draft.trim()) return
      delivering = true
      refresh()
      try {
        trace("sending current streaming draft")
        await delivery.sendTranscript(draft, owner)
        trace("delivery completed")
      } catch (error) { rt.toastError(errorMessage(error)) }
      finally { delivering = false; refresh() }
      return
    }
    if (!active) {
      if (!text || delivering) return
      if (target() !== destination) { rt.toastError("Volte à conversa original para enviar o ditado"); return }
      if (send) {
        delivering = true
        refresh()
        try {
          trace("sending retained final transcript")
          await delivery.sendTranscript(text, destination)
          text = ""
          destination = ""
        } catch (error) {
          rt.toastError(errorMessage(error))
        } finally { delivering = false; refresh() }
      } else {
        text = ""
        destination = ""
        refresh()
      }
      return
    }
    submit ||= send
    trace(`stop requested submit=${submit} stopping=${stopping}`)
    if (stopping) return
    stopping = true
    status = "Finalizando ditado"
    process?.Write("stop\n")
    refresh()
  }
  async function toggle(send = false) {
    if (disposed) return
    if (delivering) return
    if (!active && streaming) { text = ""; destination = ""; failure = "" }
    if (active || text && !failure) { await stop(send); return }
    if (!rt.settings.enabled || regular.active() || !target() || !S.Composer.Active()) return
    if (destination && destination !== target()) { rt.toastError("Volte à conversa original para recuperar a transcrição"); return }
    if (text) {
      rt.toastError("A gravação anterior foi mantida. Copie a prévia ou descarte antes de iniciar outra.")
      return
    }
    if (rt.settings.stt.provider !== adapter.provider) { rt.toastError(`Selecione ${adapter.label} para usar o ditado contínuo local`); return }
    destination = target()
    chat.begin(destination)
    active = true
    nativeSendPending = false
    startedAt = Date.now()
    microphoneReady = false
    stopping = false
    submit = false
    finalSeen = false
    failure = ""
    confirmed = ""
    status = "Preparando captura contínua — autorize o microfone se solicitado"
    rt.hold(true)
    refresh()
    void run()
  }
  function discard() {
    if (streaming && active && engine.resident && microphoneReady) {
      releaseCapture()
      chat.restore()
      return
    }
    generation++
    process?.Kill()
    process = null
    engine.cancel()
    endCapture?.({ code: 0 })
    endCapture = null
    text = ""
    active = false
    microphoneReady = false
    // Only restore the original draft when it is still exactly ours.
    chat.restore()
    destination = ""
    rt.hold(false)
    refresh()
  }
  rt.ctx.AddCommand({
    id: "dictate-live-experiment", title: `Ditado ao vivo (${adapter.label})`,
    group: "Voice", section: "prompt",
    enabled: () => rt.settings.enabled && !regular.active(), run: () => { void toggle(false) },
  })
  try {
    sentConnection = S.Server.OnEvent("session.inbox.enqueued", { server: "*" }).Connect((event) => {
      if (disposed || !active || submit || delivering || !event?.data || event.type !== "session.inbox.enqueued") return
      const data = event.data
      if (data.item?.type !== "user" || event.created < startedAt) return
      const owner = `session:${event.serverId || "local"}:${data.sessionID}`
      if (owner !== destination) return
      const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ")
      if (!chat.rendered.trim() || normalize(data.item.payload?.text) !== normalize(chat.rendered)) return
      trace("native message accepted; ending dictation without resend")
      nativeSendPending = true
      submit = false
      if (engine.resident) releaseCapture()
      else { discard() }
    })
  } catch { /* Host signal unavailable; never infer success from an empty draft. */ }
  if (rt.settings.enabled && rt.settings.stt.provider === adapter.provider) void engine.prepare().catch(() => {})
  return {
    active: () => active || !!text,
    recording: () => active && microphoneReady && !stopping,
    state: () => ({ phase: delivering ? "sending" : active ? stopping ? "transcribing" : microphoneReady ? "recording" : "starting" : text && !failure ? "recording" : "idle",
      target: destination, progress: status, pending: null, experimental: true }),
    toggle, stop, discard, syncSettings,
    dispose() {
      disposed = true; generation++
      endCapture?.({ code: 0 }); endCapture = null
      if (process !== engine.resident) process?.Kill()
      engine.dispose()
      sentConnection?.Disconnect(); rt.hold(false)
    },
  }
}

