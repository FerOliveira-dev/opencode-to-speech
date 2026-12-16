export interface SpeechRuleOptions {
  /** `2x` -> "duas vezes". Enabled by default; false preserves the source. */
  multiplier?: boolean
  /** `404xx` -> "quatro zero quatro xis xis". Off by default while under review. */
  httpStatus?: boolean
  /** Language pack used by the pronunciation layer. Defaults to `pt-BR`. */
  language?: string
}
