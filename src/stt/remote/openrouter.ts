import type { SttSettings } from "../../settings"
import { transcriptionError } from "./http"

export async function transcribeOpenRouter(audio: Buffer, stt: SttSettings, apiKey: string, signal?: AbortSignal): Promise<string> {
  const body: Record<string, unknown> = {
    model: stt.openrouterModel,
    input_audio: { data: audio.toString("base64"), format: "wav" },
  }
  const language = stt.language.trim()
  if (language) body.language = language
  if (stt.temperature > 0) body.temperature = stt.temperature
  const prompt = stt.prompt.trim()
  if (prompt) body.provider = { options: { groq: { prompt } } }
  const response = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "X-Title": "opencode-to-speech" },
    body: JSON.stringify(body), signal,
  })
  if (!response.ok) throw await transcriptionError(response)
  const json = await response.json() as { text?: string }
  return (json.text ?? "").trim()
}
