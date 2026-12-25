import type { SttSettings } from "../settings"
import { nativeCaptureRuntime } from "../capture/native-runtime"
import { nemotronRuntime } from "./nemotron/runtime"
import { stopWhisper, transcribeWhisper, warmWhisper } from "./whisper/transcribe.ts"
import { transcribeAudio } from "./remote/providers"

export async function captureRuntime(engine = "whisper", settings?: SttSettings) {
  if (engine !== "whisper" && engine !== "nemotron") throw new Error("Engine de captura não suportada.")
  // Nemotron owns a continuous, cross-platform microphone stream in its resident worker.
  if (engine === "nemotron") return nemotronRuntime(settings)
  return nativeCaptureRuntime()
}

export function warmSelectedStt(settings: SttSettings) {
  return settings.provider === "whisper" ? warmWhisper(settings.whisperGpu) : Promise.resolve()
}

export function stopRecordedStt() { return stopWhisper() }

export function transcribeRecordedAudio(audio: Buffer, settings: SttSettings, key: string, signal?: AbortSignal) {
  if (settings.provider === "nemotron") throw new Error("Nemotron usa captura em streaming no aplicativo, não transcrição de arquivo.")
  if (settings.provider === "whisper") return transcribeWhisper(audio, settings, signal)
  return transcribeAudio(audio, settings, key, signal)
}
