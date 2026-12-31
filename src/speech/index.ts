import { expandPaths } from "./paths.ts"
import { applyTerms, speechEngine, withRenderedPhrasesProtected } from "./pronunciations.ts"
import { buildTokenPolicy } from "./policy.ts"
import { classifySpeechSource } from "./source.ts"
import { tidySpacing } from "./text.ts"
import type { SpeechRuleOptions } from "./types.ts"

export { splitCamelWords } from "./pronunciations.ts"
export { applyAbbreviations } from "./pronunciations.ts"
export { withAbbreviationsProtected } from "./pronunciations.ts"
export { withCuratedReadingsProtected } from "./pronunciations.ts"
export { withRenderedPhrasesProtected } from "./pronunciations.ts"
export { applyInlinePhrases } from "./pronunciations.ts"
export { normalizeStandaloneNumbers } from "./numbers.ts"
export { expandUnits } from "./units.ts"
export type { SpeechRuleOptions } from "./types.ts"
export { classifySpeechToken } from "./tokens.ts"
export type { SpeechToken, SpeechTokenKind, TokenPolicy } from "./tokens.ts"

/** Kept as the public name of the path rule; the work lives in `paths.ts`. */
export function expandSymbols(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return expandPaths(text)
  return expandPaths(text, buildTokenPolicy(engine))
}

/**
 * Word-level helper with a documented scope: rules that make sense on
 * text whose numbers may still be digits, for callers that did not classify
 * the source. It follows the canonical entry's mechanism and priority point:
 * curated phrases are recognized on the preserved source first, then ONE
 * classifier decision per piece identifies paths, markers, operators, letters
 * and identifiers with the words priority built in — no source-level mask,
 * status pass or operator reader races that decision, and no second detector
 * runs beside it. The shared terminal protection (`withRenderedPhrasesProtected`,
 * the same definition the pipeline uses) renders each curated phrase reading
 * once behind letter- and number-free placeholders and restores it only
 * after classification and the dictionary pass — a freshly rendered reading
 * is never re-decomposed and never cascades into another key. The opt-in
 * HTTP status expansion is the classifier's own decision (pack vocabulary,
 * curated reading first). Digits stay digits (identity normalizer): the
 * helper's word-level scope is preserved. The main pipeline classifies the
 * source instead of calling this helper.
 */
export function applySpeechRules(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  const language = options.language ?? "pt-BR"
  const policy = buildTokenPolicy(engine, undefined, options.httpStatus)
  return withRenderedPhrasesProtected(text, language, (phased) => {
    // The canonical priority point: the classifier reads the source once
    // (the letter-list decision lives in the entry — no parallel call).
    const classified = classifySpeechSource(phased, (token) => token, language, policy)
    // The dictionary pass reads what the classifier preserved — the same
    // application the pipeline does after classification.
    return tidySpacing(applyTerms(classified, engine.after))
  })
}

/**
 * Structural source was classified once already; never detect paths again.
 * After the canonical reading, only pronunciation tables and spacing apply:
 * operators, letters, acronyms and separators were decided by the classifier,
 * and this pass never re-identifies them in the converted text.
 */
export function applyCanonicalSpeechRules(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  return tidySpacing(applyTerms(text, engine.after))
}
