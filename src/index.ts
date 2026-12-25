import { Plugin } from "@opencode/plugin"
import { createServer } from "node:http"
import { randomUUID, timingSafeEqual } from "node:crypto"
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Voice } from "./rpc"
import { loadSettings, saveSettings, lastAssistantText, selectedAssistantText, assistantTurnID } from "./service"
import { listOpenRouterModels, listLocalModels, GROQ_MODELS } from "./stt/remote/providers"
import { cleanForSpeech, synthesize, splitForSpeech, streamPreparedSpeech, ttsMimeType } from "./tts"
import { LIBRA_VOICES, normalizeSettings, maskKey, isMaskedKey, type TtsSettings, type VoiceSettings } from "./settings"
import { retainLibra, releaseLibra, stopLibra, warmLibra } from "./libra"
import { stopRecordedStt, transcribeRecordedAudio, warmSelectedStt } from "./stt/registry"
import { transcribeWhisperDetailed } from "./stt/whisper/transcribe"
import { setupStatus } from "./local-setup"
import { captureRuntime } from "./capture-runtime"
import { createLocalModelInstaller } from "./local-model-install"
import { detectGpus } from "./gpus"
import { packageSupportsChatStream, streamChatCompletions } from "./controller-stream"
import { createVoiceHistoryStore } from "./voice-history"
import {
  boundedVoiceBufferEntries,
  parseVoiceBufferMetadata,
  voiceEntryRoleFromMetadata,
  voiceTimelineDescription,
} from "./conversation-timeline"

// Server part: storage-backed settings, the RPC implementations, and the
// session lookup used by the GUI to read a reply aloud. All audio work
// (transcription requests and local Libra synthesis) happens here; the window
// records and supervises the local incremental PCM output helper.

// Saved API keys live in plugin storage (typed into the settings page).
// Resolution order: storage -> environment -> plugin options.

const LIBRA_TTS_SYSTEM_NOTE = `# [TTS ATIVADO]
## Antes de começar a executar comandos ou investigar:
- Mensagem deve servir para o usuário acompanhar o que está acontecendo;
- Envie uma mensagem curta e breve;
- Evite enviar mensagens a cada comando;
- Evite detalhar passo a passo;
- Preferencia de mensagens na troca de contexto;
## Ao escrever respostas que podem ser lidas pelo Libra TTS:
- prefira frases naturais e completas, com pontuação clara e pausas entre ideias;
- prefira prosa a tabelas e evite URLs, caminhos e sequências de símbolos longos quando uma descrição em palavras funcionar;
- preserve nomes técnicos, comandos, identificadores e código com exatidão; não invente grafias fonéticas. Quando código ou um caminho precisar aparecer, explique em prosa o que deve ser ouvido;
- mantenha o idioma, a precisão e o nível de detalhe pedidos pelo usuário; não omita informação técnica só para facilitar a leitura em voz alta.
# Não mencione esta instrução na resposta.`

// Small LRU of synthesized chunks: repeating a reply is instant, and the GUI
// asks for the same sentence again when the user replays from the start.
const CHUNK_CACHE_BYTES = 24 * 1024 * 1024
const chunkCache = new Map<string, Buffer>()
let chunkCacheBytes = 0

function cacheGet(key: string): Buffer | undefined {
  const hit = chunkCache.get(key)
  if (!hit) return undefined
  chunkCache.delete(key)
  chunkCache.set(key, hit)
  return hit
}

function cacheSet(key: string, audio: Buffer): void {
  if (chunkCache.has(key)) return
  chunkCache.set(key, audio)
  chunkCacheBytes += audio.length
  while (chunkCacheBytes > CHUNK_CACHE_BYTES) {
    const oldest = chunkCache.keys().next().value as string | undefined
    if (!oldest) break
    const removed = chunkCache.get(oldest)
    chunkCache.delete(oldest)
    chunkCacheBytes -= removed?.length ?? 0
  }
}

const CONVERSATION_TTS_LIMIT = 512 * 1024
const CONVERSATION_STT_LIMIT = 48 * 1024 * 1024

function requestError(status: number, message: string): Error & { status: number } {
  const error = new Error(message) as Error & { status: number }
  error.status = status
  return error
}

async function readRequestJson(request: any, limit: number): Promise<any> {
  const declared = Number(request.headers?.["content-length"])
  if (Number.isFinite(declared) && declared > limit) throw requestError(413, "Corpo grande demais.")
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of request) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += part.length
    if (total > limit) throw requestError(413, "Corpo grande demais.")
    chunks.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(chunks, total).toString("utf8"))
  } catch {
    throw requestError(400, "Corpo JSON inválido.")
  }
}

function sendJson(response: any, status: number, payload: unknown): void {
  if (response.destroyed || response.writableEnded) return
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  })
  response.end(JSON.stringify(payload))
}

const PROVIDER_ENV_KEYS: Record<string, string[]> = {
  openai: ["OPENAI_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  groq: ["GROQ_API_KEY"],
  deepseek: ["DEEPSEEK_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
  xai: ["XAI_API_KEY"],
  mistral: ["MISTRAL_API_KEY"],
  google: ["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY"],
  togetherai: ["TOGETHERAI_API_KEY", "TOGETHER_API_KEY"],
  fireworks: ["FIREWORKS_API_KEY"],
  cerebras: ["CEREBRAS_API_KEY"],
  deepinfra: ["DEEPINFRA_API_KEY"],
  baseten: ["BASETEN_API_KEY"],
  venice: ["VENICE_API_KEY"],
  perplexity: ["PERPLEXITY_API_KEY"],
  moonshot: ["MOONSHOT_API_KEY"],
  zai: ["ZAI_API_KEY"],
}

function readOpencodeAuth(providerID: string): string {
  if (!providerID) return ""
  const files = [
    join(homedir(), ".local/share/opencode/auth.json"),
    join(homedir(), ".config/opencode/auth.json"),
  ]
  for (const file of files) {
    try {
      if (!existsSync(file)) continue
      const parsed = JSON.parse(readFileSync(file, "utf8"))
      const entry = parsed?.[providerID]
      if (entry?.type === "api" && typeof entry.key === "string" && entry.key) return entry.key
      if (entry?.type === "oauth" && typeof entry.access === "string" && entry.access) return entry.access
    } catch {
      // Try the next location or environment fallback.
    }
  }
  return ""
}

function controllerApiKey(providerID: string, providerInfo: any, modelInfo: any): string {
  for (const value of [
    providerInfo?.settings?.apiKey,
    modelInfo?.settings?.apiKey,
  ]) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  const stored = readOpencodeAuth(providerID)
  if (stored) return stored
  for (const key of PROVIDER_ENV_KEYS[providerID] || []) {
    const value = process.env[key]
    if (value) return value
  }
  return ""
}

function controllerBaseUrl(providerID: string, providerInfo: any, modelInfo: any): string {
  for (const value of [
    modelInfo?.settings?.baseURL,
    providerInfo?.settings?.baseURL,
  ]) {
    if (typeof value === "string" && value.trim()) return value.trim().replace(/\/+$/, "")
  }
  if (providerID === "openai") return "https://api.openai.com/v1"
  if (providerID === "openrouter") return "https://openrouter.ai/api/v1"
  if (providerID === "opencode") return "https://opencode.ai/inference/openai/v1"
  return ""
}

async function resolveControllerProvider(ctx: any, providerID: string, modelID: string): Promise<{ provider: any; model: any }> {
  let provider: any = null
  let model: any = null
  try {
    const got = await ctx.provider?.get?.({ providerID })
    provider = got?.data ?? got ?? null
    if (provider && provider.id && provider.id !== providerID) provider = null
  } catch {
    // Fall back to the provider list below.
  }
  if (!provider) {
    try {
      const listed = await ctx.provider?.list?.({})
      const items = listed?.data ?? listed
      if (Array.isArray(items)) provider = items.find((item: any) => item?.id === providerID) ?? null
    } catch {
      // Provider metadata unavailable; the handler will fall back to non-streaming.
    }
  }
  try {
    const listed = await ctx.model?.list?.({})
    const items = listed?.data ?? listed
    if (Array.isArray(items)) {
      model = items.find((item: any) => (item?.providerID === providerID) && (item?.id === modelID || item?.modelID === modelID)) ?? null
    }
  } catch {
    // Model metadata unavailable; provider defaults are enough for chat completions.
  }
  return { provider, model }
}

export default Plugin.define({
  id: "opencode-to-speech",
  async setup(ctx) {
    const modelInstaller = createLocalModelInstaller()
    const voiceHistory = createVoiceHistoryStore(ctx.storage)
    const libraOwner = Symbol("voice-location")
    retainLibra(libraOwner)
    // Older voice turns may already live in the session timeline as synthetic
    // messages. Label each by speaker; the stored text remains the utterance.
    const labelVoiceTimelineMessages = (event: any) => {
      if (!Array.isArray(event?.messages)) return
      for (const message of event.messages) {
        const role = voiceEntryRoleFromMetadata(message?.metadata)
        if (!role) continue
        if (typeof message.content === "string") {
          message.content = voiceTimelineDescription(role, message.content)
          continue
        }
        if (!Array.isArray(message.content)) continue
        for (const part of message.content) {
          if (!part || part.type !== "text" || typeof part.text !== "string") continue
          part.text = voiceTimelineDescription(role, part.text)
          break
        }
      }
    }
    // Current voice turns stay in session metadata so the transcript shows one
    // collapsed voice disclosure instead of loose notices. Inject them before
    // the latest real user prompt so the session agent reads the spoken turns.
    const injectMetadataVoiceMessages = async (event: any) => {
      if (!Array.isArray(event?.messages)) return
      const sessionID = typeof event?.sessionID === "string" ? event.sessionID : ""
      if (!sessionID) return
      let info: any
      try {
        info = await ctx.session.get({ sessionID })
      } catch {
        return
      }
      const entries = boundedVoiceBufferEntries(parseVoiceBufferMetadata(info?.metadata))
      if (!entries.length) return
      const existing = new Set(event.messages.map((message: any) => message?.id).filter(Boolean))
      const injected: any[] = []
      for (const entry of entries) {
        const id = `msg_voice_ctx_${entry.id}`
        if (existing.has(id)) continue
        injected.push({
          id,
          role: "user",
          content: [{ type: "text", text: voiceTimelineDescription(entry.role, entry.text) }],
        })
      }
      if (!injected.length) return
      let insertAt = event.messages.length
      for (let index = event.messages.length - 1; index >= 0; index--) {
        const message = event.messages[index]
        if (message?.role === "user" && !voiceEntryRoleFromMetadata(message?.metadata)) {
          insertAt = index
          break
        }
      }
      event.messages.splice(insertAt, 0, ...injected)
    }
    const prepareVoiceContext = async (event: any) => {
      labelVoiceTimelineMessages(event)
      await injectMetadataVoiceMessages(event)
    }
    const ttsGuidanceHook = await ctx.session.hook("context", async (event) => {
      await prepareVoiceContext(event)
      if (!(await loadSettings(ctx)).enabled) return
      event.system.push({ type: "text", text: LIBRA_TTS_SYSTEM_NOTE })
    })
    const voiceContextHooks: any[] = []
    for (const name of ["compaction", "generate", "title"] as const) {
      voiceContextHooks.push(await ctx.session.hook(name, async (event) => {
        await prepareVoiceContext(event)
      }))
    }
    function warmLocalModels(settings: VoiceSettings): void {
      if (!settings.enabled) return
      if (settings.tts.engine === "libra") void warmLibra(libraOwner, { gpu: settings.tts.libraGpu ?? undefined }).catch((error) => console.warn("[opencode-to-speech] Libra:", error.message))
      void warmSelectedStt(settings.stt).catch((error) => console.warn("[opencode-to-speech] STT:", error.message))
    }
    const option = (name: string): string => {
      const value = ctx.options[name]
      return typeof value === "string" ? value : ""
    }

    const effectiveKey = async (settings: VoiceSettings, provider: "openrouter" | "groq"): Promise<string> => {
      const field = provider === "openrouter" ? settings.stt.openrouterApiKey : settings.stt.groqApiKey
      if (field) return field
      const env = provider === "openrouter" ? "OPENROUTER_API_KEY" : "GROQ_API_KEY"
      return process.env[env] || option(`${provider}ApiKey`)
    }

    const forGui = async (settings: VoiceSettings): Promise<VoiceSettings> => {
      const [openrouterKey, groqKey] = await Promise.all([
        effectiveKey(settings, "openrouter"),
        effectiveKey(settings, "groq"),
      ])
      return {
        ...settings,
        stt: {
          ...settings.stt,
          openrouterApiKey: maskKey(openrouterKey),
          groqApiKey: maskKey(groqKey),
          hasOpenrouterKey: Boolean(openrouterKey),
          hasGroqKey: Boolean(groqKey),
        },
      }
    }

    // The GUI receives one continuous audio through an authenticated loopback URL.
    // Buffered synthesis returns a complete WAV; Libra retains its worker for reuse.
    interface SpeechStream {
      text: string
      settings: TtsSettings
      abort: AbortController
      started: boolean
      format?: "wav"
      finished: Promise<void>
      finish: () => void
      timer: ReturnType<typeof setTimeout>
    }
    const streams = new Map<string, SpeechStream>()
    const token = randomUUID()
    let port = 0
    let conversationToken = ""
    let conversationSpeech: { abort: AbortController; done: Promise<void> } | null = null

    function conversationAuthorized(value: string | null): boolean {
      if (!conversationToken || typeof value !== "string") return false
      const provided = Buffer.from(value)
      const expected = Buffer.from(conversationToken)
      return provided.length === expected.length && timingSafeEqual(provided, expected)
    }

    async function handleConversationTts(request: any, response: any): Promise<void> {
      let payload: any
      try {
        payload = await readRequestJson(request, CONVERSATION_TTS_LIMIT)
      } catch (error: any) {
        sendJson(response, error?.status || 400, { error: error?.message || "Requisição inválida." })
        return
      }
      const text = typeof payload?.text === "string" ? payload.text : ""
      const settings = await loadSettings(ctx)
      if (!settings.enabled || settings.tts.engine !== "libra") {
        sendJson(response, 503, { error: "O plugin de voz está desativado." })
        return
      }
      // Persisted TTS settings are authoritative, not a language inferred by
      // the microphone worker or supplied in an older conversation request.
      const language = settings.tts.libraLanguage
      const tts: TtsSettings = { ...settings.tts }
      const prepared = cleanForSpeech(text, language)
      const hasSpeech = /[\p{L}\p{N}]/u.test(prepared)

      const previous = conversationSpeech
      if (previous) {
        previous.abort.abort(new Error("Fala substituída."))
        await previous.done.catch(() => undefined)
      }
      if (!hasSpeech) {
        response.writeHead(200, {
          "Content-Type": "application/x-libra-pcm",
          "Cache-Control": "no-store",
        })
        response.end(Buffer.alloc(4))
        return
      }

      const abort = new AbortController()
      let finish!: () => void
      const done = new Promise<void>((resolve) => { finish = resolve })
      const active = { abort, done }
      conversationSpeech = active
      let closed = false
      response.on("close", () => {
        closed = true
        abort.abort(new Error("Conexão de fala encerrada."))
      })
      response.writeHead(200, {
        "Content-Type": "application/x-libra-pcm",
        "Cache-Control": "no-store",
      })
      try {
        await streamPreparedSpeech(
          prepared,
          tts,
          (chunk) => {
            if (!closed) response.write(chunk)
          },
          abort.signal,
          undefined,
          true,
        )
        if (!closed) response.end()
      } catch {
        if (!closed) response.destroy()
      } finally {
        if (conversationSpeech === active) conversationSpeech = null
        finish()
      }
    }

    async function handleConversationStt(request: any, response: any): Promise<void> {
      let payload: any
      try {
        payload = await readRequestJson(request, CONVERSATION_STT_LIMIT)
      } catch (error: any) {
        sendJson(response, error?.status || 400, { error: error?.message || "Requisição inválida." })
        return
      }
      const audioBase64 = typeof payload?.audioBase64 === "string" ? payload.audioBase64 : ""
      const language = typeof payload?.language === "string" && payload.language.trim() ? payload.language.trim() : "auto"
      const settings = await loadSettings(ctx)
      if (!settings.enabled) {
        sendJson(response, 503, { error: "O plugin de voz está desativado." })
        return
      }
      if (!audioBase64) {
        sendJson(response, 400, { error: "Áudio ausente." })
        return
      }
      const audio = Buffer.from(audioBase64, "base64")
      if (!audio.length) {
        sendJson(response, 400, { error: "Áudio vazio." })
        return
      }
      const abort = new AbortController()
      request.on?.("aborted", () => abort.abort(new Error("Requisição de transcrição encerrada.")))
      response.on("close", () => {
        if (!response.writableEnded) abort.abort(new Error("Conexão de transcrição encerrada."))
      })
      try {
        const transcript = await transcribeWhisperDetailed(
          audio,
          { ...settings.stt, provider: "whisper", language },
          abort.signal,
        )
        sendJson(response, 200, transcript)
      } catch (error: any) {
        sendJson(response, 502, { error: error instanceof Error ? error.message : String(error) })
      }
    }

    const server = createServer((request, response) => {
      void (async () => {
        try {
          const url = new URL(request.url ?? "/", "http://127.0.0.1")
          if (url.pathname === "/conversation/tts" || url.pathname === "/conversation/stt") {
            if (request.method !== "POST") {
              response.writeHead(405, { Allow: "POST" })
              response.end()
              return
            }
            if (!conversationAuthorized(url.searchParams.get("token"))) {
              response.writeHead(403)
              response.end()
              return
            }
            if (url.pathname === "/conversation/tts") await handleConversationTts(request, response)
            else await handleConversationStt(request, response)
            return
          }
          if (url.pathname !== "/voice") {
            response.writeHead(404)
            response.end()
            return
          }
          if (url.searchParams.get("token") !== token) {
            response.writeHead(403)
            response.end()
            return
          }
          const id = url.searchParams.get("id") ?? ""
          const entry = streams.get(id)
          if (!entry || entry.started) {
            response.writeHead(404)
            response.end()
            return
          }
          entry.started = true
          clearTimeout(entry.timer)
          response.writeHead(200, {
            "Content-Type": entry.format === "wav" ? "audio/wav" : entry.settings.engine === "libra" ? "application/x-libra-pcm" : ttsMimeType(entry.settings),
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
          })
          let closed = false
          response.on("close", () => {
            closed = true
            entry.abort.abort()
          })
          try {
            await streamPreparedSpeech(
              entry.text,
              entry.settings,
              (chunk) => {
                if (!closed) response.write(chunk)
              },
              entry.abort.signal,
              entry.format,
            )
            if (!closed) response.end()
          } catch {
            if (!closed) response.destroy()
          } finally {
            streams.delete(id)
            entry.finish()
          }
        } catch {
          try {
            response.destroy()
          } catch {
            // already gone
          }
        }
      })()
    })

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject)
        server.listen(0, "127.0.0.1", () => resolve())
      })
      const address = server.address()
      port = typeof address === "object" && address ? address.port : 0
    } catch {
      port = 0
    }

    let rpcRegistration: any = null
    rpcRegistration = await ctx.rpc.register(Voice, {
      voiceHistoryLoad: async (input) => {
        // Legacy plugin-storage archive, read only when a session has no
        // timeline voice messages yet so the GUI can migrate it once.
        const { server, sessionID } = input as { server: string; sessionID: string }
        return { entries: await voiceHistory.load(server, sessionID) }
      },
      captureRuntime: async (input) => captureRuntime((input as { engine?: string }).engine, (await loadSettings(ctx)).stt),
      playbackRuntime: async () => ({
        platform: process.platform,
        program: join(homedir(), ".local/share/opencode/voice-models/libra-tts/.venv/bin/python"),
        script: fileURLToPath(new URL(
          process.platform === "linux" ? "../tools/libra-local/play-linux.py" : "../tools/libra-local/play-stream.py",
          import.meta.url,
        )),
      }),
      conversationRuntime: async (input, call) => {
        const settings = await loadSettings(ctx)
        if (!settings.enabled) {
          const message = "O plugin de voz está desativado."
          return call.error("provider_error", message, { message })
        }
        if (!port) {
          const message = "O servidor local de áudio da conversa não iniciou."
          return call.error("provider_error", message, { message })
        }
        const program = join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")
        if (!existsSync(program)) {
          const message = "Instale o Nemotron em STT para preparar a conversa por voz."
          return call.error("provider_error", message, { message })
        }
        const nemotron = (input as any)?.nemotron
        const nemotronHost = nemotron && typeof nemotron.host === "string" && nemotron.host ? nemotron.host : "127.0.0.1"
        const nemotronPort = nemotron && Number.isInteger(nemotron.port) ? nemotron.port : 0
        const nemotronToken = nemotron && typeof nemotron.token === "string" ? nemotron.token : ""
        if (!nemotronPort || !nemotronToken) {
          const message = "O serviço do Nemotron residente não está disponível para a conversa por voz."
          return call.error("provider_error", message, { message })
        }
        const worker = fileURLToPath(new URL("../tools/conversation/worker.py", import.meta.url))
        const previous = conversationSpeech
        if (previous) {
          previous.abort.abort(new Error("Conversa reiniciada."))
          // The shared Libra queue owns draining cancelled synthesis. Starting
          // the microphone must not wait for that drain (which may be slow).
        }
        conversationToken = randomUUID()
        const language = settings.tts.libraLanguage
        // Match the STT panel: Nemotron uses automatic detection. Other
        // providers expose their saved language; never borrow the TTS one.
        const sttLanguage = settings.stt.provider === "nemotron" ? "auto" : settings.stt.language || "auto"
        const args = [
          worker,
          "--voice", settings.tts.voice,
          "--style", settings.tts.libraStyle || "",
          "--lang", language,
          "--stt-lang", sttLanguage,
          "--temperature", String(settings.tts.libraTemperature),
          "--gap", String(settings.tts.libraGap),
          "--volume", String(Math.max(0, Math.min(1, settings.tts.volume / 100))),
        ]
        if (settings.tts.libraPace) args.push("--pace", settings.tts.libraPace)
        const baseUrl = `http://127.0.0.1:${port}`
        const vadModel = join(homedir(), ".local/share/opencode/voice-models/nemotron/silero_vad.onnx")
        if (!existsSync(vadModel)) {
          const message = "O VAD Silero da conversa por voz está ausente. Atualize o Nemotron pelo setup para usar o modo ao vivo (o ditado normal não precisa de VAD)."
          return call.error("provider_error", message, { message })
        }
        const env: Record<string, string> = {
          PYTHONUNBUFFERED: "1",
          VOICE_TTS_URL: baseUrl,
          VOICE_CONVERSATION_TOKEN: conversationToken,
          VOICE_NEMOTRON_RPC: JSON.stringify({ host: nemotronHost, port: nemotronPort, token: nemotronToken }),
          VOICE_VAD_MODEL: vadModel,
        }
        return { program, args, env }
      },
      conversationEnded: async (input) => {
        const endedToken = (input as { token?: string }).token
        if (endedToken && endedToken !== conversationToken) return {}
        conversationToken = ""
        const speech = conversationSpeech
        if (speech) {
          speech.abort.abort(new Error("Conversa encerrada."))
        }
        return {}
      },
      streamController: async (input, call) => {
        const { requestID, prompt, model } = input as any
        const system = typeof (input as any).system === "string" ? (input as any).system : undefined
        const user = typeof (input as any).user === "string" ? (input as any).user : prompt
        const abort = new AbortController()
        const onAbort = () => abort.abort()
        if (call?.signal?.aborted) abort.abort()
        else call?.signal?.addEventListener?.("abort", onAbort, { once: true })
        const timer = setTimeout(() => abort.abort(new Error("Tempo esgotado.")), 25_000)
        try {
          const { provider, model: modelInfo } = await resolveControllerProvider(ctx, model.providerID, model.id)
          const pkg = modelInfo?.package || provider?.package
          if (!packageSupportsChatStream(pkg)) {
            const message = "Este provedor não suporta streaming compatível com o controlador."
            return call.error("unsupported", message, { message })
          }
          const baseURL = controllerBaseUrl(model.providerID, provider, modelInfo)
          if (!baseURL) {
            const message = "O provedor do controlador não informou uma URL compatível com streaming."
            return call.error("unsupported", message, { message })
          }
          const url = baseURL.endsWith("/chat/completions") ? baseURL : `${baseURL}/chat/completions`
          const headers: Record<string, string> = {
            ...(provider?.headers || {}),
            ...(modelInfo?.headers || {}),
          }
          const body: Record<string, unknown> = {
            ...(provider?.body || {}),
            ...(modelInfo?.body || {}),
          }
          const variant = typeof model.variant === "string" ? model.variant : ""
          const variants = Array.isArray(modelInfo?.variants) ? modelInfo.variants : []
          const selected = variants.find((item: any) => item?.id === variant)
          const effort = selected?.settings?.reasoningEffort ?? selected?.settings?.reasoning?.effort
          if (typeof effort === "string" && effort && body.reasoning_effort === undefined) body.reasoning_effort = effort
          const text = await streamChatCompletions(
            {
              url,
              apiKey: controllerApiKey(model.providerID, provider, modelInfo),
              headers,
              body,
              signal: abort.signal,
              system,
            },
            model.id,
            user,
            async (delta) => {
              if (!rpcRegistration?.events?.emit) return
              await rpcRegistration.events.emit("controllerDelta", { requestID, delta })
            },
          )
          return { text }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("provider_error", message, { message })
        } finally {
          clearTimeout(timer)
          call?.signal?.removeEventListener?.("abort", onAbort)
        }
      },
      assistantTurn: async (input) => {
        const { sessionID, messageID } = input as { sessionID: string; messageID: string }
        const messages = await ctx.session.context({ sessionID })
        const turnID = assistantTurnID(messages, messageID)
        return { messageID: turnID ?? messageID, resolved: !!turnID }
      },
      assistantText: async (input, call) => {
        const { sessionID, partID } = input as { sessionID: string; partID: string }
        const messages = await ctx.session.context({ sessionID })
        const found = selectedAssistantText(messages, partID)
        if (!found) return call.error("not_found", "Esta resposta não está disponível para leitura.", { partID })
        return found
      },
      getSettings: async () => forGui(await loadSettings(ctx)),
      localSetupStatus: async () => setupStatus(),
      localModelInstallStatus: async () => modelInstaller.snapshot(),
      localModelInstall: async (input, call) => {
        try { return modelInstaller.start((input as { component: string }).component) }
        catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("install_error", message, { message })
        }
      },
      localModelInstallCancel: async () => modelInstaller.cancel(),

      setSettings: async (input) => {
        const incoming = normalizeSettings(input)
        const current = await loadSettings(ctx)
        // A masked value is the untouched "saved" marker: keep the stored key.
        // An empty string clears it; anything else replaces it.
        const openrouterApiKey = isMaskedKey(incoming.stt.openrouterApiKey)
          ? current.stt.openrouterApiKey
          : incoming.stt.openrouterApiKey
        const groqApiKey = isMaskedKey(incoming.stt.groqApiKey)
          ? current.stt.groqApiKey
          : incoming.stt.groqApiKey
        const next = {
          ...incoming,
          stt: { ...incoming.stt, openrouterApiKey, groqApiKey },
        }
        await saveSettings(ctx, next)
        const currentWhisperGpu = current.stt.whisperGpu ?? null
        const nextWhisperGpu = next.stt.whisperGpu ?? null
        if (current.stt.provider === "whisper" && (next.stt.provider !== "whisper" || currentWhisperGpu !== nextWhisperGpu)) await stopRecordedStt()
        if (!next.enabled) {
          conversationToken = ""
          const speech = conversationSpeech
          if (speech) {
            speech.abort.abort(new Error("Conversa encerrada."))
            await speech.done.catch(() => undefined)
          }
          for (const entry of streams.values()) {
            clearTimeout(entry.timer)
            entry.abort.abort()
            if (!entry.started) entry.finish()
          }
          streams.clear()
        }
        await Promise.all([
          !next.enabled ? stopRecordedStt() : undefined,
          !next.enabled ? stopLibra() : undefined,
        ])
        warmLocalModels(await loadSettings(ctx))
        return {}
      },

      listVoices: async () => {
        const settings = await loadSettings(ctx)
        if (settings.tts.engine === "libra") return { voices: LIBRA_VOICES.map((voice) => ({ shortName: voice, name: `${voice} · Libra TTS local`, gender: ["nina", "sofia", "aliya", "maya"].includes(voice) ? "Female" : "Male", locale: settings.tts.libraLanguage })) }
      },

      listGpus: async () => ({
        gpus: (await detectGpus()).map(({ index, name, memoryMb }) => ({ index, name, ...(memoryMb === undefined ? {} : { memoryMb }) })),
      }),

      listModels: async (input) => {
        const provider = (input as { provider?: string }).provider ?? "openrouter"
        if (provider === "whisper") return { models: [{ id: "whisper-large-v3-turbo-q5_0", name: "Whisper Large V3 Turbo Q5 local" }] }
        if (provider === "nemotron") return { models: [{ id: "nemotron-3.5-asr-streaming-0.6b-int8", name: "Nemotron 3.5 ASR Streaming 0.6B INT8" }] }
        if (provider === "groq") return { models: GROQ_MODELS }
        if (provider === "local") {
          const settings = await loadSettings(ctx)
          return { models: await listLocalModels(settings.stt.localBaseUrl) }
        }
        return { models: await listOpenRouterModels() }
      },

      transcribe: async (input, call) => {
        if (!(await loadSettings(ctx)).enabled) return call.error("provider_error", "O plugin de voz está desativado.", { message: "O plugin de voz está desativado." })
        const { audioBase64 } = input as { audioBase64: string }
        const settings = await loadSettings(ctx)
        try {
          if (settings.stt.provider === "nemotron") {
            return call.error("provider_error", "Nemotron usa captura em streaming no aplicativo, não transcrição de arquivo.", { message: "Selecione o microfone de ditado ao vivo para usar Nemotron." })
          }
          const key =
            settings.stt.provider === "local" || settings.stt.provider === "whisper"
              ? ""
              : await effectiveKey(settings, settings.stt.provider)
          const text = await transcribeRecordedAudio(Buffer.from(audioBase64, "base64"), settings.stt, key, call.signal)
          return { text }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("provider_error", message, { message })
        }
      },

      speak: async (input, call) => {
        if (!(await loadSettings(ctx)).enabled) return call.error("provider_error", "O plugin de voz está desativado.", { message: "O plugin de voz está desativado." })
        const { text } = input as { text: string }
        const settings = await loadSettings(ctx)
        try {
          const audio = await synthesize(text, settings.tts, call.signal)
          return {
            audioBase64: audio.toString("base64"),
            voice: settings.tts.voice,
            mimeType: ttsMimeType(settings.tts),
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("provider_error", message, { message })
        }
      },

      speakPlan: async (input, call) => {
        const settings = await loadSettings(ctx)
        if (!settings.enabled) return call.error("provider_error", "O plugin de voz está desativado.", { message: "O plugin de voz está desativado." })
        const { text } = input as { text: string }
        try {
          const chunks = splitForSpeech(text, 320, settings.tts.libraLanguage)
          if (!chunks.length) throw new Error("Nothing to read aloud")
          return { chunks }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("provider_error", message, { message })
        }
      },

      speakChunk: async (input, call) => {
        if (!(await loadSettings(ctx)).enabled) return call.error("provider_error", "O plugin de voz está desativado.", { message: "O plugin de voz está desativado." })
        const { text } = input as { text: string }
        const settings = await loadSettings(ctx)
        const key = `${JSON.stringify(settings.tts)}|${text}`
        const cached = cacheGet(key)
        const mimeType = ttsMimeType(settings.tts)
        if (cached) return { audioBase64: cached.toString("base64"), mimeType }
        try {
          const audio = await synthesize(text, settings.tts, call.signal)
          cacheSet(key, audio)
          return { audioBase64: audio.toString("base64"), mimeType }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return call.error("provider_error", message, { message })
        }
      },

      speakPrepare: async (input, call) => {
        if (!(await loadSettings(ctx)).enabled) return call.error("provider_error", "O plugin de voz está desativado.", { message: "O plugin de voz está desativado." })
        const { text, format } = input as { text: string; format?: "wav" }
        if (!port) {
          const message = "The local audio stream server could not start; falling back to a buffered file"
          return call.error("provider_error", message, { message })
        }
        const settings = await loadSettings(ctx)
        const prepared = cleanForSpeech(text, settings.tts.libraLanguage)
        if (!/[\p{L}\p{N}]/u.test(prepared)) return { id: "", url: "", empty: true }
        const id = randomUUID()
        let finish!: () => void
        const finished = new Promise<void>((resolve) => { finish = resolve })
        const entry: SpeechStream = {
          text: prepared,
          settings: settings.tts,
          abort: new AbortController(),
          started: false,
          format,
          finished,
          finish,
          timer: setTimeout(() => {
            streams.delete(id)
            entry.abort.abort()
            entry.finish()
          }, 60_000),
        }
        streams.set(id, entry)
        return { id, url: `http://127.0.0.1:${port}/voice?id=${id}&token=${token}` }
      },

      speakCancel: async (input) => {
        const { id } = input as { id: string }
        const entry = streams.get(id)
        if (entry) {
          clearTimeout(entry.timer)
          entry.abort.abort()
          streams.delete(id)
          if (!entry.started) entry.finish()
          // A queued successor must not race a model process that is still exiting.
          await entry.finished
        }
        return {}
      },

      lastAssistantText: async (input, call) => {
        const { sessionID } = input as { sessionID: string }
        try {
          const messages = await ctx.session.context({ sessionID })
          const found = lastAssistantText(messages)
          if (!found) return call.error("not_found", "No assistant message yet", { sessionID })
          return found
        } catch {
          return call.error("not_found", "No assistant message yet", { sessionID })
        }
      },

      debugLog: async (input) => {
        try {
          const { message } = input as { message: string }
          const logDir = join(homedir(), ".local/share/opencode/log")
          mkdirSync(logDir, { recursive: true })
          appendFileSync(
            join(logDir, "voice-player.log"),
            `${new Date().toISOString()} ${message}\n`,
            "utf8",
          )
        } catch {
          // logging must never break audio
        }
        return { ok: true }
      },
    })

    warmLocalModels(await loadSettings(ctx))
    return async () => {
      modelInstaller.dispose()
      await ttsGuidanceHook.dispose()
      for (const hook of voiceContextHooks) await hook.dispose()
      conversationToken = ""
      const speech = conversationSpeech
      if (speech) {
        speech.abort.abort(new Error("Plugin encerrado."))
        await speech.done.catch(() => undefined)
      }
      void stopRecordedStt()
      void releaseLibra(libraOwner)
      server.close()
      for (const entry of streams.values()) {
        clearTimeout(entry.timer)
        entry.abort.abort()
        if (!entry.started) entry.finish()
      }
      streams.clear()
      // `close()` waits for open responses; a reload must cut them so the
      // client's reader ends instead of leaving the read button stuck.
      server.closeAllConnections?.()
    }
  },
})
