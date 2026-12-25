import { Plugin } from "@opencode/plugin"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { appendFileSync, mkdirSync } from "node:fs"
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
import { setupStatus } from "./local-setup"
import { captureRuntime } from "./capture-runtime"
import { createLocalModelInstaller } from "./local-model-install"
import { detectGpus } from "./gpus"

// Server part: storage-backed settings, the RPC implementations, and the
// session lookup used by the GUI to read a reply aloud. All audio work
// (transcription requests and local Libra synthesis) happens here; the window
// records and supervises the local incremental PCM output helper.

// Saved API keys live in plugin storage (typed into the settings page).
// Resolution order: storage -> environment -> plugin options.

const LIBRA_TTS_SYSTEM_NOTE = `# [TTS ATIVADO]## Antes de começar a executar comandos ou investigar:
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

export default Plugin.define({
  id: "opencode-to-speech",
  async setup(ctx) {
    const modelInstaller = createLocalModelInstaller()
    const libraOwner = Symbol("voice-location")
    retainLibra(libraOwner)
    const ttsGuidanceHook = await ctx.session.hook("context", async (event) => {
      if (!(await loadSettings(ctx)).enabled) return
      event.system.push({ type: "text", text: LIBRA_TTS_SYSTEM_NOTE })
    })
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

    const server = createServer((request, response) => {
      void (async () => {
        try {
          const url = new URL(request.url ?? "/", "http://127.0.0.1")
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

    await ctx.rpc.register(Voice, {
      captureRuntime: async (input) => captureRuntime((input as { engine?: string }).engine, (await loadSettings(ctx)).stt),
      playbackRuntime: async () => ({
        platform: process.platform,
        program: join(homedir(), ".local/share/opencode/voice-models/libra-tts/.venv/bin/python"),
        script: fileURLToPath(new URL(
          process.platform === "linux" ? "../tools/libra-local/play-linux.py" : "../tools/libra-local/play-stream.py",
          import.meta.url,
        )),
      }),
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
