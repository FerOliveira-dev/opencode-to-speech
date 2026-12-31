import { createRatePatterns, decadePattern, LEAD_PUNCTUATION, TRAIL_PUNCTUATION, separateRateIdentifier, splitRateList } from "./paths.ts"
import { normalizedQuantity, quantitySource, separatorClass } from "./numbers.ts"
import { speechEngine } from "./pronunciations.ts"
import type { DecadesPack, NumbersPack } from "./pronunciations.ts"
import type { SpeechRuleOptions } from "./types.ts"

/** Units and the words that connect them, kept in the language pack. */
export interface UnitPack {
  /** Glue between a quantity and its time unit: `MB/s` -> "megabytes por segundo". */
  per: string
  /** Prefix before a version number: `v1.2` -> "versão 1 ponto 2". */
  version: string
  /** Decimal separator spoken as a word. */
  point: string
  /** Label announced before an endpoint port (`10.0.0.1:3306`). */
  port?: string
  /** Range connector: `2–4` -> "2 a 4". */
  range: string
  /** Multiplier suffix: `2x` -> "2 vezes". */
  multiplier: string
  /** Symbols the native normalizer reads but the pack does not enumerate
   * (`5kg` -> "cinco quilogramas"). Vocabulary only: no pronunciation is
   * invented here; the normalizer produces the spoken form. */
  nativeSymbols?: string[]
  /** Storage units and their singular/plural forms. */
  storage: Record<string, [string, string]>
  /** Throughput symbols that already contain "per second". */
  rates: Record<string, [string, string]>
  /** Duration units and their singular/plural forms. */
  durations: Record<string, [string, string]>
  /** Speed units: singular, plural and the time unit after "por". */
  speeds: Record<string, [string, string, string]>
  /** Time words accepted after a rate slash. */
  rateTimes: Record<string, string>
  /** Short rate tokens and their spoken plural. */
  rateLeft: Record<string, string>
  /** Countable nouns that make `x/time` a rate. */
  rateCountable: string[]
}

/** True for exactly one, including the decimal zero tails the pack's own
 * separators allow (`1,0`, `1.0`), but not a grouped thousands value. The
 * tail reads the pack's target decimal separator; without data only the bare
 * unit is one — nothing locale-specific is invented. */
const NEUTRAL_ONE = /^[-+]?1$/
const oneCache = new WeakMap<NumbersPack, RegExp>()

function isOne(value: string, numbers?: NumbersPack): boolean {
  let pattern = NEUTRAL_ONE
  if (numbers) {
    pattern = oneCache.get(numbers) ?? new RegExp(`^[-+]?1(?:${escapeRegExp(numbers.decimalSeparator)}0+)?$`)
    oneCache.set(numbers, pattern)
  }
  return pattern.test(normalizedQuantity(value, numbers))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Alternatives from longest to shortest, so `TiB` wins over `B`. */
function alternatives(keys: string[]): string {
  return [...keys].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")
}

/**
 * Decade notation is the ONE pack-driven rule (`decadePattern`): the
 * centuries, the end digit and the suffix decide what announces a decade
 * (`1990s`, `2020s`); the suffix is silent. Every other `<year>s` is a
 * quantity with a duration unit and reaches the duration rules below.
 * Without the section there is no decade convention — the suffix reads
 * structurally, never as a hidden locale mark. No pass re-decides it.
 */
function expandDecades(text: string, decades: DecadesPack | undefined, numbers: NumbersPack | undefined): string {
  const pattern = decadePattern(decades)
  return pattern ? text.replace(pattern, (_, year: string) => normalizedQuantity(year, numbers)) : text
}

/**
 * Rewrites units and versions into plain words before number normalization.
 * Standardizes numeric separators so tts-normalize stays the single source of
 * number spelling. Unit names, rate words and connectors come from the
 * language pack.
 */
export function expandUnits(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  const units = engine.pack.units
  // ONE numerical grammar for the whole pass: every quantity decision below
  // reads the same pack data (or the neutral structural shape without it).
  const numbers = engine.pack.numbers
  const rate = createRatePatterns(units, numbers)
  let out = expandDecades(text.replace(/\S+/g, (token) => separateRateIdentifier(token, rate)), engine.pack.decades, numbers)
  // A decimal fragment glues onto a quantity, but a fragment must never be
  // mistaken for a NEW quantity. The glue characters come from the pack's
  // grammar; without data the structural rule applies (a digit glued after
  // punctuation never starts a quantity) — no locale character is assumed.
  // Dots still protect file suffixes.
  const quantityStart = numbers
    ? String.raw`(?<![\p{L}\p{N}_.])(?<!\d[${separatorClass(numbers)}])`
    : String.raw`(?<![\p{L}\p{N}_.])(?<!\d[^\p{L}\p{N}])`
  const quantity = quantitySource(numbers)
  const rangeUnits = alternatives([
    ...Object.keys(units.storage), ...Object.keys(units.rates),
    ...Object.keys(units.durations), ...Object.keys(units.speeds),
  ])
  // Resolve numeric ranges before a dash can become a sign or an inline pause.
  // The decimal tail lookahead reads the pack's grammar; without data only
  // the structural boundary applies.
  const decimalTail = numbers ? `|[${separatorClass(numbers)}]\\d` : ""
  const rangePattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_./])(${quantity})\s*[-–—]\s*(${quantity})(?:(?![\p{L}\p{N}_]${decimalTail})|(?=(?:${rangeUnits})(?![\p{L}\p{N}_])))`,
    "gu",
  )
  out = out.replace(rangePattern, (_, start: string, end: string) =>
    `${normalizedQuantity(start, numbers)} ${units.range} ${normalizedQuantity(end, numbers)}`)

  const speedPattern = new RegExp(
    String.raw`${quantityStart}(?:(${quantity})\s*)?(${alternatives(Object.keys(units.speeds))})(?![\p{L}\p{N}_\/])`,
    "giu",
  )
  out = out.replace(speedPattern, (_, number: string | undefined, unit: string) => {
    const [singular, plural, per] = units.speeds[unit.toLowerCase()]
    return `${number ? `${normalizedQuantity(number, numbers)} ` : ""}${number && isOne(number, numbers) ? singular : plural} ${units.per} ${per}`
  })

  const storagePattern = new RegExp(
    String.raw`${quantityStart}(${quantity})\s*(${alternatives(Object.keys(units.storage))})(?:/(${alternatives(Object.keys(units.rateTimes))}))?(?![\p{L}\p{N}_/])`,
    "gu",
  )
  const ratesPattern = new RegExp(
    String.raw`${quantityStart}(?:(${quantity})\s*)?(${alternatives(Object.keys(units.rates))})(?![\p{L}\p{N}_])`,
    "gu",
  )
  out = out.replace(ratesPattern, (_, number: string | undefined, unit: string) => {
    const [singular, plural] = units.rates[unit]
    return `${number ? `${normalizedQuantity(number, numbers)} ` : ""}${number && isOne(number, numbers) ? singular : plural}`
  })
  out = out.replace(storagePattern, (_, number: string, unit: string, suffix: string | undefined) => {
    const [singular, plural] = units.storage[unit]
    return `${normalizedQuantity(number, numbers)} ${isOne(number, numbers) ? singular : plural}${suffix ? ` ${units.per} ${units.rateTimes[suffix]}` : ""}`
  })

  // Preserve exact-case symbols such as MB/Mb while accepting unambiguous
  // mixed-case plurals (for example kFlops) through their configured stem:
  // the plural shape is the pack's `lexical.pluralSuffix` — absent lexical
  // data means no plural recognition, never a hardcoded "s".
  const plural = engine.pack.lexical?.pluralSuffix ?? ""
  const resolveStorage = (unit: string): string | undefined => {
    if (Object.hasOwn(units.storage, unit)) return unit
    const lower = unit.toLowerCase()
    const stem = plural !== "" && lower.endsWith(plural) ? lower.slice(0, -plural.length) : lower
    const matches = Object.keys(units.storage).filter((key) => {
      const keyLower = key.toLowerCase()
      return keyLower === lower || (stem !== lower && keyLower === stem)
    })
    return matches.length === 1 ? matches[0] : undefined
  }
  const storageFallbackPattern = new RegExp(
    String.raw`${quantityStart}(${quantity})\s*([\p{L}]+)(?:/(${alternatives(Object.keys(units.rateTimes))}))?(?![\p{L}\p{N}_/])`,
    "gu",
  )
  out = out.replace(storageFallbackPattern, (full: string, number: string, unit: string, suffix: string | undefined) => {
    const key = resolveStorage(unit)
    if (!key) return full
    const [singular, plural] = units.storage[key]
    return `${normalizedQuantity(number, numbers)} ${isOne(number, numbers) ? singular : plural}${suffix ? ` ${units.per} ${units.rateTimes[suffix]}` : ""}`
  })

  // A unit symbol on its own (`Kb`, `MB`, `TiB`) is still a unit, not letters
  // to spell. One-letter symbols are left alone because they are too likely
  // to be variables.
  const bareStoragePattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_./\\-])(${alternatives(Object.keys(units.storage))})(?![\p{L}\p{N}_/\\-])`,
    "gu",
  )
  out = out.replace(bareStoragePattern, (unit: string, key: string) => {
    if (key.length < 2) return unit
    return units.storage[key][0]
  })

  const durationPattern = new RegExp(
    // Decades ending in zero are already consumed by expandDecades above;
    // the single decade decision lives in `decadePattern`.
    String.raw`${quantityStart}(${quantity})\s*(${alternatives(Object.keys(units.durations))})(?![\p{L}\p{N}_])`,
    "gu",
  )
  // The sequence boundary comes from the pack data, not from a word
  // heuristic: a duration sequence continues while the text chains another
  // duration unit after the digits (`5 s 2 min`, `10 h 30 min`); anything
  // else ends the sequence — end, punctuation or prose (`10 h 30 amanhã`).
  const durationContinues = new RegExp(
    String.raw`^\s*(${alternatives(Object.keys(units.durations))})(?![\p{L}\p{N}_])`,
    "u",
  )
  out = out.replace(durationPattern, (full: string, number: string, unit: string, offset: number, source: string) => {
    // A duration unit whose bare-quantity tail ENDS the sequence is a
    // clock-sequence candidate: the shared clock recognizer decides — the
    // native normalizer owns time writing, so its grammar is the one
    // sequence recognition shared by every pass. If it reads the sequence
    // as a clock it consumes the unit (`10 h 30`, also inside a sentence);
    // otherwise (`5 s 30`) the sequence is a duration and every unit
    // speaks. The limit is the sequence, not the whole speech: a natural
    // suffix after it does not veto the clock (`Reunião às 10 h 30
    // amanhã`), and a chained unit keeps it a duration (`10 h 30 min`).
    // The tail digits end at a real sequence boundary — end, whitespace,
    // or punctuation not glued to a word (`30,min` is intra-token glue:
    // the normalizer's clock reading does not survive it).
    const rest = source.slice(offset + full.length)
    const tail = /^\s+\d+(?![\p{L}\p{N}]|[^\s\p{L}\p{N}]+\p{L})/u.exec(rest)
    if (tail && options.normalize && !durationContinues.test(rest.slice(tail[0].length))) {
      const spoken = options.normalize(`${number} ${unit} ${tail[0].trim()}`)
      const unitStands = new RegExp(String.raw`(?<![\p{L}\p{N}])${escapeRegExp(unit)}(?![\p{L}\p{N}])`, "u").test(spoken)
      if (!unitStands) return full
    }
    const [singular, plural] = units.durations[unit]
    return `${normalizedQuantity(number, numbers)} ${isOne(number, numbers) ? singular : plural}`
  })

  const versionPattern = new RegExp(
    String.raw`(?<![\w])(${escapeRegExp(units.version)}\s+)?v(\d+(?:\.\d+)*)(?![\w]|\.\d)`,
    "gi",
  )
  out = out.replace(versionPattern, (_, prefix: string | undefined, version: string) => {
    return `${prefix ?? `${units.version} `}${version.split(".").join(` ${units.point} `)}`
  })

  const rateToken = new RegExp(String.raw`^([^/\\\s]+)\/(${alternatives(Object.keys(units.rateTimes))})$`, "iu")
  const compactRateLeft = new RegExp(String.raw`^(${quantity})(${alternatives([...Object.keys(units.rateLeft), ...units.rateCountable])})$`, "iu")
  const rateCountable = new Set(units.rateCountable.map((word) => word.toLowerCase()))
  const knownRate = (left: string, time: string): boolean =>
    /\d/.test(left) ||
    Object.hasOwn(units.storage, left) ||
    Object.hasOwn(units.rateLeft, left.toLowerCase()) ||
    rateCountable.has(left.toLowerCase()) ||
    Object.hasOwn(units.speeds, `${left}/${time}`.toLowerCase())

  // Whatever is left of `X/<time>` (the numbers and storage forms above already ran).
  const expandRate = (token: string): string => {
    const lead = token.match(LEAD_PUNCTUATION)?.[0] ?? ""
    const trail = token.match(TRAIL_PUNCTUATION)?.[0] ?? ""
    const bare = token.slice(lead.length, token.length - trail.length)
    const match = rateToken.exec(bare)
    if (!match) return token
    const [, left, time] = match
    if (!knownRate(left, time)) return token
    const compact = compactRateLeft.exec(left)
    const noun = compact?.[2] ?? left
    const spokenNoun = units.storage[noun]?.[1] ?? units.rateLeft[noun.toLowerCase()] ?? noun
    const spokenLeft = compact ? `${normalizedQuantity(compact[1], numbers)} ${spokenNoun}` : spokenNoun
    return `${lead}${spokenLeft} ${units.per} ${units.rateTimes[time.toLowerCase()]}${trail}`
  }
  out = out.replace(/\S+/g, (token) => splitRateList(token, rate).map(expandRate).join(""))

  if (options.multiplier !== false) {
    const multiplierPattern = new RegExp(String.raw`${quantityStart}(${quantity})\s*[x×](?![\p{L}\p{N}_]|\.[\p{L}\p{N}])`, "gu")
    out = out.replace(multiplierPattern, (_, number: string) => `${normalizedQuantity(number, numbers)} ${units.multiplier}`)
  }

  return out
}
