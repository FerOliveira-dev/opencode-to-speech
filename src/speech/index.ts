import { expandPaths } from "./paths"
import { applyAcronyms } from "./acronyms"
import { applyOperators } from "./operators"
import { applyTerms, renderSpellings, speechEngine } from "./pronunciations"
import { expandSnakeCase, tidySpacing, withSymbolsProtected } from "./text"
import type { SpeechRuleOptions } from "./types"

export { splitCamelWords } from "./pronunciations"
export { applyAbbreviations } from "./pronunciations"
export { withAbbreviationsProtected } from "./pronunciations"
export { applyInlinePhrases } from "./pronunciations"
export { applySpellingRules, spellLoneLetters } from "./pronunciations"
export { normalizeStandaloneNumbers } from "./numbers"
export { expandUnits } from "./units"
export type { SpeechRuleOptions } from "./types"

/** Kept as the public name of the path rule; the work lives in `paths.ts`. */
export function expandSymbols(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  return expandPaths(text, engine ? (segment, transform) => renderSpellings(segment, engine, transform) : undefined)
}

/** Read slash/hyphen operators before numeric ranges consume them. */
export function expandOperatorSeparators(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  const operators: Record<string, string> = {}
  for (const symbol of ["-", "/"]) {
    const spoken = engine.pack.operators[symbol]
    if (spoken !== undefined) operators[symbol] = spoken
  }
  return withSymbolsProtected(text, (input) => applyOperators(input, operators))
}

/** Preserve acronym casing and digits before the normalizer can rewrite them. */
export function applyBeforeNormalization(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  return withSymbolsProtected(applyTerms(renderSpellings(text, engine), engine.before), (input) => applyAcronyms(input, engine))
}

/**
 * Word-level rules that only make sense after numbers became words.
 * Identifiers, paths and file names are masked for the whole pass.
 */
export function applySpeechRules(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  return withSymbolsProtected(text, (input) => {
    let out = applyOperators(input, engine.pack.operators, engine.pack.symbols)
    out = expandSnakeCase(out)
    out = applyTerms(out, engine.after)
    out = applyAcronyms(out, engine, options)
    return tidySpacing(out)
  })
}
