import { rewriteUncuratedSource, speechEngine, splitCamelWords } from "./pronunciations"
import { spellLetters } from "./spelling"
import { withSymbolsProtected } from "./text"
import { wordRecognizer } from "./word-shape"

/** A whole delimited identifier, not a comparison or an HTML attribute list. */
export const ANGLE_IDENTIFIER = /^<([\p{L}_][\p{L}\p{N}_-]*)>$/u
const ANGLE_IDENTIFIERS = /(?<![\p{L}\p{N}_<>=!])<([\p{L}_][\p{L}\p{N}_-]*)>(?![\p{L}\p{N}_<>=!])/gu

/**
 * Shared lexical pass for prose and inline code, before case splitting or WASM.
 * Paths and curated source remain opaque. The supplied recognizer consults the
 * unit rules and native normalizer before treating a mixed token as an unknown
 * identifier, without duplicating their quantity/version/clock grammars here.
 */
export function classifySpeechSource(text: string, normalize: (token: string) => string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  const recognizesWord = wordRecognizer(language)
  return withSymbolsProtected(text, (source) => {
    let out = rewriteUncuratedSource(source, engine, ANGLE_IDENTIFIERS, (match) => match[1])
    // Omit option prefixes and separate components without changing their readings.
    // Whole-token boundaries avoid matching words, paths or unknown compounds.
    out = rewriteUncuratedSource(out, engine, /(?<![\p{L}\p{N}_./\\+\-])(-{1,2})([A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*)(?![\p{L}\p{N}_/\\\-]|\.[\p{L}\p{N}])/gu, (match) => {
      return match[2].replace(/[-_]/g, " ")
    })
    out = rewriteUncuratedSource(out, engine, /(?<![\p{L}\p{N}_./\\])[\p{L}0-9]+(?:_[\p{L}0-9]+)*(?![\p{L}\p{N}_/\\]|\.[\p{L}\p{N}])/gu, (match) => {
      const token = match[0]
      if (!/\p{L}/u.test(token) || !/\d/.test(token)) return token
      if (/^(?:19|20)\d{2}s$/.test(token)) return token
      if (normalize(token) !== token) return token
      const words = splitCamelWords(token, language)
      if (words !== token) return classifySpeechSource(words, normalize, language)
      return token.split("_").map((part) => {
        const runs = part.match(/\p{L}+|\d+/gu)!
        // Classify the letters, rather than spelling solely because a digit
        // is present. Non-word runs keep their original code reading; numbers
        // beside a word go through the normal numeric rules downstream.
        if (!recognizesWord || !/^\p{L}/u.test(part) || !runs.some(recognizesWord)) return spellLetters(part, engine.pack)
        return runs.map((run) => /^\d+$/.test(run) || recognizesWord(run) ? run : spellLetters(run, engine.pack)).join(" ")
      }).join(" ")
    })
    return out
  })
}
