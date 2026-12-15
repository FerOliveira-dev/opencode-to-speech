import ptBR from "./lang/pt-BR.json"
import { speakCharacter, spellLetters } from "./spelling"
import type { UnitPack } from "./units"

export interface PronunciationPattern {
  source: string
  spoken?: string
  /** Use the shared spelling routine instead of a handwritten pronunciation. */
  spelling?: string
  /** Recognize this pattern before inline separators become pauses. */
  inline?: boolean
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
  /** Spoken operators, recognized separately from word and phrase boundaries. */
  operators: Record<string, string>
  /** One pronunciation per word or phrase, matched as whole words. */
  words: Record<string, string>
  /** Contextual patterns that need more than a plain word match. */
  patterns: PronunciationPattern[]
}

interface SpokenTerm {
  source: string
  spoken: string
  /** Identity readings (`GET` -> `get`) preserve the original text. */
  preserveCase?: boolean
  spelling?: string
}

interface SpokenTable {
  pattern: RegExp
  terms: Map<string, SpokenTerm>
}

export interface SpeechEngine {
  pack: PronunciationPack
  before: SpokenTable
  after: SpokenTable
  abbreviations: SpokenTable
  inlinePhrases: SpokenTable
  spellings: SpokenTable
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
  const engine = buildSpeechEngine(pack)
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
    pattern: new RegExp(source || "(?!)", flags),
    terms: new Map(terms.map((term, index) => [`t${index}`, term])),
  }
}

function spokenWord(key: string, spoken: string): SpokenTerm {
  return {
    source: `(?<![\\p{L}\\p{N}_])${escapeRegExp(key)}(?![\\p{L}\\p{N}_])`,
    spoken,
    preserveCase: key.toLowerCase() === spoken.toLowerCase(),
  }
}

export function buildSpeechEngine(pack: PronunciationPack): SpeechEngine {
  const byLength = (a: string, b: string): number => b.length - a.length
  const words = Object.keys(pack.words).sort(byLength)
  const terms = words.map((key) => spokenWord(key, pack.words[key]))
  // Abbreviations carry their final dot or ordinal mark, so they can be
  // recognized before a separator split (including inside inline code).
  const abbreviationKeys = words.filter((key) => /[.º°]$/.test(key)).sort(byLength)
  const patterns = pack.patterns.map((pattern) => ({
    ...pattern,
    spoken: pattern.spelling ? ` ${spellLetters(pattern.spelling, pack)}` : pattern.spoken ?? "",
  }))
  return {
    pack,
    before: compileTerms(patterns.filter((item) => item.phase === "before"), "giu"),
    after: compileTerms([...patterns.filter((item) => item.phase === "after"), ...terms], "giu"),
    abbreviations: compileTerms(abbreviationKeys.map((key) => spokenWord(key, pack.words[key])), "giu"),
    spellings: compileTerms(patterns.filter((item) => item.spelling), "giu"),
    inlinePhrases: compileTerms([...patterns.filter((item) => item.inline && !item.spelling), ...words.filter((key) => key.includes(" ")).map((key) => {
      const term = spokenWord(key, pack.words[key])
      return { ...term, source: term.source.replace(/ +/g, "[\\s_]+") }
    })], "giu"),
    spokenLower: new Set(words.map((key) => key.toLowerCase())),
  }
}

/**
 * Render every explicitly marked spelling before destructive text rewrites.
 * Only unmatched source goes through `transform`, with its original offset.
 * Paths use that offset to omit extensions without erasing a marked reading.
 */
export function renderSpellings(
  text: string,
  engine: SpeechEngine,
  transform: (text: string, offset: number) => string = (text) => text,
): string {
  const out: string[] = []
  let cursor = 0
  for (const match of text.matchAll(engine.spellings.pattern)) {
    const term = [...engine.spellings.terms].find(([name]) => match.groups?.[name] !== undefined)?.[1]
    if (!term) continue
    out.push(transform(text.slice(cursor, match.index), cursor), ` ${term.spoken.trim()} `)
    cursor = match.index + match[0].length
  }
  out.push(transform(text.slice(cursor), cursor))
  return out.join("")
}

/** Spelling declarations apply in every context, not only inline code. */
export function applySpellingRules(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? renderSpellings(text, engine) : text
}

/**
 * Inside inline code, a span made only of lone letters reads them by name:
 * `A, E, I, O, U` becomes `á, é, í, ó, ú`. Spans with real words stay prose.
 */
export function spellLoneLetters(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  const runs = text.match(/[\p{L}]+/gu) ?? []
  if (!runs.length || /\d/.test(text) || runs.some((run) => run.length > 1)) return text
  return text.replace(/(?<![\p{L}\p{N}_])([A-Za-z])(?![\p{L}\p{N}_])/gu, (letter) => speakCharacter(letter, engine.pack))
}

export function applyTerms(text: string, table: SpokenTable): string {
  return text.replace(table.pattern, (match: string, ...rest: unknown[]) => {
    const groups = rest[rest.length - 1] as Record<string, string | undefined>
    for (const [name, term] of table.terms) {
      if (groups[name] === undefined) continue
      const spoken = term.spoken ?? match
      if (term.preserveCase) return match
      return spoken
    }
    return match
  })
}

/** Expand only the abbreviation entries, before separators become pauses. */
export function applyAbbreviations(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? applyTerms(text, engine.abbreviations) : text
}

/** Recognize curated phrases and contextual patterns before inline pauses. */
export function applyInlinePhrases(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? applyTerms(text, engine.inlinePhrases) : text
}

/**
 * Split camelCase boundaries without changing letter case. Curated terms
 * (`iPhone`, `MacBook`) stay whole regardless of their casing.
 */
function camelWord(word: string, engine: SpeechEngine): string {
  const lower = word.toLowerCase()
  if (engine.spokenLower.has(lower)) return word
  if (!/^[a-z]/.test(word) || !/[a-z0-9][A-Z]/.test(word)) return word
  return word
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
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
