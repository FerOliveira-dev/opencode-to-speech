export interface SpeechRuleOptions {
  /** `2x` -> "duas vezes". Enabled by default; false preserves the source. */
  multiplier?: boolean
  /** `2xx` -> the pack's status reading (`dois chiz chiz`): the canonical
   * classifier decision (digit name + configured letter name), taken after
   * the curated priority — an explicit reading always wins. Off by default. */
  httpStatus?: boolean
  /** Language pack used by the pronunciation layer. Defaults to `pt-BR`. */
  language?: string
  /** The shared native normalizer: the one grammar that writes clock
   * sequences (`10 h 30`). The duration pass consults it on source fragments
   * before committing to expansion — the recognizer is shared, never
   * reimplemented, and it never runs on already-normalized output. */
  normalize?: (text: string) => string
}
