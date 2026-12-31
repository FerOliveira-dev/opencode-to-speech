import { wordRecognizerFor } from "./word-shape.ts"
import type { AgreementPack, LexicalPack, MorphologyPack, PronunciationPack } from "./pronunciations.ts"
import type { UnitPack } from "./units.ts"

/**
 * The generic count-agreement algorithm. It decides WHEN a counted noun
 * agrees (a numeral phrase precedes a configured count noun), HOW the number
 * is read (one vs plural, the scale connective, the gender conversion) and
 * applies the morphological rules — every decision reads the selected pack's
 * `agreement` data: the numeral list and its order, the scales, the
 * connectives, the quantity modifiers, the one reading, the zero, the gender
 * conversions, the exceptions AND the morphological rules (ordered suffix
 * replacements, the word-shape stripping suffix, the feminine suffixes).
 * The word-shape recognizer is the pack's phonology. This module holds no
 * numeral, no connective, no suffix, no exception and no alphabet of its
 * own, and it never imports a language-specific module: a pack with the
 * same data behaves the same under any name.
 */

type CountUnits = Pick<UnitPack, "rateLeft" | "rateCountable">
/** What the agreement pass reads: the counted-noun vocabulary, the agreement
 * data and the lexical policy (its phonology drives the word-shape rule). */
type AgreementSource = Pick<PronunciationPack, "units" | "agreement" | "lexical">
interface CountNoun { singular: string; plural: string; feminine: boolean }

const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const byLength = (a: string, b: string): number => b.length - a.length
/** One suffix shape from data: ends-with, case-insensitive. */
const endsWith = (suffix: string): RegExp => new RegExp(`${escapeLiteral(suffix)}$`, "i")
/** Apply the first ordered rule whose suffix ends the noun. */
function applyRules(noun: string, rules: Array<{ suffix: string; replacement: string }>): string | undefined {
  for (const rule of rules) {
    const pattern = endsWith(rule.suffix)
    if (pattern.test(noun)) return noun.replace(pattern, rule.replacement)
  }
  return undefined
}

interface CountRules {
  agreement: AgreementPack
  lexical: LexicalPack | undefined
  pattern: RegExp
  nouns: Map<string, CountNoun>
  /** The one reading: an optional quantity modifier + the one + decimal zeros. */
  oneReading: RegExp
  /** A number ending in a scale word links the noun with the scale link. */
  scaleEnd: RegExp
  /** Scale-word shapes for the feminine conversion scan (any occurrence). */
  scaleSource: string
  /** The decimal connective word the fractional digits follow. */
  decimalWord: string
  /** Masculine numeral shapes and the pack's feminine conversion table. */
  genderPattern: RegExp
  genders: Record<string, string>
  scaleLink: string
}

const countRules = new WeakMap<CountUnits, CountRules>()

/** The singular form of a counted noun, from pack data only: the explicit
 * exceptions win over the ordered replacement rules, then the word-shape
 * stripping (the recognizer is the pack's phonology); anything else keeps
 * its spelling (abbreviations and configured shapes). */
function singularForm(noun: string, agreement: AgreementPack, exceptions: Map<string, string>, morphology: MorphologyPack | undefined, recognizesWord: ((text: string) => boolean) | undefined): string {
  const exception = exceptions.get(noun.toLowerCase())
  if (exception !== undefined) return exception
  const rules = applyRules(noun, morphology?.singularRules ?? [])
  if (rules !== undefined) return rules
  const strip = morphology?.wordStripSuffix ?? ""
  if (strip !== "" && recognizesWord?.(noun) === true) {
    const pattern = endsWith(strip)
    if (pattern.test(noun)) return noun.replace(pattern, "")
  }
  return noun
}

function buildCountRules(units: CountUnits, agreement: AgreementPack, lexical: LexicalPack | undefined): CountRules {
  // The word-shape recognizer is the pack's phonology; a pack without it
  // gets no stripping (structure, never a built-in alphabet).
  const recognizesWord = wordRecognizerFor(lexical)
  const morphology = agreement.morphology
  const exceptions = new Map(
    Object.entries(agreement.singularExceptions).map(([plural, singular]) => [plural.toLowerCase(), singular]),
  )
  const feminineSuffixes = (morphology?.feminineSuffixes ?? []).map(endsWith)
  const nouns = new Map<string, CountNoun>()
  for (const plural of [...Object.values(units.rateLeft), ...units.rateCountable]) {
    const noun = {
      singular: singularForm(plural, agreement, exceptions, morphology, recognizesWord),
      plural,
      // The feminine suffixes are pack data; the algorithm only matches them.
      feminine: feminineSuffixes.some((pattern) => pattern.test(plural)),
    }
    nouns.set(noun.singular.toLowerCase(), noun)
    nouns.set(plural.toLowerCase(), noun)
  }
  // The numeral alternation keeps the pack's order: the reading order is
  // language data, and the regex backtracking resolves the overlaps. The
  // whole alternation is one non-capturing group, so the connective loop
  // repeats the full numeral list — never only its last alternative.
  const numeralSource = `(?:${agreement.numerals.map(escapeLiteral).join("|")})`
  const alternatives = [...nouns.keys()].sort(byLength).map(escapeLiteral).join("|")
  const connectives = agreement.connectives
  const pattern = new RegExp(String.raw`(?<![\p{L}\p{N}_])(${numeralSource}(?:[ \t]+(?:${escapeLiteral(connectives.and)}|${escapeLiteral(connectives.decimal)}|${numeralSource}))*)[ \t]+(${alternatives})(?![\p{L}\p{N}_])`, "giu")
  const modifiers = agreement.quantityModifiers.map(escapeLiteral).join("|")
  const ones = agreement.one.map(escapeLiteral).join("|")
  const zero = escapeLiteral(agreement.zero)
  const decimal = escapeLiteral(connectives.decimal)
  return {
    agreement,
    lexical,
    pattern,
    nouns,
    oneReading: new RegExp(`^(?:(?:${modifiers}) )?(?:${ones})(?: ${decimal} ${zero}(?: ${zero})*)?$`, "i"),
    scaleEnd: new RegExp(`\\b(?:${agreement.scales.map(escapeLiteral).join("|")})$`, "iu"),
    scaleSource: agreement.scales.map(escapeLiteral).join("|"),
    decimalWord: connectives.decimal,
    genderPattern: new RegExp(`\\b(?:${Object.keys(agreement.feminineNumerals).map(escapeLiteral).join("|")})\\b`, "giu"),
    genders: agreement.feminineNumerals,
    scaleLink: connectives.scaleLink,
  }
}

/** Convert the numerals between the last scale word and the decimal word to
 * the pack's feminine forms; case is preserved per word. */
function feminineNumeral(text: string, rules: CountRules): string {
  // Scale words are masculine even when the counted noun is feminine.
  const scales = [...text.matchAll(new RegExp(String.raw`\b(?:${rules.scaleSource})\b`, "giu"))]
  const scale = scales.at(-1)
  const start = scale ? (scale.index ?? 0) + scale[0].length : 0
  // The fractional digits retain the normalizer's decimal reading.
  const decimal = text.indexOf(rules.decimalWord, start)
  const end = decimal < 0 ? text.length : decimal
  const gendered = text.slice(start, end).replace(rules.genderPattern, (word) => {
    // The pack's table is the data: every matched shape has its feminine
    // form; a shape the table does not cover keeps its reading (structure,
    // never a built-in word).
    const feminine = rules.genders[word.toLowerCase()] ?? word
    return /^[A-Z]/.test(word) ? `${feminine[0].toUpperCase()}${feminine.slice(1)}` : feminine
  })
  return text.slice(0, start) + gendered + text.slice(end)
}

/** Agree only configured count nouns, not arbitrary words or pronunciation entries. */
export function agreeCounts(text: string, source: AgreementSource): string {
  const { units, agreement, lexical } = source
  let rules = countRules.get(units)
  // Synthetic packs built by spread can share the units reference; the
  // cached rules are valid only for the exact agreement and lexical data.
  if (!rules || rules.agreement !== agreement || rules.lexical !== lexical) {
    rules = buildCountRules(units, agreement, lexical)
    countRules.set(units, rules)
  }
  return text.replace(rules.pattern, (_, number: string, sourceNoun: string) => {
    const noun = rules!.nouns.get(sourceNoun.toLowerCase())!
    const one = rules!.oneReading.test(number)
    const agreedNoun = one ? noun.singular : noun.plural
    const connector = rules!.scaleEnd.test(number) ? ` ${rules!.scaleLink} ` : " "
    return `${noun.feminine ? feminineNumeral(number, rules!) : number}${connector}${agreedNoun.toLowerCase() === sourceNoun.toLowerCase() ? sourceNoun : agreedNoun}`
  })
}