// @ts-nocheck
// Bridges the conversation control to the resident Python audio worker and to
// an independent voice controller that delegates actions to the current agent.
// A session is opened when none is routed, and the session model is never changed.

import { errorMessage, type Runtime } from "./core"
import type { ConversationController } from "./conversation"
import { loadConversationModels } from "./conversation-model"
import { createVoiceDirector } from "./voice-director"
import { voiceSessionContext } from "./voice-session-context"
import { createSessionVoiceHistory, FIRST_VOICE_ANCHOR, latestVoiceAnchor } from "./session-voice-history"

type VoicePhase = "listening" | "thinking" | "speaking"

export interface ConversationBackendOptions {
  historyUpdated?: (server: string, sessionID: string) => void
  transcriptUpdated?: (server: string, sessionID: string, text: string) => void
  beforeStart?: () => void | Promise<void>
  runtimeInput?: () => Record<string, unknown> | Promise<Record<string, unknown>>
  afterStop?: () => void | Promise<void>
}

const STOP_TIMEOUT_SECONDS = 5
const INITIATIVE_IDLE_PROMPT =
  "[O usuário ficou em silêncio por alguns segundos. " +
  "Olhe a sua última fala: se ela ficou incompleta, se você estava contando " +
  "uma história ou explicando algo e ainda não terminou, continue exatamente " +
  "de onde parou, sem repetir o que já disse. Se você já tinha encerrado o " +
  "raciocínio, retome a conversa de forma natural com um comentário breve ou " +
  "uma pergunta curta ligada ao assunto, sem repetir a última pergunta que " +
  "fez. Não finja que o usuário disse algo e não mencione estas instruções.]"

export function createConversationBackend(
  rt: Runtime,
  controller: ConversationController,
  options: ConversationBackendOptions = {},
) {
  const S: any = rt.S
  const apiPrefix = (server: string) => server === "local" || !server ? "local:" : ""

  let process: any = null
  let output: any = null
  let exitPromise: Promise<any> | null = null
  let diagnostics = ""
  let readySettle: ((error?: Error) => void) | null = null
  let readySettled = false
  let active = false
  let starting = false
  let stopping = false
  let stoppingProcess: any = null
  let lifecycle = 0
  let runtimeToken = ""
  let failing = false
  let disposed = false

  let sessionId = ""
  let hasHistory = false
  let server = "local"
  let requestOpts: any = {}
  let model: any = null
  let delegated = false
  let director: ReturnType<typeof createVoiceDirector> | null = null
  let historyWrites: Promise<void> = Promise.resolve()
  const agentTexts = new Map<string, string>()
  let pendingAgentResult = ""
  let directorRequests = 0
  let volumeOverride: number | null = null
  const controllerStreamListeners = new Map<string, (delta: string) => void>()
  let controllerStreamSequence = 0

  let promptStartedAt = 0
  let firstTextSeen = false
  const connections: any[] = []

  function composerModel() {
    try {
      const current = S.Composer.Model()
      if (!current) return null
      const providerID = current.providerId || current.providerID
      const modelID = current.modelId || current.modelID
      if (!providerID || !modelID) return null
      return { providerID, modelID, ...(current.variant ? { variant: current.variant } : {}) }
    } catch {
      return null
    }
  }

  async function ensureSession(version: number) {
    let target = S.Sessions.Routed()
    if (!target?.id) {
      const tab = S.Tabs.List().find((item: any) => item.active && item.kind === "draft")
      const newServer = tab?.server || "local"
      let directory = tab?.directory || ""
      try { directory = directory || S.Composer.Directory?.() || "" } catch { /* optional */ }
      const opts = {
        timeout: 30,
        ...(directory ? { directory } : {}),
        ...(newServer !== "local" ? { server: newServer } : {}),
      }
      const selected = composerModel()
      const created = await S.Server.RequestAsync("POST", `${apiPrefix(newServer)}/api/session`, {
        title: "Conversa por voz",
        ...(directory ? { location: { directory } } : {}),
        ...(selected ? { model: { id: selected.modelID, providerID: selected.providerID, ...(selected.variant ? { variant: selected.variant } : {}) } } : {}),
      }, opts)
      if (version !== lifecycle || !starting || disposed) throw new Error("Conversa encerrada.")
      if (!created?.ok) throw new Error(errorMessage(created?.error) || created?.text || "Não foi possível criar a sessão para a conversa por voz.")
      const id = created.json?.data?.id
      if (!id) throw new Error("Não foi possível criar a sessão para a conversa por voz.")
      if (tab?.id && tab.kind === "draft") S.Tabs.Close?.(tab.id)
      S.Tabs.Open({ sessionId: String(id), server: newServer })
      target = { id: String(id), serverId: newServer, directory }
    }
    const nextServer = target.serverId || "local"
    if (sessionId !== target.id || server !== nextServer) hasHistory = false
    sessionId = String(target.id)
    server = nextServer
    const directory = target.directory
    requestOpts = {
      timeout: 30,
      ...(directory ? { directory } : {}),
      ...(server !== "local" ? { server } : {}),
    }
    const available = await loadConversationModels(S)
    if (version !== lifecycle || !starting || disposed) throw new Error("Conversa encerrada.")
    const current = composerModel()
    const selected = rt.settings.tts?.conversationModel || (current ? `${current.providerID}/${current.modelID}` : "")
    const choice = available.find((item: any) => item.value === selected)
    if (!choice) throw new Error("Escolha um modelo em Voz → Modelo da conversa.")
    model = choice.model
    const url = `${apiPrefix(server)}/api/session/${S.Server.EncodeUri(sessionId)}`
    const historyTarget = { server, sessionID: sessionId }
    await historyWrites
    const historyStore = createSessionVoiceHistory(S, url, { ...requestOpts }, sessionId, async () => (await rt.rpc("voiceHistoryLoad", historyTarget)).entries)
    const saved = await historyStore.load()
    options.historyUpdated?.(historyTarget.server, historyTarget.sessionID)
    void rt.rpc("debugLog", {
      message: `voice history stage=restored entries=${saved.length} source=session-timeline`,
    }).catch(() => {})
    if (version !== lifecycle || !starting || disposed) throw new Error("Conversa encerrada.")
    director?.cancel()
    director = createVoiceDirector({
      history: saved,
      remember(role, text) {
        // Agent task results already live in the session timeline as the real
        // assistant reply; only spoken turns are added there by the voice module.
        if (role !== "user" && role !== "voice") return
        // Freeze the timeline anchor when the utterance is recorded. Rune's
        // Timeline.Turns only covers loaded pages, so recomputing this later
        // would move old utterances to the latest visible turn.
        const anchor = latestVoiceAnchor(S, historyTarget.sessionID) || FIRST_VOICE_ANCHOR
        historyWrites = historyWrites.then(() =>
          historyStore.append(role, text, anchor),
        ).then(() => {
          options.historyUpdated?.(historyTarget.server, historyTarget.sessionID)
        }, () => {
          rt.toastError("Não foi possível salvar uma fala da conversa por voz.")
        })
      },
      async generate(prompt, streaming?: { onDelta?: (delta: string) => void; system?: string; user?: string }) {
        const started = Date.now()
        const modelPayload = { id: model.modelID, providerID: model.providerID, ...(model.variant ? { variant: model.variant } : {}) }
        const logTiming = (streamed: boolean) => {
          void rt.rpc("debugLog", {
            message: `voice timing stage=controller-generate ms=${Date.now() - started} prompt-chars=${prompt.length} model=${model.providerID}/${model.modelID} stream=${streamed}`,
          }).catch(() => {})
        }
        const onDelta = typeof streaming?.onDelta === "function" ? streaming.onDelta : null
        if (onDelta) {
          const requestID = `ctrl_${++controllerStreamSequence}_${Date.now()}`
          let received = false
          controllerStreamListeners.set(requestID, (delta) => {
            if (!received) {
              void rt.rpc("debugLog", {
                message: `voice timing stage=controller-first-token ms=${Date.now() - started} prompt-chars=${prompt.length}`,
              }).catch(() => {})
            }
            received = true
            onDelta(delta)
          })
          let streamTimer: any
          try {
            const deadline = new Promise<never>((_resolve, reject) => {
              const expired = () => reject(new Error("O modelo de voz não respondeu em 20 segundos. Você pode tentar novamente ou encerrar."))
              if (typeof task !== "undefined") void task.wait(20).then(expired)
              else streamTimer = setTimeout(expired, 20_000)
            })
            const streamRequest = {
              requestID, prompt, model: modelPayload,
              ...(typeof streaming?.system === "string" ? { system: streaming.system } : {}),
              ...(typeof streaming?.user === "string" ? { user: streaming.user } : {}),
            }
            const result = await Promise.race([
              rt.rpc("streamController", streamRequest, { timeout: 20 }),
              deadline,
            ])
            if (typeof result?.text === "string") {
              logTiming(true)
              return result.text
            }
            throw new Error("O controlador de voz não respondeu.")
          } catch (error) {
            if (received) throw error
            // Providers without chat-completions streaming (or an older
            // server plugin) keep working through the stateless endpoint.
          } finally {
            controllerStreamListeners.delete(requestID)
            if (streamTimer !== undefined) clearTimeout(streamTimer)
          }
        }
        const attempt = () => S.Server.RequestAsync("POST", `${apiPrefix(server)}/api/experimental/generate/text`, {
          prompt, model: modelPayload,
        }, { ...requestOpts, timeout: 20 })
        let timer: any
        const deadline = new Promise<never>((_resolve, reject) => {
          const expired = () => reject(new Error("O modelo de voz não respondeu em 20 segundos. Você pode tentar novamente ou encerrar."))
          if (typeof task !== "undefined") void task.wait(20).then(expired)
          else timer = setTimeout(expired, 20_000)
        })
        const isModelNotFound = (response: any) =>
          !response?.ok && (response?.json?._tag === "ModelNotFoundError"
            || /Model not found/i.test(String(response?.error || response?.text || response?.json?.message || "")))
        let response: any
        try {
          response = await Promise.race([attempt(), deadline])
          if (isModelNotFound(response)) {
            // First use of a location can answer 404 before the provider
            // registry finishes loading; the model is already in the
            // catalog, so one delayed retry is safe and usually succeeds.
            if (typeof task !== "undefined") await task.wait(1)
            else await new Promise((resolve) => setTimeout(resolve, 1000))
            response = await Promise.race([attempt(), deadline])
          }
        } finally {
          if (timer !== undefined) clearTimeout(timer)
          logTiming(false)
        }
        if (!response?.ok || typeof response.json?.data?.text !== "string") {
          throw new Error(errorMessage(response?.error) || response?.text || "O controlador de voz não respondeu.")
        }
        return response.json.data.text
      },
      async readSession(expanded = false) {
        const started = Date.now()
        // The conversation is bound to the session captured at startup.
        // UI routing can change or briefly disappear while delegated work
        // updates the view. Read the bound URL, never retarget from the UI.
        const response = await S.Server.RequestAsync("GET", `${url}/context`, undefined, requestOpts)
        if (!response?.ok || !Array.isArray(response.json?.data)) throw new Error("Não foi possível consultar a sessão atual.")
        const context = { sessionID: sessionId, directory, ...voiceSessionContext(response.json.data, expanded ? 64000 : 6000) }
        void rt.rpc("debugLog", {
          message: `voice timing stage=session-context ms=${Date.now() - started} context-chars=${JSON.stringify(context).length}`,
        }).catch(() => {})
        return context
      },
      speak(text, final) {
        if (!active || disposed) return
        sendAssistantText(text)
        emitCmd({ cmd: final ? "assistant-end" : "assistant-flush" })
      },
      speakDelta(text) {
        if (!active || disposed) return
        sendAssistantText(text)
      },
      cancelSpeech() {
        if (!active || disposed) return
        emitCmd({ cmd: "assistant-cancel" })
      },
      delegate: delegatePrompt,
      async interrupt() {
        const response = await S.Server.RequestAsync("POST", `${url}/interrupt`, {}, requestOpts)
        if (!response?.ok) throw new Error("Não foi possível interromper a sessão.")
      },
    })
  }

  function report(phase: VoicePhase) {
    // While starting, keep the loading phase until the opening response has
    // been generated by the voice model.
    if (!active || disposed || starting) return
    controller.setPhase(phase)
  }

  function emitCmd(payload: any): boolean {
    const child = process
    if (!child) return false
    try {
      return !!child.Write(JSON.stringify(payload) + "\n")
    } catch {
      return false
    }
  }

  function disconnectOutput() {
    try { output?.Disconnect?.() } catch { /* already gone */ }
    output = null
  }

  function disconnectEvents() {
    for (const connection of connections) {
      try { connection?.Disconnect?.() } catch { /* already gone */ }
    }
    connections.length = 0
  }

  function listen(signal: any, callback: (...args: any[]) => void) {
    try {
      if (signal && typeof signal.Connect === "function") connections.push(signal.Connect(callback))
    } catch {
      // Optional host signal.
    }
  }

  function matches(event: any): boolean {
    if (!event || !event.data || !sessionId) return false
    return (event.serverId || "local") === server && event.data.sessionID === sessionId
  }

  function sendAssistantText(delta: string) {
    if (!delta) return
    if (!firstTextSeen && promptStartedAt) {
      firstTextSeen = true
      void rt.rpc("debugLog", {
        message: `voice timing stage=agent-first-text ms=${Date.now() - promptStartedAt}`,
      }).catch(() => {})
    }
    emitCmd({ cmd: "assistant-delta", delta })
  }

  function onTextEvent(event: any) {
    if (!active || !delegated || !matches(event)) return
    const data = event.data
    const messageID = typeof data.assistantMessageID === "string" ? data.assistantMessageID : ""
    // Session output is context for the voice controller, never a TTS source.
    if (!messageID || event.type !== "session.text.ended" || typeof data.text !== "string") return
    agentTexts.set(`${messageID}:${data.ordinal}`, data.text.slice(0, 4000))
    while (agentTexts.size > 4) agentTexts.delete(agentTexts.keys().next().value)
  }

  function reportAgentResult() {
    if (!active || disposed || !pendingAgentResult || directorRequests || controller.state.phase !== "listening") return
    const result = pendingAgentResult
    pendingAgentResult = ""
    void sendUserPrompt(
      "[Resultado de uma tarefa delegada. Comunique apenas um resumo curto em até duas frases. " +
      "Não leia a mensagem inteira, não execute outra ação e não invente resultados.]\n" + result,
      true,
    ).catch((error) => {
      if (!active || disposed) return
      emitCmd({ cmd: "assistant-cancel" })
      report("listening")
      rt.toastError(errorMessage(error))
    })
  }

  function onExecutionEvent(event: any) {
    if (!active || !delegated || !matches(event)) return
    if (event.type === "session.execution.started") {
      return
    }
    const succeeded = event.type === "session.execution.succeeded"
    const failed = event.type === "session.execution.failed"
    const interrupted = event.type === "session.execution.interrupted"
    if (!succeeded && !failed && !interrupted) return
    delegated = false
    const result = [...agentTexts.values()].join("\n").slice(-8000)
    agentTexts.clear()
    const status = succeeded ? "concluída" : failed ? "falhou" : "interrompida"
    pendingAgentResult = `Estado da tarefa: ${status}.\n${result}`
    director?.observeAgent(pendingAgentResult)
    reportAgentResult()
  }

  function subscribeEvents() {
    disconnectEvents()
    listen(S.Server.OnEvent("session.text.", { server: "*" }), (event: any) => {
      try { onTextEvent(event) } catch (error) { rt.toastError(errorMessage(error)) }
    })
    listen(S.Server.OnEvent("session.execution.", { server: "*" }), (event: any) => {
      try { onExecutionEvent(event) } catch (error) { rt.toastError(errorMessage(error)) }
    })
    listen(S.Server.OnEvent("rpc.opencode-to-speech.rpc.controllerDelta", { server: "*" }), (event: any) => {
      const data = event?.data ?? event
      if (!data || typeof data.requestID !== "string" || typeof data.delta !== "string") return
      const listener = controllerStreamListeners.get(data.requestID)
      if (!listener) return
      try { listener(data.delta) } catch (error) { rt.toastError(errorMessage(error)) }
    })
  }

  async function delegatePrompt(text: string) {
    if (!active || !sessionId) return
    const version = lifecycle
    const target = sessionId
    const url = `${apiPrefix(server)}/api/session/${S.Server.EncodeUri(target)}`
    const opts = requestOpts
    // The delegated agent reads the session timeline. Make sure the spoken
    // turns already recorded for this request are admitted before it runs.
    await historyWrites.catch(() => {})
    const routed = S.Sessions.Routed()
    // Like a native chat send, apply the user's composer selection before
    // admitting a steer. /prompt cannot select a model and metadata is inert.
    // Never copy a different tab's model onto the bound session.
    if (routed?.id === target && (routed.serverId || "local") === server) {
      const selected = composerModel()
      if (!selected) throw new Error("Não foi possível identificar o modelo selecionado no chat.")
      const switched = await S.Server.RequestAsync("POST", `${url}/model`, {
        model: { id: selected.modelID, providerID: selected.providerID, ...(selected.variant ? { variant: selected.variant } : {}) },
      }, opts)
      if (!active || disposed || version !== lifecycle) return
      if (!switched?.ok) throw new Error("Não foi possível aplicar o modelo selecionado no chat. A tarefa não foi enviada.")
    }
    if (!active || disposed || version !== lifecycle) return
    delegated = true
    agentTexts.clear()
    const response = await S.Server.RequestAsync(
      "POST", `${url}/prompt`,
      { id: `msg_${S.System.RandomId()}`, text, delivery: "steer" }, opts,
    )
    if (!response?.ok) {
      delegated = false
      throw new Error(errorMessage(response?.error) || response?.text || "Não foi possível enviar a tarefa ao agente.")
    }
  }

  async function sendUserPrompt(text: string, initiative = false) {
    if (!active || !director) return
    void rt.rpc("debugLog", {
      message: `voice turn stage=controller-start initiative=${initiative} chars=${text.length}`,
    }).catch(() => {})
    promptStartedAt = Date.now()
    firstTextSeen = false
    report("thinking")
    emitCmd({ cmd: "thinking" })
    directorRequests++
    try { await director.respond(text, initiative) }
    finally {
      void rt.rpc("debugLog", { message: `voice turn stage=controller-settled initiative=${initiative}` }).catch(() => {})
      directorRequests--
      reportAgentResult()
    }
  }

  async function onBargeIn() {
    if (!active || disposed) return
    director?.cancel()
    emitCmd({ cmd: "assistant-cancel" })
    report("listening")
  }

  function handleWorkerEvent(event: any) {
    if (!event || typeof event !== "object") return
    const name = event.event
    if (name === "playback-level") {
      if (typeof event.level === "number" && Number.isFinite(event.level)) controller.setLevel(event.level)
      return
    }
    if (name === "timing") {
      if (["speech-to-transcript", "tts-first-audio"].includes(event.stage)
          && typeof event.ms === "number" && Number.isFinite(event.ms) && event.ms >= 0) {
        void rt.rpc("debugLog", {
          message: `voice timing stage=${event.stage} ms=${Math.round(event.ms)}`,
        }).catch(() => {})
      }
      return
    }
    if (name === "ready") {
      readySettled = true
      const settle = readySettle
      readySettle = null
      settle?.()
      return
    }
    if (name === "status") {
      if (event.phase === "listening" || event.phase === "thinking" || event.phase === "speaking") {
        report(event.phase)
        if (event.phase === "listening") reportAgentResult()
      }
      return
    }
    if (name === "partial") {
      // Live text belongs to the inline conversation history, not the orb.
      if (typeof event.text === "string") {
        controller.setTranscript(event.text.trim())
        options.transcriptUpdated?.(server, sessionId, event.text.trim())
      }
      return
    }
    if (name === "user") {
      controller.setTranscript("")
      options.transcriptUpdated?.(server, sessionId, "")
      const text = typeof event.text === "string" ? event.text.trim() : ""
      if (!text) return
      void rt.rpc("debugLog", { message: `voice turn stage=transcript-received chars=${text.length}` }).catch(() => {})
      hasHistory = true
      void sendUserPrompt(text).then(() => { hasHistory = true }).catch((error) => {
        if (!active || disposed) return
        emitCmd({ cmd: "assistant-cancel" })
        report("listening")
        rt.toastError(errorMessage(error))
      })
      return
    }
    if (name === "idle") {
      if (!active || starting || disposed || directorRequests || !hasHistory) return
      const text = INITIATIVE_IDLE_PROMPT
      void sendUserPrompt(text, true).then(() => { hasHistory = true }).catch((error) => {
        if (!active || disposed) return
        emitCmd({ cmd: "assistant-cancel" })
        report("listening")
        // A blocked initiative is internal housekeeping: the user asked for
        // nothing, so log the reason instead of surfacing an error toast.
        void rt.rpc("debugLog", {
          message: `voice initiative stage=blocked reason=${errorMessage(error).slice(0, 160)}`,
        }).catch(() => {})
      })
      return
    }
    if (name === "barge-in") {
      void onBargeIn()
      return
    }
    if (name === "error") {
      const message = typeof event.message === "string" && event.message
        ? event.message
        : "Erro no motor de áudio da conversa."
      if (!readySettled) {
        readySettled = true
        const settle = readySettle
        readySettle = null
        settle?.(new Error(message))
        return
      }
      if (event.fatal) void fail(message)
      else rt.toastError(message)
    }
  }

  function spawnWorker(runtime: any): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!S.Process || typeof S.Process.Spawn !== "function") {
        reject(new Error("O OpenCode não disponibilizou processos supervisionados de áudio."))
        return
      }
      let settled = false
      readySettled = false
      diagnostics = ""
      const settle = (error?: Error) => {
        if (settled) return
        settled = true
        readySettled = true
        readySettle = null
        if (error) reject(error)
        else resolve()
      }
      readySettle = settle
      let child: any
      try {
        child = S.Process.Spawn({
          program: runtime.program,
          args: Array.isArray(runtime.args) ? runtime.args : [],
          keepStdin: true,
          env: { ...(runtime.env || {}) },
        })
      } catch (error) {
        settle(new Error(errorMessage(error)))
        return
      }
      process = child
      let stdoutPending = ""
      const parseOutput = (raw: string) => {
        if (!raw.trim()) return true
        let event: any
        try { event = JSON.parse(raw) } catch { return false }
        try { handleWorkerEvent(event) } catch (error) {
          rt.toastError(errorMessage(error))
        }
        return true
      }
      const receive = (stream: any, line: any) => {
        if (Array.isArray(stream) && line === undefined) [stream, line] = stream
        if (stream === "stderr") {
          diagnostics = (diagnostics + String(line || "")).slice(-2400)
          return
        }
        const chunk = String(line || "")
        if (!chunk) return
        stdoutPending += chunk
        // The host line-buffers output, but a callback may still contain
        // several records. Retain an incomplete record rather than dropping
        // the final transcript together with a parse failure.
        let newline: number
        while ((newline = stdoutPending.indexOf("\n")) >= 0) {
          const raw = stdoutPending.slice(0, newline)
          stdoutPending = stdoutPending.slice(newline + 1)
          if (!parseOutput(raw)) {
            void rt.rpc("debugLog", { message: `voice transport stage=invalid-record chars=${raw.length}` }).catch(() => {})
          }
        }
        // Host versions that strip line endings deliver complete JSON here.
        if (stdoutPending.trim() && parseOutput(stdoutPending)) stdoutPending = ""
        if (stdoutPending.length > 1_000_000) {
          stdoutPending = ""
          rt.toastError("Falha ao receber a transcrição da conversa: saída de áudio inválida.")
        }
      }
      try {
        output = child.Output.Connect(receive)
      } catch (error) {
        settle(new Error(errorMessage(error)))
        return
      }
      exitPromise = child.WaitAsync()
      void exitPromise.then((result: any) => {
        if (process !== child) return
        process = null
        disconnectOutput()
        const detail = diagnostics.trim()
        const message = detail
          || errorMessage(result?.error)
          || `O motor de conversa encerrou${result?.code !== undefined ? ` (${result.code})` : ""}.`
        if (!settled) {
          settle(new Error(message))
          return
        }
        if (starting) return
        if (active) void fail(message)
      }, (error: any) => {
        if (process !== child) return
        process = null
        disconnectOutput()
        const message = diagnostics.trim() || errorMessage(error) || "O motor de conversa encerrou."
        if (!settled) {
          settle(new Error(message))
          return
        }
        if (!starting && active) void fail(message)
      })
      if (typeof task !== "undefined") {
        void (async () => {
          await task.wait(90)
          if (settled) return
          try { child.Kill() } catch { /* already gone */ }
          settle(new Error("O motor de conversa não ficou pronto a tempo."))
        })()
      }
    })
  }

  async function resetRuntime(graceful: boolean) {
    options.transcriptUpdated?.(server, sessionId, "")
    const child = process || stoppingProcess
    process = null
    stoppingProcess = child
    disconnectOutput()
    disconnectEvents()
    readySettle = null
    if (!child) return
    if (graceful) {
      try { child.Write(JSON.stringify({ cmd: "stop" }) + "\n") } catch { /* already gone */ }
      const exited = exitPromise
        ? exitPromise.then(() => true, () => true)
        : Promise.resolve(true)
      const timeout = typeof task !== "undefined"
        ? task.wait(STOP_TIMEOUT_SECONDS).then(() => false)
        : new Promise<boolean>((done) => setTimeout(() => done(false), STOP_TIMEOUT_SECONDS * 1000))
      const done = await Promise.race([exited, timeout])
      if (!done) {
        try { child.Kill() } catch { /* already gone */ }
      }
    } else {
      try { child.Kill() } catch { /* already gone */ }
    }
    exitPromise = null
    if (stoppingProcess === child) stoppingProcess = null
  }

  async function notifyStopped() {
    // Releasing the microphone/UI must not wait for a remote TTS drain.
    const token = runtimeToken
    runtimeToken = ""
    if (token) void rt.rpc("conversationEnded", { token }, { timeout: 3 }).catch(() => {})
    director?.cancel()
    if (options.afterStop) {
      try { await options.afterStop() } catch { /* resources must always be released */ }
    }
  }

  async function fail(message: string) {
    if (failing || disposed) return
    failing = true
    active = false
    starting = false
    await resetRuntime(true)
    await notifyStopped()
    failing = false
    controller.setPhase("error", message)
    rt.toastError(message)
  }

  async function startupStage<T>(name: string, run: () => Promise<T>, seconds: number): Promise<T> {
    const started = Date.now()
    let finished = false
    let timer: any
    const log = (status: string) => {
      void rt.rpc("debugLog", {
        message: `voice startup stage=${name} status=${status} ms=${Date.now() - started}`,
      }).catch(() => {})
    }
    log("started")
    const deadline = new Promise<never>((_resolve, reject) => {
      const expire = () => {
        if (!finished) reject(new Error(`A preparação da conversa demorou demais (${name}). Tente novamente.`))
      }
      if (typeof task !== "undefined") void task.wait(seconds).then(expire)
      else timer = setTimeout(expire, seconds * 1000)
    })
    try {
      const result = await Promise.race([run(), deadline])
      log("ready")
      return result
    } catch (error) {
      log("failed")
      throw error
    } finally {
      finished = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  async function start() {
    if (disposed) throw new Error("O plugin de voz foi encerrado.")
    if (active || starting) return
    starting = true
    const version = ++lifecycle
    const check = () => {
      if (disposed || version !== lifecycle || !starting) throw new Error("Conversa encerrada.")
    }
    stopping = false
    failing = false
    delegated = false
    pendingAgentResult = ""
    agentTexts.clear()
    diagnostics = ""
    volumeOverride = null
    try {
      if (options.beforeStart) await startupStage("liberar-audio", async () => { await options.beforeStart!() }, 10)
      check()
      await startupStage("sessao", () => ensureSession(version), 15)
      check()
      const input = options.runtimeInput ? await startupStage("nemotron", options.runtimeInput, 35) : {}
      check()
      const runtime = await startupStage("runtime", async () => {
        const value = await rt.rpc("conversationRuntime", input, { timeout: 10 })
        // Even after a local deadline, a late RPC response can contain a live
        // token. Revoke only that token, never a newer conversation's runtime.
        if (version !== lifecycle || disposed || !starting) {
          const token = value?.env?.VOICE_CONVERSATION_TOKEN
          if (token) void rt.rpc("conversationEnded", { token }, { timeout: 3 }).catch(() => {})
        }
        return value
      }, 10)
      if (version !== lifecycle || disposed) {
        const token = runtime?.env?.VOICE_CONVERSATION_TOKEN
        if (token) void rt.rpc("conversationEnded", { token }, { timeout: 3 }).catch(() => {})
        return
      }
      check()
      runtimeToken = runtime?.env?.VOICE_CONVERSATION_TOKEN || ""
      if (!runtime || !runtime.program) throw new Error("O runtime da conversa por voz não foi configurado.")
      await startupStage("microfone", () => spawnWorker(runtime), 25)
      check()
      if (!process) throw new Error(diagnostics.trim() || "O motor de conversa encerrou ao iniciar.")
      subscribeEvents()
      // Probe availability without speaking or reading the session.
      // Loading ends only once the configured model responds.
      await startupStage("modelo", () => director!.ready(), 25)
      check()
      active = true
      hasHistory = false
      starting = false
      if (volumeOverride !== null) emitCmd({ cmd: "volume", volume: volumeOverride })
    } catch (error) {
      if (version !== lifecycle) return
      starting = false
      active = false
      await resetRuntime(true)
      await notifyStopped()
      throw error
    }
  }

  async function stop(force = false) {
    if (stopping) {
      if (force) await resetRuntime(false)
      return
    }
    lifecycle++
    stopping = true
    active = false
    starting = false
    director?.cancel()
    const settle = readySettle
    readySettle = null
    settle?.(new Error("Conversa encerrada."))
    try {
      await resetRuntime(true)
      await historyWrites
    } finally {
      stopping = false
      await notifyStopped()
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    lifecycle++
    director?.cancel()
    active = false
    starting = false
    const settle = readySettle
    readySettle = null
    settle?.(new Error("Conversa encerrada."))
    void resetRuntime(true)
      .then(() => notifyStopped())
      .catch(() => undefined)
  }

  return {
    start, stop, dispose,
    setMuted(muted: boolean) {
      if (muted) options.transcriptUpdated?.(server, sessionId, "")
      emitCmd({ cmd: "microphone", muted })
    },
    setVolume(volume: number) {
      volumeOverride = volume
      emitCmd({ cmd: "volume", volume })
    },
  }
}
