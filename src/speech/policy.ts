import { renderSpellings, splitCamelWordsWithEngine, type SpeechEngine } from "./pronunciations.ts"
import { spellLetters } from "./spelling.ts"
import { lowercaseRunNeedsLetters, unitKeysOf } from "./lexical.ts"
import { wordRecognizerFor } from "./word-shape.ts"
import { createRatePatterns, httpStatusReading, type TokenPolicy } from "./tokens.ts"

/**
 * The one language policy the classifier and every helper share: source.ts,
 * the compatibility path helpers and the symbol protection all build their
 * decision from this module, so no consumer classifies with less data than
 * the main pipeline. The engine is injected to keep this module free of
 * runtime cycles with the pronunciation and text layers. There is NO
 * language parameter and no name dispatch: the engine's pack IS the
 * selection, so every lexical decision (word shape, spelling candidates,
 * letter inventories) reads the selected pack's data — never a built-in
 * alphabet or a fallback standing in for one. The optional `httpStatus`
 * flag turns on the ONE status-class reading (pack vocabulary); the
 * classifier decides it after the curated priority.
 */
export function buildTokenPolicy(
  engine: SpeechEngine,
  normalize: (token: string) => string = (token) => token,
  httpStatus = false,
): TokenPolicy {
  const units = engine.pack.units
  const lexical = engine.pack.lexical
  const unitKeys = unitKeysOf(units)
  const nativeSymbols = units.nativeSymbols ?? []
  // The two queries the classifier keeps apart: an explicit dictionary
  // reading (the JSON `words`) and the unit vocabulary. A curated word wins
  // over the letter name and over the unit context; `known` stays the union
  // of both for the word-shape decisions.
  const isPronounced = (text: string) => engine.spokenLower.has(text.toLowerCase())
    || [...text.matchAll(engine.sourceTerms.pattern)].some((match) => match.index === 0 && match[0].length === text.length)
  const isUnitSymbol = (text: string) => {
    const lower = text.toLowerCase()
    return unitKeys.has(lower) || nativeSymbols.some((symbol) => symbol.toLowerCase() === lower)
  }
  const isKnown = (text: string) => isPronounced(text) || unitKeys.has(text.toLowerCase())
  return {
    normalize,
    // The lexical policy passes through whole: every letter decision reads
    // the pack's inventories and parameters, never a code constant.
    lexical,
    word: (text) => !!wordRecognizerFor(lexical)?.(text),
    known: isKnown,
    pronounced: isPronounced,
    unitSymbol: isUnitSymbol,
    // A short or vowel-less run without the pack's word shape is not a
    // lexical item: read its letters instead of treating it as an ordinary
    // word. The decision is the pack's own data.
    spelling: (text) => lowercaseRunNeedsLetters(text, engine),
    spell: (text) => spellLetters(text, engine.pack),
    // Phrase protection is part of the one decision: the shape rules never
    // spell a token that belongs to a dictionary phrase match.
    phrases: engine.after.pattern,
    // Operator and symbol readings come from the pack: the classifier reads
    // operators with these tables, never with a code list.
    operators: engine.pack.operators,
    symbols: engine.pack.symbols,
    currencies: engine.pack.currencies ?? [],
    // The opt-in status class is one canonical reading from the ONE pack
    // vocabulary; without the flag the field stays undefined and the
    // classifier never takes the decision.
    httpStatus: httpStatus ? (core: string) => httpStatusReading(core, engine.pack) : undefined,
    // camelCase splitting reads the SELECTED engine directly — ONE splitter
    // definition, no language re-resolution: the pack's declared language is
    // the normalizer target, never a key back into the engine registry, so
    // the selection's curation and configuration are never lost.
    camel: (text) => splitCamelWordsWithEngine(text, engine),
    rewrite: (text, transform) => renderSpellings(text, engine, transform),
    // Labels are keyed by marker examples from the language pack; the dot
    // reading comes from the unit vocabulary.
    labels: engine.pack.nomenclature?.labels ?? {},
    point: units.point,
    port: units.port,
    rate: createRatePatterns(units, engine.pack.numbers),
    units,
    // The ONE numerical grammar of the selected pack: every quantity
    // decision (units, classifier, standalone) reads this same data.
    numbers: engine.pack.numbers,
    nomenclature: engine.pack.nomenclature,
  }
}