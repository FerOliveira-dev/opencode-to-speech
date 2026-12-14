import ptBR from "./lang/pt-BR.json"
import type { UnitPack } from "./units"

export interface PronunciationPattern {
  source: string
  spoken: string
  phase: "before" | "after"
}

export interface PronunciationPack {
  language: string
  /** Spoken name of each letter, used when spelling an acronym. */
  letters: Record<string, string>
  /** Spoken name of each digit, used inside acronyms and status codes. */
  digits: Record<string, string>
  /** Unit, duration and rate tables used before number normalization. */
  units: UnitPack
  /** One pronunciation per word or phrase, matched as whole words. */
  words: Record<string, string>
  /** Keys that only match in the stored casing (`CPU`, `Mac`, ...). */
  exactCase: string[]
  /** Contextual patterns that need more than a plain word match. */
  patterns: PronunciationPattern[]
}

interface SpokenTerm {
  source: string
  spoken: string
  /** Speak in the casing of the text (`GET` stays `GET`). */
  uppercase?: boolean
}

interface SpokenTable {
  pattern: RegExp
  terms: Map<string, SpokenTerm>
}

export interface SpeechEngine {
  pack: PronunciationPack
  before: SpokenTable
  after: SpokenTable
  afterExact: SpokenTable
  abbreviations: SpokenTable
  exactCaseByLower: Map<string, string>
  spokenLower: Set<string>
}

/**
 * Language packs are plain JSON so a pronunciation can be fixed without
 * touching the rule code. Add another file here and register it below.
 */
const PACKS: Record<string, PronunciationPack> = {
  "pt-BR": ptBR as unknown as PronunciationPack,
}

const engines = new Map<string, SpeechEngine>()

/** `pt`, `pt-PT` and `pt_BR` all use the Brazilian Portuguese pack for now. */
function packKey(language: string): string {
  const tag = language.trim().toLowerCase()
  return /^pt(?:[-_][a-z0-9]+)*$/.test(tag) ? "pt-BR" : tag
}

export function speechEngine(language = "pt-BR"): SpeechEngine | undefined {
  const key = packKey(language)
  const existing = engines.get(key)
  if (existing) return existing
  const pack = PACKS[key]
  if (!pack) return undefined
  const engine = buildEngine(pack)
  engines.set(key, engine)
  return engine
}

function defaultEngine(): SpeechEngine {
  const engine = speechEngine("pt-BR")
  if (!engine) throw new Error("Pacote de pronúncia pt-BR não encontrado.")
  return engine
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * One pass per table. Alternatives are ordered from the most specific to the
 * most general, so `Node.js` wins over `Node` and `.venv` over plain `venv`
 * without a second scan.
 */
function compileTerms(terms: SpokenTerm[], flags: string): SpokenTable {
  const source = terms.map((term, index) => `(?<t${index}>${term.source})`).join("|")
  return {
    pattern: new RegExp(source, flags),
    terms: new Map(terms.map((term, index) => [`t${index}`, term])),
  }
}

function spokenWord(key: string, spoken: string, uppercase = false): SpokenTerm {
  return { source: `(?<![\\w])${escapeRegExp(key)}(?![\\w])`, spoken, uppercase }
}

function buildEngine(pack: PronunciationPack): SpeechEngine {
  const exact = new Set(pack.exactCase)
  const byLength = (a: string, b: string): number => b.length - a.length
  const words = Object.keys(pack.words)
  // A word stored in full caps whose reading is the same word in lowercase
  // (`GET`, `OK`, `DE`) is a status or stop word: it only makes sense in that
  // casing, so lowercase prose is never rewritten by it. Acronyms with a real
  // pronunciation (`CPU`, `JSON`, `README`) still match in any casing.
  const statusWord = (key: string): boolean => /^[A-Z]+$/.test(key) && key.toLowerCase() === pack.words[key]
  const explicit = (key: string): boolean => exact.has(key) || statusWord(key)
  const caseSensitive = words.filter(explicit).sort(byLength).map((key) => spokenWord(key, pack.words[key], statusWord(key)))
  const caseInsensitive = words.filter((key) => !explicit(key)).sort(byLength).map((key) => spokenWord(key, pack.words[key]))
  // Abbreviations carry their final dot or ordinal mark, so they can be
  // recognized before a separator split (including inside inline code).
  const abbreviationKeys = words.filter((key) => /[.º°]$/.test(key)).sort(byLength)
  const patterns = pack.patterns
  return {
    pack,
    before: compileTerms(patterns.filter((item) => item.phase === "before"), "gi"),
    after: compileTerms([...patterns.filter((item) => item.phase === "after"), ...caseInsensitive], "gi"),
    afterExact: compileTerms(caseSensitive, "g"),
    abbreviations: compileTerms(abbreviationKeys.map((key) => spokenWord(key, pack.words[key])), "gi"),
    exactCaseByLower: new Map(pack.exactCase.map((key) => [key.toLowerCase(), key])),
    spokenLower: new Set(words.map((key) => key.toLowerCase())),
  }
}

export function applyTerms(text: string, table: SpokenTable): string {
  return text.replace(table.pattern, (match: string, ...rest: unknown[]) => {
    const groups = rest[rest.length - 1] as Record<string, string | undefined>
    for (const [name, term] of table.terms) {
      if (groups[name] === undefined) continue
      const spoken = term.spoken ?? match
      // A status word (`GET`, `OK`) is pronounced in lowercase but reaches
      // speech in the casing the text used.
      return term.uppercase ? spoken.toUpperCase() : spoken
    }
    return match
  })
}

/** Expand only the abbreviation entries, before separators become pauses. */
export function applyAbbreviations(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? applyTerms(text, engine.abbreviations) : text
}

/**
 * One word, ready for speech: exact-case keys (`CPU`, `ID`, `Mac`) keep their
 * stored casing, curated terms (`iPhone`, `MacBook`) keep their original
 * casing, and camelCase words are split at the lowercase-to-uppercase
 * boundary and lowercased.
 */
function camelWord(word: string, engine: SpeechEngine): string {
  const lower = word.toLowerCase()
  const exact = engine.exactCaseByLower.get(lower)
  if (exact) return exact
  if (engine.spokenLower.has(lower)) return word
  if (!/^[a-z]/.test(word) || !/[a-z0-9][A-Z]/.test(word)) return lower
  return word
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/\s+/)
    .map((part) => engine.exactCaseByLower.get(part.toLowerCase()) ?? part.toLowerCase())
    .join(" ")
}

/**
 * Inline code is lowercased before speech, but exact-case keys such as
 * `CPU`, `ID` and `Mac` only match in their stored casing, and curated
 * terms must keep their spelling.
 */
export function codeSpanCasing(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language) ?? defaultEngine()
  return text
    .split(/\s+/)
    .map((word) => camelWord(word, engine))
    .join(" ")
    .trim()
}

/**
 * camelCase identifiers are spoken as words, in every language. Curated
 * terms stay whole, and words that start uppercase (ARMv7, HTTPServer,
 * PyTorch) are left for the acronym rules. Runs include
 * accented letters, so the `pr` of `pré` is never treated as a word.
 */
export function splitCamelWords(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language) ?? defaultEngine()
  return text.replace(/(?<![\p{L}\p{N}])[a-z][\p{L}\p{N}]*/gu, (word) => camelWord(word, engine))
}
