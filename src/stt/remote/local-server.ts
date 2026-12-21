import type { SttSettings } from "../../settings"
import { transcribeMultipart } from "./multipart"

export function transcribeLocalServer(audio: Buffer, stt: SttSettings, signal?: AbortSignal) {
  const base = stt.localBaseUrl.trim().replace(/\/+$/, "") || "http://localhost:8000"
  return transcribeMultipart(audio, stt, `${base}/v1/audio/transcriptions`, stt.localApiKey, signal)
}
