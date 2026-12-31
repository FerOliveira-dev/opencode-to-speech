import ptBR from "./lang/pt-BR.json" with { type: "json" }
import { withSymbolsProtected } from "./text.ts"
import type { NomenclaturePack, TokenPolicy } from "./tokens.ts"
import type { UnitPack } from "./units.ts"

export interface PronunciationPack {
  language: string
  /** Syllable phonology of the language: the generic recognizer compiles it,
   * the engine holds no alphabet, vowel inventory or cluster list of its own. */
  lexical: LexicalPack
  /** Count-agreement vocabulary: numerals, scales, connectives, gender
   * conversions and singular exceptions — language data, never code. */
  agreement: AgreementPack
  /** Spoken name of each letter, used when spelling an acronym. */
  letters: Record<string, string>
  /** Spoken name of each digit, used inside acronyms and status codes. */
  digits: Record<string, string>
  /** Unit, duration and rate tables used before number normalization. */
  units: UnitPack
  /** Spoken operators, recognized separately from word and phrase boundaries. */
  operators: Record<string, string>
  /** Literal punctuation names, separate from arithmetic operator readings. */
  symbols: Record<string, string>
  /** Currency symbols whose sign is spoken before them (`-R$ 5` -> "menos
   * cinco reais"): a raw sign glued to a symbol breaks the normalizer's
   * money pattern. Optional — without the section no sign is spoken before
   * currency. */
  currencies?: string[]
  /** Currency spellings accepted in source and rewritten to the native
   * normalizer's symbol when followed by an amount (for example `US$` → `$`). */
  currencyAliases?: Record<string, string>
  /** One pronunciation per word or phrase, matched as whole words. */
  words: Record<string, string>
  /** Path/route vocabulary; optional so custom packs can omit it. */
  nomenclature?: NomenclaturePack
  /** Contextual digit readings (trigger word + formatted number read digit
   * by digit); optional — without the section the algorithm never runs. */
  contextual?: ContextualPack
  /** Zero-clock readings: the normalizer's midnight word replaced by the
   * pack's preferred spoken form; optional — without it the clock stays as
   * the normalizer reads it. */
  clocks?: ClocksPack
  /** Reselling notation: the characters and digraphs that mark a reading as
   * phonetic respelling; optional — without it only the universal phonetic
   * Unicode blocks mark a notation. */
  respelling?: RespellingPack
  /** Abbreviation marks of the word dictionary; optional — without it no
   * key is read as an abbreviation. */
  abbreviations?: AbbreviationsPack
  /** Decade notation (centuries, end digit, suffix); optional — without it
   * the decade suffix reads structurally. */
  decades?: DecadesPack
  /** Numerical grammar (grouping and decimal separators); optional — without
   * it quantities are the neutral structural shape. */
  numbers?: NumbersPack
}

/** Ordered plural -> singular replacement rules and the word-shape stripping
 * of count nouns: morphological transformations are data, executed by the
 * generic agreement algorithm — the engine holds no suffix list of its own. */
export interface MorphologyPack {
  /** Ordered replacement rules: the first rule whose suffix ends the noun
   * wins, and its replacement replaces the suffix. */
  singularRules: Array<{ suffix: string; replacement: string }>
  /** Suffix stripped from word-shaped plurals (empty never strips). */
  wordStripSuffix: string
  /** Suffixes that mark a count noun as feminine. */
  feminineSuffixes: string[]
}

/** Contextual digit readings: a trigger word announces a formatted number
 * that is read digit by digit (postal-code style). The trigger, the digit
 * groups and the hyphen between groups are pack data. */
export interface ContextualPack {
  digitReadings: Array<{ trigger: string; groups: number[]; hyphen?: boolean }>
}

/** Zero-clock readings: an ordered replacement applied to the normalizer's
 * midnight reading (from -> to), plus the unit aliases of the zero-hour
 * clock shapes — compiled generically, so the engine holds no unit alias. */
export interface ClocksPack {
  readings: Array<{ from: string; to: string }>
  /** Unit aliases of the zero-hour clock shapes (hour, minute, second);
   * each is one alias or an ordered list of aliases. Without them only the
   * structural colon shape is recognized. */
  zeroHour?: { hour: string | string[]; minute: string | string[]; second: string | string[] }
}

/** Reselling notation data: which characters and digraphs mark a reading as
 * phonetic respelling that preparation must protect. */
export interface RespellingPack {
  /** Notation characters beyond the universal phonetic Unicode blocks. */
  notationCharacters: string[]
  /** Digraph sequences that mark an English-style respelling. */
  digraphs: string[]
}

/** Abbreviation marks: the trailing marks that make a word key an
 * abbreviation (like `.`). Without the section no key is an abbreviation —
 * the engine holds no mark set of its own. */
export interface AbbreviationsPack {
  marks: string[]
}

/** Decade notation: the century prefixes, the digit a decade year ends with
 * and the suffix that follows it. ONE rule compiles these data — without the
 * section there is no decade convention (a suffix reads structurally, never
 * as a hidden locale mark). */
export interface DecadesPack {
  centuries: string[]
  endDigit: string
  suffix: string
}

/** Numerical grammar of the language: thousands grouping and decimal
 * separators. Without the section the quantity grammar is the neutral
 * structural one (sign and digits only) — no hidden locale convention. */
export interface NumbersPack {
  /** Thousands grouping separator (`.`). */
  groupSeparator: string
  /** Digits per group (`3`). */
  groupSize: number
  /** Target decimal separator (`,`). */
  decimalSeparator: string
  /** Accepted input decimal separators (`,`, `.`). */
  decimalInputs: string[]
}

/** Syllable phonology data: the generic recognizer compiles these into the
 * one syllable regex — ordered clusters first, then the single-consonant
 * inventories, exactly in this order. */
export interface PhonologyPack {
  /** Ordered multi-character syllable onsets (clusters like `ch`, `pl`). */
  onsets: string[]
  /** Single-consonant onset inventory. */
  onsetConsonants: string[]
  /** Multi-character codas (like `ls`, `ns`). */
  codaGroups: string[]
  /** Single-consonant coda inventory. */
  codaConsonants: string[]
  /** Consonants that need a following consonant inside the coda. */
  codaStops: string[]
}

/** Lexical policy data of the selected language: every inventory and
 * heuristic parameter the letter/acronym decisions need. The engine applies
 * only what this pack defines — there is no built-in alphabet or constant. */
export interface LexicalPack {
  /** Vowel inventory: the syllable nucleus and every vowel test. */
  vowels: string[]
  /** Letters that form spelling-candidate runs. */
  candidateLetters: string[]
  /** Shortest run length that is a spelling candidate. */
  candidateMinRun: number
  /** Runs at most this long take their letters (lone-letter rule). */
  loneLetterMax: number
  /** Vowelled runs at least this long read as words, never letters. */
  wordShapedMin: number
  /** Hex-looking runs at least this long stay whole. */
  hexRunMin: number
  /** Plural suffix the acronym rules strip before the letter decision. */
  pluralSuffix: string
  /** Syllable phonology compiled by the generic recognizer. */
  phonology?: PhonologyPack
}

/** Count-agreement vocabulary: the algorithm stays in code, every word,
 * numeral, scale, connective, gender conversion and exception is data. */
export interface AgreementPack {
  /** Numeral words in reading order (the alternation order is significant). */
  numerals: string[]
  /** Scale words that link a quantity to the counted noun. */
  scales: string[]
  /** Enumeration connective, decimal word and the scale link. */
  connectives: { and: string; decimal: string; scaleLink: string }
  /** Quantity modifiers that prefix the one reading. */
  quantityModifiers: string[]
  /** The one reading, in every gender the language has. */
  one: string[]
  /** The zero word (decimal-zero tail of the one reading). */
  zero: string
  /** Masculine numeral -> feminine form (gender conversions). */
  feminineNumerals: Record<string, string>
  /** Irregular plural -> singular exceptions (like `itens` -> `item`). */
  singularExceptions: Record<string, string>
  /** Morphological transformations of count nouns: ordered rules and
   * suffixes, never a code list. */
  morphology: MorphologyPack
}

interface SpokenTerm {
  source: string
  spoken: string
  /** Identity readings (`GET` -> `get`) preserve the original text. */
  preserveCase?: boolean
  /** Explicit readings may protect part of a structural token. */
  protectPartial?: boolean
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
  sourceTerms: SpokenTable
  spokenLower: Set<string>
  /** Configured readings (words and letter names); rules never re-spell them. */
  spokenValues: Set<string>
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

/**
 * Inject a pack for a language tag (tests, embedders) and drop the cached
 * engine so the next lookup rebuilds from it. The curated JSON files stay
 * untouched.
 */
export function registerSpeechPack(language: string, pack: PronunciationPack): void {
  const key = packKey(language)
  PACKS[key] = pack
  engines.delete(key)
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

const escapeClassChar = (value: string): string => value.replace(/[\\\]^-]/g, "\\$&")
const charClassOf = (letters: string[]): string => letters.map(escapeClassChar).join("")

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
  const dictionary = { ...pack.words }
  const words = Object.keys(dictionary).sort(byLength)
  const terms = words.map((key) => spokenWord(key, dictionary[key]))
  // Abbreviation marks are pack data (`abbreviations.marks`): a word key
  // ending with any accepted mark is an abbreviation. Without the section no
  // key is an abbreviation — the engine holds no mark set of its own.
  const marks = pack.abbreviations?.marks ?? []
  const abbreviationKeys = words.filter((key) => marks.some((mark) => key.endsWith(mark))).sort(byLength)
  return {
    pack,
    before: compileTerms([], "giu"),
    after: compileTerms(terms, "giu"),
    abbreviations: compileTerms(abbreviationKeys.map((key) => spokenWord(key, dictionary[key])), "giu"),
    spellings: compileTerms([], "giu"),
    sourceTerms: compileTerms(terms, "giu"),
    inlinePhrases: compileTerms(words.filter((key) => key.includes(" ")).map((key) => {
      const term = spokenWord(key, dictionary[key])
      return { ...term, source: term.source.replace(/ +/g, "[\\s_]+") }
    }), "giu"),
    spokenLower: new Set(words.map((key) => key.toLowerCase())),
    spokenValues: new Set([
      ...Object.values(dictionary).flatMap((spoken) => String(spoken).split(/\s+/)),
      ...Object.values(pack.letters),
    ].map((spoken) => spoken.toLowerCase())),
  }
}

/** Whole-word readings win; inner word entries are not structures. */
export function rewriteUncuratedSource(text: string, engine: SpeechEngine, pattern: RegExp, rewrite: (match: RegExpExecArray) => string): string {
  const known = [...text.matchAll(engine.sourceTerms.pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    partial: [...engine.sourceTerms.terms].some(([name, term]) => match.groups?.[name] !== undefined && term.protectPartial),
  }))
  let out = ""
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    out += text.slice(cursor, match.index)
    const end = match.index + match[0].length
    const protectedSource = known.some((range) => range.partial
      ? range.start < end && range.end > match.index
      : range.start <= match.index && range.end >= end)
    out += protectedSource ? match[0] : rewrite(match)
    cursor = end
  }
  return out + text.slice(cursor)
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

/**
 * Protect whole-word dictionary readings from the unit pass: the curated
 * priority wins over unit consumption (`5 b` with `words.b` stays a word for
 * the dictionary), without reinterpreting the reading — the dictionary pass
 * still reads it afterwards. The markers are private-use characters: they
 * contain neither letters nor numbers, so the unit patterns and the native
 * normalizer leave them intact.
 */
export function withCuratedReadingsProtected(text: string, engine: SpeechEngine, run: (source: string) => string): string {
  const saved: string[] = []
  let marker = "\uE300"
  while (text.includes(marker)) marker += "\uE300"
  const masked = text.replace(engine.sourceTerms.pattern, (match) => {
    const index = saved.push(match) - 1
    return marker + String(index).replace(/\d/g, (digit) => String.fromCharCode(0xE310 + Number(digit))) + "\uE301"
  })
  return run(masked).replace(new RegExp(`${escapeRegExp(marker)}[\\uE310-\\uE319]+\\uE301`, "g"), (key) => {
    const digits = key.slice(marker.length, -1).replace(/[\uE310-\uE319]/g, (c) => String(c.charCodeAt(0) - 0xE310))
    return saved[Number(digits)]
  })
}

/**
 * One shared terminal protection for curated phrase readings: the phrase
 * table recognizes curated phrases on the source, their readings are
 * rendered once behind letter- and number-free placeholders, and every
 * later pass — classification, normalization, the dictionary and the
 * separators sanitizer — runs against the placeholders, never against the
 * freshly rendered reading. The restore happens only after the relevant
 * preparation, so a reading is terminal: it never triggers another
 * substitution (a reading that looks like another dictionary key does not
 * cascade), and a `preserveCase` phrase keeps its exact source curation.
 * The same definition serves the pipeline and the word-level helper — one
 * table, one mechanism, no local variant and no second classifier.
 */
export function withRenderedPhrasesProtected(text: string, language: string, run: (source: string) => string): string {
  const engine = speechEngine(language)
  if (!engine) return run(text)
  const saved: string[] = []
  let marker = "\uE400"
  while (text.includes(marker)) marker += "\uE400"
  const masked = text.replace(engine.inlinePhrases.pattern, (match: string, ...rest: unknown[]) => {
    const groups = rest[rest.length - 1] as Record<string, string | undefined>
    for (const [name, term] of engine.inlinePhrases.terms) {
      if (groups[name] === undefined) continue
      // A `preserveCase` reading IS the matched source: keep its exact
      // curation instead of re-reading the term's spoken form.
      saved.push(term.preserveCase ? match : term.spoken ?? match)
      return marker + String(saved.length - 1).replace(/\d/g, (digit) => String.fromCharCode(0xE410 + Number(digit))) + "\uE401"
    }
    return match
  })
  return run(masked).replace(new RegExp(`${escapeRegExp(marker)}[\\uE410-\\uE419]+\\uE401`, "g"), (key) => {
    const digits = key.slice(marker.length, -1).replace(/[\uE410-\uE419]/g, (c) => String(c.charCodeAt(0) - 0xE410))
    return saved[Number(digits)]
  })
}

export function applyTerms(text: string, table: SpokenTable, render: (spoken: string) => string = (spoken) => spoken): string {
  return text.replace(table.pattern, (match: string, ...rest: unknown[]) => {
    const groups = rest[rest.length - 1] as Record<string, string | undefined>
    for (const [name, term] of table.terms) {
      if (groups[name] === undefined) continue
      const spoken = term.spoken ?? match
      if (term.preserveCase) return match
      const offset = rest[rest.length - 3] as number
      // Partial contextual matches, such as cores in 2cores, must not leave
      // their spoken replacement glued to a quantity that WASM cannot read.
      const separator = /\d/.test(text[offset - 1] ?? "") && /^\p{L}/u.test(spoken) ? " " : ""
      return separator + render(spoken)
    }
    return match
  })
}

const renderedTables = new WeakMap<SpeechEngine, RegExp>()

/** Spoken outputs are terminal, not dictionary input on the next preparation.
 * Protect multiword and phonetic readings (e.g. "post scriptum", "ˈprīvit"), without
 * hiding ordinary single-word source or swallowing neighboring quantities.
 */
export function withRenderedReadingsProtected(text: string, language: string, run: (source: string) => string): string {
  const engine = speechEngine(language)
  if (!engine) return run(text)
  let pattern = renderedTables.get(engine)
  if (!pattern) {
    // What marks a reading as phonetic notation is pack data: the universal
    // phonetic Unicode blocks always count, the pack's notation characters
    // and respelling digraphs join them when the pack defines them — the
    // engine holds no digraph list of its own.
    const respelling = engine.pack.respelling
    const notation = new RegExp(`[\\u0250-\\u02af\\u035d-\\u035fˈˌ${charClassOf(respelling?.notationCharacters ?? [])}]`, "u")
    const digraphs = respelling?.digraphs ?? []
    const readings = Object.values(engine.pack.words)
      .map((s) => s.trim()).filter((s) => s.includes(" ")
        || notation.test(s)
        || (/[a-z]/u.test(s) && digraphs.some((digraph) => s.includes(digraph))))
    pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${[...new Set(readings)].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`, "giu")
    renderedTables.set(engine, pattern)
  }
  const saved: string[] = []
  let marker = "\uE100"
  while (text.includes(marker)) marker += "\uE100"
  const masked = text.replace(pattern, (match) => {
    const index = saved.push(match) - 1
    return marker + String(index).replace(/\d/g, (d) => String.fromCharCode(0xE110 + Number(d))) + "\uE101"
  })
  return run(masked).replace(new RegExp(`${marker}[\\uE110-\\uE119]+\\uE101`, "g"), (key) => {
    const digits = key.slice(marker.length, -1).replace(/[\uE110-\uE119]/g, (c) => String(c.charCodeAt(0) - 0xE110))
    return saved[Number(digits)]
  })
}

/** Early abbreviation readings are final, not new source for later tables. */
export function withAbbreviationsProtected(text: string, language: string, run: (source: string) => string, policy?: TokenPolicy): string {
  const engine = speechEngine(language)
  if (!engine) return run(text)
  const saved = new Map<string, string>()
  let marker = "\uE000"
  while (text.includes(marker)) marker += "\uE000"
  const masked = withAbbreviationReadings(text, engine, (spoken) => {
    // Private-use characters contain neither letters nor numbers: all later
    // classifiers and the native normalizer leave them intact.
    const key = marker + String(saved.size).replace(/\d/g, (digit) => String.fromCharCode(0xE010 + Number(digit))) + "\uE001"
    saved.set(key, spoken)
    return key
  }, policy)
  return run(masked).replace(new RegExp(`${marker}[\\uE010-\\uE019]+\\uE001`, "g"), (key) => saved.get(key) ?? key)
}

function withAbbreviationReadings(text: string, engine: SpeechEngine, render: (spoken: string) => string, policy?: TokenPolicy): string {
  // Keep file extensions and URL punctuation out of the abbreviation table.
  return withSymbolsProtected(text, (source) => applyTerms(source, engine.abbreviations, render), policy)
}

/** Expand only the abbreviation entries, before separators become pauses. */
export function applyAbbreviations(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  return engine ? applyTerms(text, engine.abbreviations) : text
}

/** Recognize curated phrases before inline pauses. */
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
  // Unit symbols keep their casing so `expandUnits` can read them whole. The
  // unit plural reads the pack's configured suffix (lexical.pluralSuffix) —
  // absent lexical data means no suffix, never a hardcoded "s".
  const units = engine.pack.units
  const unitKeys = [...Object.keys(units.storage), ...Object.keys(units.rates), ...Object.keys(units.durations), ...Object.keys(units.speeds)]
  const plural = engine.pack.lexical?.pluralSuffix ?? ""
  if (unitKeys.some((key) => {
    const unit = key.toLowerCase()
    return unit === lower || (plural !== "" && `${unit}${plural}` === lower)
  })) return word
  if (!/^[a-z]/.test(word) || !/[a-z0-9][A-Z]/.test(word)) return word
  return word
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
}

/**
 * The engine-driven splitter — ONE definition, no language re-resolution.
 * The selected engine decides directly, so the pack's declared language (the
 * normalizer target) never re-resolves the selection, the dictionary or the
 * policy. The public facade below resolves the selection at the boundary
 * only; inside the pipeline the policy passes the engine it holds.
 */
export function splitCamelWordsWithEngine(text: string, engine: SpeechEngine): string {
  return text.replace(/(?<![\p{L}\p{N}])[a-z][\p{L}\p{N}]*/gu, (word) => camelWord(word, engine))
}

/**
 * camelCase identifiers are spoken as words, in every language with a pack.
 * Curated terms stay whole, and words that start uppercase (ARMv7, HTTPServer,
 * PyTorch) are left for the acronym rules. Runs include
 * accented letters, so the `pr` of `pré` is never treated as a word. The
 * central default applies only at the boundary (the omitted parameter): an
 * EXPLICIT tag without a pack takes no camel decision — never a built-in
 * table standing in for the missing one, the same bare-path contract as the
 * classifier. Inside the pipeline the policy does NOT come through here: it
 * passes the selected engine directly (splitCamelWordsWithEngine), because
 * the pack's declared language names the normalizer target, not the
 * splitter's selection.
 */
export function splitCamelWords(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  return splitCamelWordsWithEngine(text, engine)
}
