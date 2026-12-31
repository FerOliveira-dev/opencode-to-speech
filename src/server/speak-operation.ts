import type { VoiceSettings } from "../settings/schema.ts"
import { cleanForSpeech, splitForSpeech } from "../reading/synthesis.ts"

export interface SpeakRequest {
  content: string; signal: AbortSignal
}

export interface SpeakReply {
  audioData: string
  voiceId: string
  mediaType: string
}

export type SpeakOutcome =
  | { kind: "ready"; reply: SpeakReply }
  | { kind: "disabled" }
  | { kind: "failed"; message: string }

export interface SpeakEffects {
  settings(): Promise<VoiceSettings>
  synthesize(content: string, settings: VoiceSettings["tts"], signal: AbortSignal): Promise<Buffer>
  mediaType(settings: VoiceSettings["tts"]): string
}

export type PlanOutcome =
  | { kind: "ready"; blocks: string[] }
  | { kind: "disabled" }
  | { kind: "failed"; message: string }

export interface PlanEffects {
  settings(): Promise<VoiceSettings>
}

export interface ChunkEffects {
  settings(): Promise<VoiceSettings>
  synthesize(content: string, settings: VoiceSettings["tts"], signal: AbortSignal): Promise<Buffer>
  mediaType(settings: VoiceSettings["tts"]): string
  cacheGet(key: string): Buffer | undefined
  cachePut(key: string, audio: Buffer): void
}

export type ChunkOutcome =
  | { kind: "ready"; audioData: string; mediaType: string }
  | { kind: "disabled" }
  | { kind: "failed"; message: string }

export interface PrepareEffects {
  settings(): Promise<VoiceSettings>
  boundPort(): number
  prepare(content: string, settings: VoiceSettings["tts"], container?: "wav"): { id: string }
  streamUrl(id: string): string
}

export type PrepareOutcome =
  | { kind: "ready"; reply: { streamID: string; streamURL: string; empty?: boolean } }
  | { kind: "disabled" }
  | { kind: "failed"; message: string }

function describeFailure(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}

/**
 * Runs the buffered-read use case and returns a domain outcome, not an RPC
 * envelope. The caller owns transport errors; this operation owns settings,
 * enablement and audio generation as one transaction.
 */
export async function runSpeakOperation(
  request: SpeakRequest,
  effects: SpeakEffects,
): Promise<SpeakOutcome> {
  let settings: VoiceSettings
  try {
    settings = await effects.settings()
  } catch (reason) {
    return { kind: "failed", message: describeFailure(reason) }
  }

  if (!settings.enabled) return { kind: "disabled" }

  try {
    const audio = await effects.synthesize(request.content, settings.tts, request.signal)
    const encoded = audio.toString("base64")
    const tts = settings.tts
    return {
      kind: "ready",
      reply: {
        audioData: encoded,
        voiceId: tts.voice,
        mediaType: effects.mediaType(tts),
      },
    }
  } catch (reason) {
    return { kind: "failed", message: describeFailure(reason) }
  }
}

/** Plans the block list for incremental read-aloud. */
export async function runPlanOperation(content: string, effects: PlanEffects): Promise<PlanOutcome> {
  try {
    const settings = await effects.settings()
    if (settings.enabled === false) return { kind: "disabled" }
    const blocks = splitForSpeech(content, 320, settings.tts.libraLanguage)
    if (blocks.length === 0) return { kind: "failed", message: "Não há texto para ler." }
    return { kind: "ready", blocks }
  } catch (reason) {
    return { kind: "failed", message: describeFailure(reason) }
  }
}

/** Produces one audio block, consulting the byte-bounded cache first. */
export async function runChunkOperation(
  content: string,
  signal: AbortSignal,
  effects: ChunkEffects,
): Promise<ChunkOutcome> {
  try {
    const settings = await effects.settings()
    if (settings.enabled === false) return { kind: "disabled" }
    const mediaType = effects.mediaType(settings.tts)
    const cacheKey = `${JSON.stringify(settings.tts)}|${content}`
    const cached = effects.cacheGet(cacheKey)
    if (cached !== undefined) {
      return { kind: "ready", audioData: cached.toString("base64"), mediaType }
    }
    const audio = await effects.synthesize(content, settings.tts, signal)
    effects.cachePut(cacheKey, audio)
    return { kind: "ready", audioData: audio.toString("base64"), mediaType }
  } catch (reason) {
    return { kind: "failed", message: describeFailure(reason) }
  }
}

/** Prepares a streaming read and returns its URL when synthesis can start. */
export async function runPrepareOperation(
  input: { content: string; container?: "wav" },
  effects: PrepareEffects,
): Promise<PrepareOutcome> {
  try {
    const settings = await effects.settings()
    if (settings.enabled === false) return { kind: "disabled" }
    if (effects.boundPort() === 0) {
      return {
        kind: "failed",
        message: "O servidor local de áudio não pôde iniciar; use a leitura em blocos.",
      }
    }
    const prepared = cleanForSpeech(input.content, settings.tts.libraLanguage)
    if (!/[\p{L}\p{N}]/u.test(prepared)) {
      return { kind: "ready", reply: { streamID: "", streamURL: "", empty: true } }
    }
    const entry = effects.prepare(prepared, settings.tts, input.container)
    return { kind: "ready", reply: { streamID: entry.id, streamURL: effects.streamUrl(entry.id) } }
  } catch (reason) {
    return { kind: "failed", message: describeFailure(reason) }
  }
}
