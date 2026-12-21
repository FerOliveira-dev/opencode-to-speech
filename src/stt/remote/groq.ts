import type { SttSettings } from "../../settings"
import { transcribeMultipart } from "./multipart"

export function transcribeGroq(audio: Buffer, stt: SttSettings, apiKey: string, signal?: AbortSignal) {
  return transcribeMultipart(audio, stt, "https://api.groq.com/openai/v1/audio/transcriptions", apiKey, signal)
}
