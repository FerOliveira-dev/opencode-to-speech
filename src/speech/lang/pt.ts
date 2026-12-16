import type { UnitPack } from "../units"

// A phonotactic approximation, not a vocabulary: each syllable needs a vowel
// nucleus, with Portuguese onsets and codas. It intentionally cannot prove
// that a sequence is a real word. Specific speech rules still take precedence.
const onset = "(?:[bcdfgptv][lr]|ch|lh|nh|qu|gu|ps|pn|pt|gn|[bcçdfghjklmnpqrstvwxyz])?"
const nucleus = "[aeiouáàâãéêíóôõúü]+"
const coda = "(?:[lrmn]s|[lmnrsxz]|[bcdfgpt](?=[bcçdfghjklmnpqrstvwxyz]))?"
// Match one syllable at a time: an outer repetition around the vowel run
// would introduce explosive backtracking on long, invalid identifiers.
const syllable = new RegExp(`${onset}${nucleus}${coda}`, "iyu")

/** Recognize word-shaped letter runs before falling back to identifier spelling. */
export function hasPortugueseWordShape(text: string): boolean {
  const word = text.normalize("NFC")
  if (word.length < 2) return false
  syllable.lastIndex = 0
  while (syllable.lastIndex < word.length) {
    if (!syllable.test(word)) return false
  }
  return true
}

type CountUnits = Pick<UnitPack, "rateLeft" | "rateCountable">
interface CountNoun { singular: string; plural: string; feminine: boolean }
const countRules = new WeakMap<CountUnits, { pattern: RegExp; nouns: Map<string, CountNoun> }>()
const numeral = "(?:zero|um|uma|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil|milhão|milhões|bilhão|bilhões|trilhão|trilhões|menos|mais)"

function singularCountNoun(noun: string): string {
  if (/ções$/i.test(noun)) return noun.replace(/ções$/i, "ção")
  if (/gens$/i.test(noun)) return noun.replace(/gens$/i, "gem")
  if (/^itens$/i.test(noun)) return "item"
  // Abbreviations such as ops, msgs and tok keep their configured spelling.
  return hasPortugueseWordShape(noun) ? noun.replace(/s$/i, "") : noun
}

function feminineNumeral(text: string): string {
  // Million/billion are masculine nouns, even when the counted noun is feminine.
  const scales = [...text.matchAll(/\b(?:milhão|milhões|bilhão|bilhões|trilhão|trilhões)\b/giu)]
  const scale = scales.at(-1)
  const start = scale ? scale.index! + scale[0].length : 0
  // The fractional digits retain the normalizer's decimal reading.
  const decimal = text.indexOf("vírgula", start)
  const end = decimal < 0 ? text.length : decimal
  const gendered = text.slice(start, end).replace(/\b(?:um|dois|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos)\b/giu, (word) => {
    const feminine = word.toLowerCase() === "um" ? "uma" : word.toLowerCase() === "dois" ? "duas" : word.toLowerCase().replace(/os$/, "as")
    return /^[A-Z]/.test(word) ? feminine[0].toUpperCase() + feminine.slice(1) : feminine
  })
  return text.slice(0, start) + gendered + text.slice(end)
}

/** Agree only configured count nouns, not arbitrary words or pronunciation entries. */
export function agreePortugueseCounts(text: string, units: CountUnits): string {
  let rules = countRules.get(units)
  if (!rules) {
    const nouns = new Map<string, CountNoun>()
    for (const plural of [...Object.values(units.rateLeft), ...units.rateCountable]) {
      const singular = singularCountNoun(plural)
      const noun = { singular, plural, feminine: /(?:ções|agens|linhas)$/i.test(plural) }
      nouns.set(singular.toLowerCase(), noun)
      nouns.set(plural.toLowerCase(), noun)
    }
    const alternatives = [...nouns.keys()].sort((a, b) => b.length - a.length).map((noun) => noun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
    const pattern = new RegExp(String.raw`(?<![\p{L}\p{N}_])(${numeral}(?:[ \t]+(?:e|vírgula|${numeral}))*)[ \t]+(${alternatives})(?![\p{L}\p{N}_])`, "giu")
    rules = { pattern, nouns }
    countRules.set(units, rules)
  }
  return text.replace(rules.pattern, (_, number: string, sourceNoun: string) => {
    const noun = rules!.nouns.get(sourceNoun.toLowerCase())!
    const one = /^(?:(?:menos|mais) )?(?:um|uma)(?: vírgula zero(?: zero)*)?$/i.test(number)
    const agreedNoun = one ? noun.singular : noun.plural
    const connector = /\b(?:milhão|milhões|bilhão|bilhões|trilhão|trilhões)$/iu.test(number) ? " de " : " "
    return `${noun.feminine ? feminineNumeral(number) : number}${connector}${agreedNoun.toLowerCase() === sourceNoun.toLowerCase() ? sourceNoun : agreedNoun}`
  })
}
