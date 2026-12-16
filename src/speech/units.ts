import { LEAD_PUNCTUATION, TRAIL_PUNCTUATION, separateRateIdentifier, splitRateList } from "./paths"
import { normalizedQuantity, QUANTITY_SOURCE } from "./numbers"
import { speechEngine } from "./pronunciations"
import type { SpeechRuleOptions } from "./types"

/** Units and the words that connect them, kept in the language pack. */
export interface UnitPack {
  /** Glue between a quantity and its time unit: `MB/s` -> "megabytes por segundo". */
  per: string
  /** Prefix before a version number: `v1.2` -> "versão 1 ponto 2". */
  version: string
  /** Decimal separator spoken as a word. */
  point: string
  /** Range connector: `2–4` -> "2 a 4". */
  range: string
  /** Multiplier suffix: `2x` -> "2 vezes". */
  multiplier: string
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

/** True for exactly one, including `1,0` and `1.0`, but not `1.000`. */
function isOne(value: string): boolean {
  return /^[-+]?1(?:,0+)?$/.test(normalizedQuantity(value))
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Alternatives from longest to shortest, so `TiB` wins over `B`. */
function alternatives(keys: string[]): string {
  return [...keys].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")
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
  let out = text.replace(/\S+/g, separateRateIdentifier)
  // A comma can separate list items, but a decimal/grouping fragment must
  // never be mistaken for a new quantity. Dots still protect file suffixes.
  const quantityStart = String.raw`(?<![\p{L}\p{N}_.])(?<!\d,)`
  const quantity = QUANTITY_SOURCE
  const rangeUnits = alternatives([
    ...Object.keys(units.storage), ...Object.keys(units.rates),
    ...Object.keys(units.durations), ...Object.keys(units.speeds),
  ])
  // Resolve numeric ranges before a dash can become a sign or an inline pause.
  const rangePattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_./])(${quantity})\s*[-–—]\s*(${quantity})(?:(?![\p{L}\p{N}_]|[.,]\d)|(?=(?:${rangeUnits})(?![\p{L}\p{N}_])))`,
    "gu",
  )
  out = out.replace(rangePattern, (_, start: string, end: string) =>
    `${normalizedQuantity(start)} ${units.range} ${normalizedQuantity(end)}`)

  const speedPattern = new RegExp(
    String.raw`${quantityStart}(?:(${quantity})\s*)?(${alternatives(Object.keys(units.speeds))})(?![\p{L}\p{N}_\/])`,
    "giu",
  )
  out = out.replace(speedPattern, (_, number: string | undefined, unit: string) => {
    const [singular, plural, per] = units.speeds[unit.toLowerCase()]
    return `${number ? `${normalizedQuantity(number)} ` : ""}${number && isOne(number) ? singular : plural} ${units.per} ${per}`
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
    return `${number ? `${normalizedQuantity(number)} ` : ""}${number && isOne(number) ? singular : plural}`
  })
  out = out.replace(storagePattern, (_, number: string, unit: string, suffix: string | undefined) => {
    const [singular, plural] = units.storage[unit]
    return `${normalizedQuantity(number)} ${isOne(number) ? singular : plural}${suffix ? ` ${units.per} ${units.rateTimes[suffix]}` : ""}`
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
    // `(?!(?:19|20)\d{2}s\b)` keeps decades such as "1990s" from becoming seconds.
    String.raw`${quantityStart}(?!(?:19|20)\d{2}s\b)(${quantity})\s*(${alternatives(Object.keys(units.durations))})(?![\p{L}\p{N}_])`,
    "gu",
  )
  out = out.replace(durationPattern, (_, number: string, unit: string) => {
    const [singular, plural] = units.durations[unit]
    return `${normalizedQuantity(number)} ${isOne(number) ? singular : plural}`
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
    const spokenLeft = compact ? `${normalizedQuantity(compact[1])} ${spokenNoun}` : spokenNoun
    return `${lead}${spokenLeft} ${units.per} ${units.rateTimes[time.toLowerCase()]}${trail}`
  }
  out = out.replace(/\S+/g, (token) => splitRateList(token).map(expandRate).join(""))

  if (options.multiplier !== false) {
    const multiplierPattern = new RegExp(String.raw`${quantityStart}(${quantity})\s*[x×](?![\p{L}\p{N}_]|\.[\p{L}\p{N}])`, "gu")
    out = out.replace(multiplierPattern, (_, number: string) => `${normalizedQuantity(number)} ${units.multiplier}`)
  }

  return out
}
