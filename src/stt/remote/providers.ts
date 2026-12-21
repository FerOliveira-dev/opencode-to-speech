import type { SttSettings } from "../../settings"

// Speech-to-text through three providers:
// - OpenRouter: JSON body with base64 audio (`input_audio`)
// - Groq: OpenAI-compatible multipart, `prompt` works as-is
// - Local: any OpenAI-compatible server (faster-whisper-server, whisper.cpp…)

import { SttError } from "./http"
import { transcribeOpenRouter } from "./openrouter"
import { transcribeGroq } from "./groq"
import { transcribeLocalServer } from "./local-server"
export { SttError } from "./http"

export async function transcribeAudio(audio: Buffer, stt: SttSettings, apiKey: string, signal?: AbortSignal): Promise<string> {
  if (stt.provider === "nemotron") throw new SttError("Nemotron usa captura local em streaming no aplicativo.")
  if (stt.provider === "whisper") throw new SttError("O Whisper gerenciado usa o processo local do plugin.")
  if (!apiKey && stt.provider !== "local") {
    const env = stt.provider === "openrouter" ? "OPENROUTER_API_KEY" : "GROQ_API_KEY"
    throw new SttError(
      `${stt.provider} API key is missing. Set the ${env} environment variable, or pass ${stt.provider}ApiKey as a plugin option.`,
    )
  }

  switch (stt.provider) {
    case "openrouter":
      return transcribeOpenRouter(audio, stt, apiKey, signal)
    case "groq":
      return transcribeGroq(audio, stt, apiKey, signal)
    case "local":
      return transcribeLocalServer(audio, stt, signal)
  }
}


export interface SttModelInfo {
  id: string
  name: string
  price?: string
}

// Groq has no public model list endpoint; these are the two Whisper models it
// documents for speech-to-text.
export const GROQ_MODELS: SttModelInfo[] = [
  { id: "whisper-large-v3-turbo", name: "Whisper Large V3 Turbo (fast)", price: "$0.04/hour" },
  { id: "whisper-large-v3", name: "Whisper Large V3 (accurate)", price: "$0.111/hour" },
]

export async function listOpenRouterModels(): Promise<SttModelInfo[]> {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/models?output_modalities=transcription")
    if (!response.ok) return []
    const json = (await response.json()) as { data?: Array<Record<string, unknown>> }
    return (json.data ?? []).flatMap((model) => {
      const id = typeof model.id === "string" ? model.id : ""
      if (!id) return []
      const name = typeof model.name === "string" && model.name ? model.name : id
      const pricing = model.pricing as Record<string, string> | undefined
      const perSecond = pricing?.prompt && pricing.prompt !== "0" ? Number(pricing.prompt) : Number.NaN
      const price = Number.isFinite(perSecond) ? `$${perSecond.toFixed(6)}/second` : undefined
      return [{ id, name, price }]
    })
  } catch {
    return []
  }
}

export async function listLocalModels(baseUrl: string): Promise<SttModelInfo[]> {
  try {
    const base = baseUrl.trim().replace(/\/+$/, "")
    if (!base) return []
    const response = await fetch(`${base}/v1/models`)
    if (!response.ok) return []
    const json = (await response.json()) as { data?: Array<Record<string, unknown>> }
    return (json.data ?? []).flatMap((model) => {
      const id = typeof model.id === "string" ? model.id : ""
      return id ? [{ id, name: id }] : []
    })
  } catch {
    return []
  }
}
