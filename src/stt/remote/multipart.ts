import type { SttSettings } from "../../settings"
import { transcriptionError } from "./http"

export async function transcribeMultipart(audio: Buffer, stt: SttSettings, url: string, apiKey: string, signal?: AbortSignal): Promise<string> {
  const form = new FormData()
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/wav" }), "audio.wav")
  form.append("model", stt.provider === "groq" ? stt.groqModel : stt.localModel)
  const language = stt.language.trim()
  if (language) form.append("language", language)
  if (stt.temperature > 0) form.append("temperature", String(stt.temperature))
  const prompt = stt.prompt.trim()
  if (prompt) form.append("prompt", prompt)
  const headers: Record<string, string> = {}
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const response = await fetch(url, { method: "POST", headers, body: form, signal })
  if (!response.ok) throw await transcriptionError(response)
  const json = await response.json() as { text?: string }
  return (json.text ?? "").trim()
}
