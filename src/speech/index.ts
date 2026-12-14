import { expandPaths } from "./paths"
import { applyAcronyms } from "./acronyms"
import { applyOperators } from "./operators"
import { applyTerms, speechEngine } from "./pronunciations"
import { expandSnakeCase, tidySpacing, withSymbolsProtected } from "./text"
import type { SpeechRuleOptions } from "./types"

export { codeSpanCasing, splitCamelWords } from "./pronunciations"
export { applyAbbreviations } from "./pronunciations"
export { expandUnits } from "./units"
export type { SpeechRuleOptions } from "./types"

/** Kept as the public name of the path rule; the work lives in `paths.ts`. */
export const expandSymbols = expandPaths

/** Word-level rules that must see the digits, so they run before number normalization. */
export function applyBeforeNormalization(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? applyTerms(text, engine.before) : text
}

/**
 * Word-level rules that only make sense after numbers became words.
 * Identifiers, paths and file names are masked for the whole pass.
 */
export function applySpeechRules(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  return withSymbolsProtected(text, (input) => {
    let out = applyOperators(input)
    out = expandSnakeCase(out)
    out = applyTerms(out, engine.afterExact)
    out = applyTerms(out, engine.after)
    out = applyAcronyms(out, engine, options)
    return tidySpacing(out)
  })
}
