// @ts-nocheck
// Streaming transport: engine session, chat ownership and immediate acceptance.
import { errorMessage, type Runtime } from "../runtime.ts"
import { chatTarget, createChatText } from "./chat-text.ts"
import { createDelivery } from "./delivery.ts"
import { playDictationCue, reportDictationError } from "./sounds.ts"
import { isRemoteSession, onServerEvents } from "../remote.ts"

export function createStreaming(rt: Runtime, adapter: any) {
  const S = rt.S
  const t = (key: string, values?: Record<string, string | number>) => rt.i18n.t(key, values)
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
  const nativeSendSessions = new Set<string>()
  let sentConnection: any = null
  let createdConnection: any = null
  let endCapture: ((exit: any) => void) | null = null
  let streaming = false
  const engine = adapter.createSession(rt)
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
      failure = t("errors.chatEdited")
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
      current = prepared.child || S.Process.Spawn({ program: runtime.program, args: runtime.args, ...(runtime.env ? { env: runtime.env } : {}), stdin: "start\n", keepStdin: true })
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
          if (persistent && event.event === "ready") {
            // The resident worker has closed its capture and returned to idle.
            // A missing final event must not leave read-aloud held forever.
            finishCapture({ code: 0 })
          }
          if (event.event === "started") {
            const firstStart = !microphoneReady
            microphoneReady = true
            if (firstStart && !stopping) {
              playDictationCue(rt, "ready", () => !disposed && gen === generation && active && microphoneReady && !stopping)
            }
            status = t("dictation.microphoneActive", { engine: adapter.label })
            refresh()
          }
          if (event.event === "loading") { status = t("dictation.loading", { engine: adapter.label }); refresh() }
          if (event.event === "error") {
            failure = event.message || t("errors.capture")
            if (persistent) finishCapture({ code: 1, error: failure })
          }
          if (event.event === "transcript") {
            const decoded = adapter.transcriptText(event)
            const stable = decoded.confirmed
            if (confirmed && stable !== confirmed && !stable.startsWith(`${confirmed} `)) {
              failure = t("errors.recognizerChanged")
              submit = false
              current.Write("stop\n")
              return
            }
            confirmed = stable
            const hypothesis = decoded.text
            finalSeen ||= event.final === true
            if (hypothesis) {
              text = hypothesis
              if (!nativeSendPending) render()
            }
            if (event.final && !hypothesis) { failure = t("errors.noSpeech"); submit = false }
            status = event.final ? t("dictation.transcriptReady") : t("dictation.recording", { engine: adapter.label })
            refresh()
            // Wait for ready: it confirms that the capture and its command
            // reader have both closed before another recording may start.
          }
        } catch { diagnostics = (diagnostics + String(line)).slice(-1200) }
      }
      if (persistent) engine.output = receive
      else connection = current.Output.Connect(receive)
      if (persistent) engine.start()
      if (persistent && typeof task !== "undefined") void (async () => {
        await task.wait(10)
        if (disposed || gen !== generation || microphoneReady) return
        failure = t("errors.microphoneStart")
        finishCapture({ code: 1, error: failure })
        current.Kill()
      })()
      const exit = await completed
      if (disposed || gen !== generation) return
      stopping = true
      if ((!persistent && !finalSeen) || exit.code !== 0) throw new Error(failure || exit.error ||
        t("errors.captureFinished", { code: exit.code ?? t("errors.unknown"), count: received, diagnostics }))
      if (failure) throw new Error(failure)
      if (nativeSendPending) {
        text = ""
        destination = ""
        return
      }
      if (submit) {
        if (!text) throw new Error(t("errors.noSpeechToSend"))
        if (target() !== destination) throw new Error(t("errors.returnToSend"))
        // The final hypothesis has already been rendered. Do not write
        // the composer again here: delivery consumes its current draft.
        await delivery.sendTranscript(text, destination)
      } else if (target() !== destination) throw new Error(t("errors.returnToRecover"))
      status = submit ? t("dictation.sent") : t("dictation.readyToFinish")
      if (!submit && text) playDictationCue(rt, "kept")
      if (submit) { text = ""; destination = "" }
    } catch (error) {
      if (disposed || gen !== generation) return
      status = t("dictation.failedPartial")
      failure = errorMessage(error)
      reportDictationError(rt, failure)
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
      playDictationCue(rt, "cancelled")
      if (process && engine.resident) releaseCapture()
      else {
        generation++
        active = false; stopping = false; text = ""; destination = ""; failure = ""
        rt.hold(false); refresh()
      }
      return
    }
    if (!active) {
      if (!text || delivering) return
      if (target() !== destination) { reportDictationError(rt, t("errors.returnToSend")); return }
      if (send) {
        delivering = true
        refresh()
        try {
          await delivery.sendTranscript(text, destination)
          text = ""
          destination = ""
        } catch (error) {
          reportDictationError(rt, errorMessage(error))
        } finally { delivering = false; refresh() }
      } else {
        playDictationCue(rt, "kept")
        text = ""
        destination = ""
        refresh()
      }
      return
    }
    submit ||= send
    if (stopping) return
    stopping = true
    status = t("dictation.finishing")
    process?.Write("stop\n")
    refresh()
  }
  async function toggle(send = false) {
    if (disposed) return
    if (delivering) return
    if (!active && destination && destination !== target()) { text = ""; destination = ""; failure = "" }
    if (!active && streaming) { text = ""; destination = ""; failure = "" }
    if (active || text && !failure) { await stop(send); return }
    // Starting is blocked on another machine's session; stopping stays open.
    if (isRemoteSession(S)) {
      reportDictationError(rt, t("errors.remoteSession"))
      return
    }
    if (!rt.settings.enabled || !target() || !S.Composer.Active()) return
    if (text) {
      reportDictationError(rt, t("errors.previousRecording"))
      return
    }
    destination = target()
    chat.begin(destination)
    active = true
    nativeSendPending = false
    startedAt = Date.now()
    // Only sessions created from now on can be this recording's own send.
    nativeSendSessions.clear()
    microphoneReady = false
    stopping = false
    submit = false
    finalSeen = false
    failure = ""
    confirmed = ""
    status = t("dictation.preparing")
    rt.hold(true)
    refresh()
    void run()
  }
  function discard(feedback = true) {
    if (feedback && (active || text || failure)) playDictationCue(rt, "cancelled")
    if (active && process && process === engine.resident) {
      releaseCapture()
      chat.restore()
      return
    }
    generation++
    // Discarding a draft (including while prewarming/preparing) is not
    // disabling the engine. Keep its resident model and pending warmup alive.
    if (process && process !== engine.resident) process.Kill()
    process = null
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
    id: "dictate-live-experiment", get title() { return t("command.liveDictation", { engine: adapter.label }) },
    group: "Voice", section: "prompt",
    enabled: () => rt.settings.enabled, run: () => { void toggle(false) },
  })
  // Native Enter submits through the host, so recognize its inbox entry to end
  // capture without resending. A draft tab becomes a real session on send: its
  // frozen `draft:` target can never match the event's `session:` owner, so
  // sessions created while dictating are tracked and matched instead.
  function rememberCreated(event: any) {
    if (disposed || !event?.data || event.type !== "session.created") return
    const id = String(event.data.sessionID || "")
    // Subagent sessions are never a composer send; keep the set small.
    if (!id || event.data.parentID) return
    nativeSendSessions.add(id)
    while (nativeSendSessions.size > 32) nativeSendSessions.delete(nativeSendSessions.values().next().value)
  }
  // Remote-loaded plugins may only subscribe to their own server's events;
  // onServerEvents narrows the scope instead of dropping the tracking.
  createdConnection = onServerEvents(S, "session.created", rememberCreated)
  try {
    sentConnection = onServerEvents(S, "session.inbox.enqueued", (event) => {
      if (disposed || !active || submit || delivering || !event?.data) return
      if (event.type !== "session.inbox.enqueued") return
      const data = event.data
      const item = data.item
      if (item?.type !== "user") return
      // Age gate only for stamps that look like wall-clock time, in ms or s.
      // When the bridge omits the stamp, ownership and text matching decide.
      const raw = Number(event.created)
      let stampMs = 0
      if (Number.isFinite(raw) && raw > 0) {
        const nowMs = Date.now()
        if (Math.abs(raw - nowMs) <= 864e5) stampMs = raw
        else if (Math.abs(raw * 1000 - nowMs) <= 864e5) stampMs = Math.round(raw * 1000)
      }
      if (stampMs > 0 && stampMs < startedAt) return
      const server = event.serverId || "local"
      const owner = `session:${server}:${data.sessionID}`
      let owned = owner === destination
      if (!owned && destination.startsWith("draft:")) {
        // The host creates the session when Enter sends a draft; matching it by
        // creation (same server) identifies our own submission.
        let draftServer = ""
        try {
          const tab = S.Tabs.List().find((entry: any) => entry.active && entry.kind === "draft")
          draftServer = String(tab?.server || "")
        } catch { /* optional host signal */ }
        if (!draftServer) draftServer = destination.split(":")[1] || "local"
        owned = server === draftServer && nativeSendSessions.has(String(data.sessionID || ""))
      }
      if (!owned) return
      const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ")
      const sentText = normalize(item.payload?.text)
      const renderedText = normalize(chat.rendered)
      // Capture keeps streaming while the entry travels: accept a hypothesis
      // that only partially overlaps what the composer submitted.
      if (!renderedText || (sentText !== renderedText && !sentText.startsWith(renderedText) && !renderedText.startsWith(sentText))) {
        return
      }
      playDictationCue(rt, "sent")
      nativeSendPending = true
      submit = false
      if (engine.resident) releaseCapture()
      else { discard(false) }
    })
  } catch { /* Never infer send success from an empty draft without acknowledgement. */ }
  if (rt.settings.enabled) void engine.prepare().catch(() => {})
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
      sentConnection?.Disconnect(); createdConnection?.Disconnect(); rt.hold(false)
    },
  }
}

