import { buildTokenPolicy } from "./policy.ts"
import { wordRecognizerFor } from "./word-shape.ts"
import { numericRole } from "./numbers.ts"
import type { LexicalPack, SpeechEngine } from "./pronunciations.ts"
import type { TokenPolicy } from "./tokens.ts"
import type { UnitPack } from "./units.ts"

const LETTER_RUN = /[\p{L}\p{N}]+/gu
const UPPER_CASE = /\p{Lu}/u
const LOWER_CASE = /\p{Ll}/u
const HEX_RUN = /^[0-9A-F]+$/u

/** One shared component split for mixed letter/digit runs: the classifier's
 * identifier branch and the lexical shape decision decompose a mixed run the
 * same way, so no helper spells a complete numeric component digit by digit
 * and no concurrent detector re-decides a component. */
export const RUN_COMPONENTS = /\p{L}+|\d+|[^\p{L}\d]+/gu

interface CompiledLexical {
  /** Unanchored vowel test (either case). */
  vowel: RegExp
  /** Single-character vowel test (either case). */
  loneVowel: RegExp
  /** Single candidate letter, in either case — the pack's alphabet decides. */
  singleLetter: RegExp
  /** Uppercase run of the pack's alphabet with digits and the optional
   * plural suffix: the acronym shape rules apply to these runs only — a
   * run with a letter outside the pack's alphabet is never an acronym. */
  uppercaseRun: RegExp
  /** A pure run of the pack's uppercase letters. */
  uppercaseLetterRun: RegExp
  /** Candidate run: at least the minimum length, all lowercase candidates. */
  candidateLowerRun: RegExp
  /** Candidate run: exactly the minimum length, either case. */
  candidateExactRun: RegExp
  pluralSuffix: string
  loneLetterMax: number
  wordShapedMin: number
  hexRunMin: number
}

/** A policy without lexical data gets the vacuous set: the engine applies
 * no letter heuristic it cannot read from the selected pack, and never
 * falls back to a built-in alphabet or constant standing in for one. */
const VACUOUS_LEXICAL: CompiledLexical = {
  vowel: /(?!)/u,
  loneVowel: /(?!)/u,
  singleLetter: /(?!)/u,
  uppercaseRun: /(?!)/u,
  uppercaseLetterRun: /(?!)/u,
  candidateLowerRun: /(?!)/u,
  candidateExactRun: /(?!)/u,
  pluralSuffix: "",
  loneLetterMax: -1,
  wordShapedMin: Number.POSITIVE_INFINITY,
  hexRunMin: Number.POSITIVE_INFINITY,
}

const lexicalCache = new WeakMap<LexicalPack, CompiledLexical>()

const escapeClass = (value: string): string => value.replace(/[\\\]^-]/g, "\\$&")
const charClass = (letters: string[]): string => letters.map(escapeClass).join("")
const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Compile the selected pack's lexical policy once per pack object: the
 * inventories and heuristic parameters become the generic Unicode regexes
 * every letter decision reads. */
function lexicalData(lexical: LexicalPack | undefined): CompiledLexical {
  if (!lexical) return VACUOUS_LEXICAL
  let compiled = lexicalCache.get(lexical)
  if (!compiled) {
    const vowels = charClass(lexical.vowels)
    const lower = charClass(lexical.candidateLetters)
    const upper = charClass([...new Set(lexical.candidateLetters.map((letter) => letter.toUpperCase()))])
    const anyCase = charClass([...lexical.candidateLetters, ...lexical.candidateLetters.map((letter) => letter.toUpperCase())])
    const min = lexical.candidateMinRun
    // The plural suffix is ONE optional group: a multi-character suffix stays
    // whole (`(?:en)?`), never a half-optional tail (`en?`).
    const plural = lexical.pluralSuffix ? `(?:${escapeLiteral(lexical.pluralSuffix)})?` : ""
    compiled = {
      vowel: new RegExp(`[${vowels}]`, "iu"),
      loneVowel: new RegExp(`^[${vowels}]$`, "iu"),
      singleLetter: new RegExp(`^[${anyCase}]$`, "u"),
      uppercaseRun: new RegExp(`^[${upper}\\p{N}]+${plural}$`, "u"),
      uppercaseLetterRun: new RegExp(`^[${upper}]+$`, "u"),
      candidateLowerRun: new RegExp(`^[${lower}]{${min},}$`, "u"),
      candidateExactRun: new RegExp(`^[${anyCase}]{${min}}$`, "u"),
      pluralSuffix: lexical.pluralSuffix,
      loneLetterMax: lexical.loneLetterMax,
      wordShapedMin: lexical.wordShapedMin,
      hexRunMin: lexical.hexRunMin,
    }
    lexicalCache.set(lexical, compiled)
  }
  return compiled
}

/**
 * Unit vocabulary as lowercase keys. One definition shared by the lexical
 * spelling decision and the language policy, so `known` and the letter rules
 * never disagree about which symbols are units.
 */
export function unitKeysOf(units: UnitPack): Set<string> {
  return new Set([
    ...Object.keys(units.storage), ...Object.keys(units.rates),
    ...Object.keys(units.durations), ...Object.keys(units.speeds),
    ...Object.keys(units.rateTimes), ...Object.keys(units.rateLeft), ...units.rateCountable,
  ].map((key) => key.toLowerCase()))
}

export function lowercaseRunNeedsLetters(token: string, engine: SpeechEngine): boolean {
  const lexical = engine.pack.lexical
  const recognizesWord = wordRecognizerFor(lexical)
  if (!recognizesWord) return false
  // The pack's letter inventory and minimum run decide what is a spelling
  // candidate: the engine holds no alphabet of its own.
  const compiled = lexicalData(lexical)
  if (!compiled.candidateLowerRun.test(token) && !compiled.candidateExactRun.test(token)) return false
  // Only letter runs are spelling candidates: punctuation, digits and mixed
  // tokens keep their structural reading (`~/`, `12`, `a-` never become letters).
  const lower = token.toLowerCase()
  if (engine.spokenLower.has(lower) || engine.spokenValues.has(lower) || unitKeysOf(engine.pack.units).has(lower)) return false
  if (recognizesWord(token)) return false
  return token.length <= compiled.loneLetterMax || !compiled.vowel.test(token)
}

/** One shared single-letter decision: the selected pack's letter inventory
 * (in either case) decides what counts as a lone letter — the classifier's
 * routing and the lexical shape decision ask the same question. */
export function isSingleLetter(text: string, policy: TokenPolicy): boolean {
  return lexicalData(policy.lexical).singleLetter.test(text)
}

/**
 * The one shared component decision for a mixed letter/digit run, used by
 * the classifier's identifier branch and by the lexical shape decision:
 * complete numeric components take the numeric decision (the shared
 * normalizer — never digit-by-digit spelling), lone letters take the
 * letter-name decision, known and word-shaped runs stay whole.
 */
export function shapeRunComponent(run: string, policy: TokenPolicy): string {
  const spell = policy.spell ?? ((token: string) => token)
  const normalize = policy.normalize ?? ((token: string) => token)
  if (/^\d+$/.test(run)) return normalize(run)
  // Inside a mixed identifier, fragments and lone letters become letter
  // names; runs with the language's word shape stay words. A lone letter is
  // a letter fragment, never a unit symbol, even when it is also one; a
  // curated dictionary reading still wins over the letter name.
  if (lexicalData(policy.lexical).singleLetter.test(run)) {
    return policy.pronounced?.(run) ? run : spell(run)
  }
  if (policy.known?.(run)) return run
  // Uppercase runs take the one acronym decision (short or vowel-less
  // runs are letter names, word-shaped runs stay words). The run qualifies
  // with the pack's uppercase alphabet — a letter outside it is never an
  // acronym.
  if (lexicalData(policy.lexical).uppercaseLetterRun.test(run)) return shapeLetterRuns(run, policy)
  if (policy.word?.(run)) return run
  return spell(run)
}

/**
 * The single letter/acronym identification point. One pass over the letter
 * runs of a token applies, in order: the pack's phrase protection; a lone
 * vowel is a function word; a lone consonant takes its configured name;
 * uppercase runs follow the acronym shape rules with the pack's inventories,
 * lengths and plural suffix; lowercase runs use the shared spelling
 * decision. An uppercase mixed run (letters + digits) is decomposed by the
 * one shared component decision (`shapeRunComponent`), so complete numeric
 * components are never spelled digit by digit; lowercase mixed runs keep
 * their structural reading, because the spelling decision never decomposes
 * them. The classifier calls this on source tokens; word-level helpers delegate
 * to it instead of keeping their own regexes. A letter run right after a
 * quantity is a unit symbol (`1 h`, `5 km`) and stays intact for the unit
 * and normalization passes; the check is local to the text passed in.
 */
export function shapeLetterRuns(text: string, policy: TokenPolicy): string {
  const spell = policy.spell ?? ((token: string) => token)
  const lexical = lexicalData(policy.lexical)
  // Shared phrase protection: a token inside a dictionary phrase match keeps
  // its shape until the phrase itself is replaced, so `APP` in `APP STORE`
  // is never spelled letter by letter. Every run consults it before the
  // letter decision — the canonical table, the canonical priority point.
  let ranges: { start: number; end: number }[] | undefined
  const inPhrase = (start: number, length: number): boolean => {
    if (!policy.phrases) return false
    ranges ??= [...text.matchAll(policy.phrases)].map((match) => ({
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
    }))
    return ranges.some((range) => start >= range.start && start + length <= range.end)
  }
  const shapeRun = (run: string, offset: number): string => {
    const after = text.slice(offset + run.length, offset + run.length + 1)
    // Quantity context: a letter run directly after a quantity token is a
    // unit symbol (`1 h`, `5 km`) and stays intact for the unit and
    // normalization passes. The preceding token must itself be a quantity —
    // never a fragment that merely ends in a digit (`file42 b`).
    const previousToken = text.slice(0, offset).trimEnd().match(/\S+$/u)?.[0] ?? ""
    // The same central numeric-role query the classifier uses: a pure
    // quantity licenses the unit symbol, a version/clock/decade fragment
    // that merely ends in a digit never does. The pack's numerical grammar
    // decides what a quantity is.
    const afterQuantity = numericRole(previousToken, policy.numbers) === "quantity"
    if (lexical.uppercaseRun.test(run) && UPPER_CASE.test(run)) {
      // Uppercase run: the acronym shape rules. A lone uppercase letter is a
      // function word (vowel) or its letter name; unit symbols never stand
      // alone in prose, so the known check applies to longer runs only. A
      // curated dictionary reading wins over the letter name.
      const plural = lexical.pluralSuffix !== "" && run.endsWith(lexical.pluralSuffix)
      const base = plural ? run.slice(0, -lexical.pluralSuffix.length) : run
      if (base.length > 1 && policy.known?.(run)) return run
      if (base.length === 1 && policy.pronounced?.(run)) return run
      if (base.length === 1 && afterQuantity) return run
      if (base.length === 1 && lexical.loneVowel.test(base)) return run
      if (base.length === 1 && after.startsWith("$")) return run
      if (base.length >= lexical.hexRunMin && HEX_RUN.test(base)) return run
      if (base.length >= lexical.wordShapedMin && !/\d/u.test(base) && lexical.vowel.test(base)) return run
      // A mixed uppercase run (letters + digits) takes the one shared
      // component decision: complete numeric components go through the
      // numeric decision — never digit by digit — and letter components
      // through the one letter decision. Pure uppercase runs keep the
      // acronym spelling.
      if (/\p{L}/u.test(base) && /\d/u.test(base)) {
        const shaped = (base.match(RUN_COMPONENTS) ?? []).map((part) => shapeRunComponent(part, policy)).join(" ")
        return plural ? `${shaped}${lexical.pluralSuffix}` : shaped
      }
      return `${spell(base)}${plural ? lexical.pluralSuffix : ""}`
    }
    // A lone lowercase consonant is read by its letter name and a lone vowel
    // is a function word, before any known check; a curated dictionary
    // reading still wins over the letter name. The lone-letter decision reads
    // the pack's letter inventory (`singleLetter`): a pack without lexical
    // data gets no lone-letter heuristic at all — a true no-op, never a
    // built-in alphabet standing in for the missing pack.
    if (run.length === 1 && LOWER_CASE.test(run) && lexical.singleLetter.test(run)) {
      if (lexical.loneVowel.test(run)) return run
      if (policy.pronounced?.(run)) return run
      return afterQuantity ? run : spell(run)
    }
    if (policy.known?.(run)) return run
    if (afterQuantity) return run
    // Spelled lowercase runs keep their own pause, as the letter rules always
    // did; words and units stay untouched.
    if (policy.spelling?.(run)) return ` ${spell(run)} `
    return run
  }
  return text.replace(LETTER_RUN, (run: string, offset: number) => {
    if (/^\d+$/u.test(run)) return run
    // Canonical phrase precedence, consulted before any letter decision: a
    // run inside a dictionary phrase match keeps its shape — the same table
    // and the same priority point the pipeline uses — until the phrase
    // itself is replaced. The letter pass never decomposes a curated phrase,
    // so the phrase pronunciation survives every word-level entry.
    if (inPhrase(offset, run.length)) return run
    return shapeRun(run, offset)
  })
}

/**
 * Word-level entry point for the lowercase letter rules. The decision itself is
 * the one shared shape pass, driven by the selected pack's lexical policy;
 * the helper keeps its public signature and adds no policy of its own.
 */
export function applyLowercaseLetterRules(text: string, engine: SpeechEngine): string {
  return shapeLetterRuns(text, buildTokenPolicy(engine))
}
