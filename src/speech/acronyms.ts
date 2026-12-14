import { spellLetters } from "./spelling"
import type { SpeechEngine } from "./pronunciations"
import type { SpeechRuleOptions } from "./types"

/**
 * Uppercase tokens that the pronunciation list already knows are words are
 * left alone. Everything else is spelled, except hexadecimal runs and words
 * that read naturally because they have four or more letters and a vowel.
 * `u` flag: accented capitals (ATENÇÃO) are letters, so they never match as
 * acronyms.
 */
export function applyAcronyms(text: string, engine: SpeechEngine, options: SpeechRuleOptions = {}): string {
  const out = text.replace(
    /(?<![\p{L}\p{N}_/.-])[A-Z]{2,8}(?![\p{L}\p{N}_/-]|\.[\p{L}\p{N}])/gu,
    (word) => {
      if (Object.hasOwn(engine.pack.words, word)) return word
      if (word.length >= 6 && /^[A-F]+$/.test(word)) return word
      if (word.length >= 4 && /[AEIOU]/.test(word)) return word
      return spellLetters(word, engine.pack)
    },
  )
  if (!options.httpStatus) return out
  return out.replace(/\b([1-5])[xX]{2}\b/g, (_, digit: string) => `${engine.pack.digits[digit]} xis xis`)
}
