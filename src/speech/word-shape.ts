import type { LexicalPack } from "./pronunciations.ts"

type WordRecognizer = (text: string) => boolean

/**
 * The generic syllable algorithm, compiled from the SELECTED pack's
 * phonology data: one syllable at a time (onset + nucleus + coda), so a
 * long invalid identifier cannot cause explosive backtracking. The engine
 * holds no alphabet, vowel inventory or cluster list of its own — every
 * letter comes from the pack, and a pack without phonology data gets no
 * recognizer (a structural no-op, never a built-in language fallback).
 */
const recognizers = new WeakMap<LexicalPack, WordRecognizer | undefined>()

const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const escapeClass = (value: string): string => value.replace(/[\\\]^-]/g, "\\$&")
const charClass = (letters: string[]): string => `[${letters.map(escapeClass).join("")}]`

function compileRecognizer(lexical: LexicalPack): WordRecognizer | undefined {
  const phonology = lexical.phonology
  if (!phonology) return undefined
  // Ordered clusters first, then the single-consonant inventory — the same
  // precedence the syllable regex always had; the nucleus shares the
  // language's vowel inventory.
  const onsets = [...phonology.onsets.map(escapeLiteral), charClass(phonology.onsetConsonants)]
  const onsetSource = `(?:${onsets.join("|")})?`
  const nucleus = `${charClass(lexical.vowels)}+`
  const codas = [
    ...phonology.codaGroups.map(escapeLiteral),
    charClass(phonology.codaConsonants),
    `${charClass(phonology.codaStops)}(?=${charClass(phonology.onsetConsonants)})`,
  ]
  const codaSource = `(?:${codas.join("|")})?`
  const syllable = new RegExp(`${onsetSource}${nucleus}${codaSource}`, "iyu")
  return (text: string): boolean => {
    const word = text.normalize("NFC")
    if (word.length < 2) return false
    syllable.lastIndex = 0
    while (syllable.lastIndex < word.length) {
      if (!syllable.test(word)) return false
    }
    return true
  }
}

/** The word recognizer of the selected pack's data — there is no language
 * registry: what recognizes words is the pack, keyed by the data itself.
 * A pack without lexical data gets no recognizer (a structural no-op, never
 * a built-in language fallback). */
export function wordRecognizerFor(lexical: LexicalPack | undefined): WordRecognizer | undefined {
  if (!lexical) return undefined
  if (!recognizers.has(lexical)) recognizers.set(lexical, compileRecognizer(lexical))
  return recognizers.get(lexical)
}
