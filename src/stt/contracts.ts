import type { SttProvider } from "../settings"

export type DictationTransport = "streaming" | "recorded-audio"
export interface CaptureRuntime {
  program: string
  args: string[]
  env?: Record<string, string>
  resident?: boolean
  revision?: string
}

export function dictationTransport(provider: SttProvider): DictationTransport {
  return provider === "nemotron" ? "streaming" : "recorded-audio"
}
