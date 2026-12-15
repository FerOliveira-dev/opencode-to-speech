import { spellLetters } from "./spelling"
import type { SpeechEngine } from "./pronunciations"
import type { SpeechRuleOptions } from "./types"

/** A vowel makes a longer uppercase token readable as a word instead of letters. */
const VOWEL = /[AEIOUÁÀÂÃÉÊÍÓÔÕÚÜ]/

/** Known pronunciations win; unknown uppercase acronyms are spelled automatically. */
export function applyAcronyms(text: string, engine: SpeechEngine, options: SpeechRuleOptions = {}): string {
  // Protect whole phrases too: SILICON in APPLE SILICON must not be spelled.
  let known: { start: number; end: number }[] | undefined
  const out = text.replace(
    /(?<![\p{L}\p{N}_/.])[A-Z0-9]{2,8}s?(?![\p{L}\p{N}_/]|\.[\p{L}\p{N}])/gu,
    (word: string, offset: number) => {
      if (!/[A-Z]/.test(word)) return word
      if (engine.spokenLower.has(word.toLowerCase())) return word
      known ??= [...text.matchAll(engine.after.pattern)].map((match) => ({
        start: match.index,
        end: match.index + match[0].length,
      }))
      if (known.some((range) => offset >= range.start && offset + word.length <= range.end)) return word
      const plural = word.endsWith("s")
      const base = plural ? word.slice(0, -1) : word
      if (base.length >= 6 && /^[0-9A-F]+$/.test(base)) return word
      // Four or more letters with a vowel read as a word: READ, DADOS, PASS.
      // Shorter tokens stay letters: ID, URL, API; digits always do.
      if (base.length > 3 && !/[0-9]/.test(base) && VOWEL.test(base)) return word
      return spellLetters(base, engine.pack) + (plural ? "s" : "")
    },
  )
  if (!options.httpStatus) return out
  return out.replace(/\b([1-5])[xX]{2}\b/g, (_, digit: string) => `${engine.pack.digits[digit]} xis xis`)
}
