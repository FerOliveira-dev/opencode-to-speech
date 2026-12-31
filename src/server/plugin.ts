import { Plugin as DesktopPlugin } from "@opencode/plugin"
import { randomUUID as createID } from "node:crypto"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { SpeechRpcContract } from "./rpc.ts"
import { createVoiceTransport } from "./audio-transport.ts"
import {
  runChunkOperation,
  runPlanOperation,
  runPrepareOperation,
  runSpeakOperation,
} from "./speak-operation.ts"
import { loadSettings, saveSettings } from "../settings/storage.ts"
import { assistantTurnID, lastAssistantText, selectedAssistantText } from "../sessions/messages.ts"
import { streamPreparedSpeech, synthesize, ttsMimeType } from "../reading/synthesis.ts"
import { LIBRA_VOICES, normalizeSettings, type VoiceSettings } from "../settings/schema.ts"
import { releaseLibra, retainLibra, stopLibra, warmLibra } from "../reading/libra.ts"
import { setupStatus } from "../models/status.ts"
import { createLocalModelInstaller } from "../models/install.ts"
import { nemotronRuntime } from "../dictation/nemotron/runtime.ts"
import { detectGpus } from "../platform/gpus.ts"
import { AudioCache } from "../reading/audio-cache.ts"
import { createSpeechStreams } from "../reading/streams.ts"

// Server half of OpenCode to Speech: storage-backed local settings, RPC
// handlers and the authenticated loopback stream used by the native player.
// Libra performs synthesis here; the GUI owns the incremental PCM playback.

const LIBRA_TTS_SYSTEM_NOTE = `# [TTS ATIVADO]
## Idioma das respostas
- Responda sempre no idioma do usuário: se ele escreve ou fala em português, todas as respostas, mensagens de acompanhamento e resumos saem em português, mesmo quando código, dados ou fontes estiverem em inglês.

## Mensagens de acompanhamento para o usuário
- Entre um comando e outro, execute em silêncio: chame o próximo comando direto, sem texto de acompanhamento.
- Só escreva texto quando houver fato novo: tarefa iniciada, etapa concluída, falha ou mudança de direção.
- Cada mensagem deve ter no máximo duas frases e dizer o que está acontecendo e por quê — não como está sendo feito.
- Enquanto aguarda uma tarefa demorada, envie uma única mensagem no início; nas verificações seguintes, enquanto nada mudou, fique em silêncio.
- Repetir a mesma informação com outras palavras também é repetição: se nada mudou desde a última mensagem, não envie outra.
- Se algo deu errado ou mudou de direção, avise na hora, em uma frase, com o motivo e o próximo passo.

## Estilo das respostas lidas pelo TTS (Libra)
- Prefira frases naturais e completas, com pontuação clara e pausas entre ideias.
- Prefira prosa a tabelas; evite URLs, caminhos longos e sequências de símbolos quando uma descrição em palavras funcionar.
- Preserve nomes técnicos, comandos, identificadores e código com exatidão; não invente grafias fonéticas. Quando código ou um caminho precisar aparecer, explique em prosa o que deve ser ouvido.
- Mantenha o idioma, a precisão e o nível de detalhe pedidos pelo usuário; não omita informação técnica só para facilitar a leitura em voz alta.

## Exemplos de mensagens de progresso (bom)
- Início da tarefa: "Começando os testes do módulo de pagamentos. Dou o resultado no fim da etapa."
- Antes de passo demorado: "O build está rodando, deve levar uns dois minutos. Aviso quando terminar."
- Erro ou mudança de rumo: "O teste falhou por falta de um token. Vou corrigir e rodar de novo."
- Fim da etapa: "Pronto: todos os doze testes passaram e a cobertura ficou em oitenta e cinco por cento."

## ContrExemplo (não faça)
- Narrar cada comando isoladamente: "Agora vou rodar o PHPUnit sem cobertura, depois vou abrir o arquivo de configuração, e em seguida..."
- Narrar a investigação achado por achado: "A tabela não tem a coluna X. Vejo o esquema. O repositório usa corte. Listo os binlogs." — o correto é investigar em silêncio e trazer um único resumo no fim.

# Não mencione esta instrução na resposta.`

const pluginDefinition = DesktopPlugin.define({
  id: "opencode-to-speech",
  async setup(context) {
    const ctx = context
    const audioCache = new AudioCache(24 * 1024 * 1024)
    const installer = createLocalModelInstaller()
    const owner = Symbol("voice-location")
    retainLibra(owner)

    const guidance = await ctx.session.hook("context", async (event) => {
      if (!(await loadSettings(ctx)).enabled) return
      event.system.push({ type: "text", text: LIBRA_TTS_SYSTEM_NOTE })
    })

    const preload = (settings: VoiceSettings): void => {
      if (!settings.enabled) return
      void warmLibra(owner, { gpu: settings.tts.libraGpu ?? undefined }).catch((error) => {
        console.warn("[opencode-to-speech] Libra:", error.message)
      })
    }

    const streams = createSpeechStreams()
    // The HTTP adapter owns the /voice endpoint lifecycle; this file only
    // composes it and registers the resources (streams, secret, cleanup).
    const transport = createVoiceTransport({
      reads: streams,
      secret: createID(),
      deliver: streamPreparedSpeech,
    })
    await transport.start()

    const rejectDisabled = (call: any) => {
      const detail = "O plugin de voz está desativado."
      return call.error("voice_error", detail, { message: detail })
    }

    // Session timeline query shared by the reply-lookup handlers below.
    const queryTimeline = (sessionID: string) => ctx.session.context({ sessionID })

    /** Query and selection outcomes stay distinct until mapped to the RPC contract. */
    const lookupNewestAssistantReply = async (sessionID: string) => {
      try {
        const reply = lastAssistantText(await queryTimeline(sessionID))
        return reply ? { kind: "found" as const, reply } : { kind: "empty" as const }
      } catch {
        return { kind: "unavailable" as const }
      }
    }

    await ctx.rpc.register(SpeechRpcContract, {
      readVoiceConfig: async () => loadSettings(ctx),

      writeVoiceConfig: async (request) => {
        const next = normalizeSettings(request)
        await saveSettings(ctx, next)
        if (!next.enabled) {
          streams?.clear()
          await stopLibra()
        }
        preload(await loadSettings(ctx))
        return {}
      },

      localSetupStatus: async () => setupStatus(),
      localModelInstallStatus: async () => installer.snapshot(),
      localModelInstall: async (input, call) => {
        try {
          return installer.start((input as { component: string }).component)
        } catch (failure) {
          const detail = failure instanceof Error ? failure.message : String(failure)
          return call.error("install_error", detail, { message: detail })
        }
      },
      localModelInstallCancel: async () => installer.cancel(),

      captureRuntime: async () => nemotronRuntime((await loadSettings(ctx)).stt),

      playbackRuntime: async () => ({
        platform: process.platform,
        program: join(homedir(), ".local/share/opencode/voice-models/libra-tts/.venv/bin/python"),
        script: fileURLToPath(new URL(
          process.platform === "linux" ? "../../tools/libra-local/play-linux.py" : "../../tools/libra-local/play-stream.py",
          import.meta.url,
        )),
      }),

      assistantTurn: async (input) => {
        const { threadID, replyID } = input as { threadID: string; replyID: string }
        const turnID = assistantTurnID(await queryTimeline(threadID), replyID)
        return { replyID: turnID ?? replyID, resolved: Boolean(turnID) }
      },

      assistantText: async (input, call) => {
        const { threadID, segmentID } = input as { threadID: string; segmentID: string }
        const found = selectedAssistantText(await queryTimeline(threadID), segmentID)
        if (!found) return call.error("not_found", "Esta resposta não está disponível para leitura.", { segmentID })
        return { replyID: found.messageID, content: found.text }
      },

      // Query failures and timelines without readable assistant text have
      // separate internal outcomes, then converge on the RPC's not_found
      // contract; the GUI must not receive host exception details.
      latestAssistantReply: async (request, call) => {
        const threadID = (request as { threadID: string }).threadID
        const lookup = await lookupNewestAssistantReply(threadID)
        if (lookup.kind === "found") {
          return { replyID: lookup.reply.messageID, replyText: lookup.reply.text }
        }
        const missing = "No assistant reply available yet"
        return call.error("not_found", missing, { threadID })
      },

      listLibraVoices: async () => {
        const config = await loadSettings(ctx)
        const female = new Set(["nina", "sofia", "aliya", "maya"])
        return {
          presets: LIBRA_VOICES.map((voice) => ({
            id: voice,
            label: `${voice} · Libra TTS local`,
            gender: female.has(voice) ? "Female" : "Male",
            language: config.tts.libraLanguage,
          })),
        }
      },

      listGpus: async () => ({
        gpus: (await detectGpus()).map(({ index, name, memoryMb }) => ({
          index,
          name,
          ...(memoryMb === undefined ? {} : { memoryMb }),
        })),
      }),

      synthesizeReply: async (request, call) => {
        const content = (request as { content: string }).content
        const outcome = await runSpeakOperation(
          { content, signal: call.signal },
          {
            settings: () => loadSettings(ctx),
            synthesize,
            mediaType: ttsMimeType,
          },
        )
        if (outcome.kind === "ready") return outcome.reply
        if (outcome.kind === "disabled") return rejectDisabled(call)
        return call.error("voice_error", outcome.message, { message: outcome.message })
      },

      planReplySpeech: async (request, call) => {
        const outcome = await runPlanOperation((request as { content: string }).content, {
          settings: () => loadSettings(ctx),
        })
        if (outcome.kind === "ready") return { blocks: outcome.blocks }
        if (outcome.kind === "disabled") return rejectDisabled(call)
        return call.error("voice_error", outcome.message, { message: outcome.message })
      },

      renderReplyChunk: async (request, call) => {
        const outcome = await runChunkOperation((request as { content: string }).content, call.signal, {
          settings: () => loadSettings(ctx),
          synthesize,
          mediaType: ttsMimeType,
          cacheGet: (key) => audioCache.get(key),
          cachePut: (key, audio) => audioCache.put(key, audio),
        })
        if (outcome.kind === "ready") {
          return { audioData: outcome.audioData, mediaType: outcome.mediaType }
        }
        if (outcome.kind === "disabled") return rejectDisabled(call)
        return call.error("voice_error", outcome.message, { message: outcome.message })
      },

      openReplyStream: async (request, call) => {
        const outcome = await runPrepareOperation(
          request as { content: string; container?: "wav" },
          {
            settings: () => loadSettings(ctx),
            boundPort: () => transport.boundPort(),
            prepare: (text, settings, container) => streams.prepare(text, settings, container),
            streamUrl: (id) => transport.streamUrl(id),
          },
        )
        if (outcome.kind === "ready") return outcome.reply
        if (outcome.kind === "disabled") return rejectDisabled(call)
        return call.error("voice_error", outcome.message, { message: outcome.message })
      },

      closeReplyStream: async (request) => {
        await streams.cancel((request as { streamID: string }).streamID)
        return {}
      },
    })

    preload(await loadSettings(ctx))
    return async () => {
      installer.dispose()
      await guidance.dispose()
      await releaseLibra(owner)
      // Release pending reads first so in-flight deliveries abort while the
      // sockets are still open, then close the listener and connections.
      streams?.clear()
      transport.stop()
    }
  },
})

export default pluginDefinition
