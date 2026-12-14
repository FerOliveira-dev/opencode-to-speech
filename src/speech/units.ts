import { LEAD_PUNCTUATION, TRAIL_PUNCTUATION } from "./paths"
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

/** True for exactly one, including `1,0` and `1.0`. */
function isOne(value: string): boolean {
  return /^[-+]?1(?:[.,]0+)?$/.test(value)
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
 * Keeps the digits untouched so tts-normalize stays the single source of
 * number spelling. Unit names, rate words and connectors come from the
 * language pack.
 */
export function expandUnits(text: string, options: SpeechRuleOptions = {}): string {
  const engine = speechEngine(options.language)
  if (!engine) return text
  const units = engine.pack.units
  let out = text

  const speedPattern = new RegExp(
    String.raw`(?<![\w.,])(?:([-+]?\d+(?:[.,]\d+)?)\s*)?(${alternatives(Object.keys(units.speeds))})(?![\p{L}\p{N}\/])`,
    "giu",
  )
  out = out.replace(speedPattern, (_, number: string | undefined, unit: string) => {
    const [singular, plural, per] = units.speeds[unit.toLowerCase()]
    return `${number ? `${number} ` : ""}${number && isOne(number) ? singular : plural} ${units.per} ${per}`
  })

  const storagePattern = new RegExp(
    String.raw`(?<![\w.,])([-+]?\d+(?:[.,]\d+)?)\s*(${alternatives(Object.keys(units.storage))})(/s)?(?!\w)`,
    "g",
  )
  const ratesPattern = new RegExp(
    String.raw`(?<![\w.,])(?:([-+]?\d+(?:[.,]\d+)?)\s*)?(${alternatives(Object.keys(units.rates))})(?!\w)`,
    "g",
  )
  out = out.replace(ratesPattern, (_, number: string | undefined, unit: string) => {
    const [singular, plural] = units.rates[unit]
    return `${number ? `${number} ` : ""}${number && isOne(number) ? singular : plural}`
  })
  const perSecond = `${units.per} ${units.durations.s[0]}`
  out = out.replace(storagePattern, (_, number: string, unit: string, suffix: string | undefined) => {
    const [singular, plural] = units.storage[unit]
    return `${number} ${isOne(number) ? singular : plural}${suffix ? ` ${perSecond}` : ""}`
  })

  // A unit symbol on its own (`Kb`, `MB`, `TiB`) is still a unit, not letters
  // to spell. One-letter symbols are left alone because they are too likely
  // to be variables.
  const bareStoragePattern = new RegExp(
    String.raw`(?<![\w.,/\\-])(${alternatives(Object.keys(units.storage))})(?![\w/\\-])`,
    "g",
  )
  out = out.replace(bareStoragePattern, (unit: string, key: string) => {
    if (key.length < 2) return unit
    return units.storage[key][0]
  })

  const durationPattern = new RegExp(
    // `(?!(?:19|20)\d{2}s\b)` keeps decades such as "1990s" from becoming seconds.
    String.raw`(?<![\w.,])(?!(?:19|20)\d{2}s\b)([-+]?\d+(?:[.,]\d+)?)\s*(${alternatives(Object.keys(units.durations))})(?!\w)`,
    "g",
  )
  out = out.replace(durationPattern, (_, number: string, unit: string) => {
    const [singular, plural] = units.durations[unit]
    return `${number} ${isOne(number) ? singular : plural}`
  })

  const versionPattern = new RegExp(
    String.raw`(?<![\w])(${escapeRegExp(units.version)}\s+)?v(\d+(?:\.\d+)*)(?![\w]|\.\d)`,
    "gi",
  )
  out = out.replace(versionPattern, (_, prefix: string | undefined, version: string) => {
    return `${prefix ?? `${units.version} `}${version.split(".").join(` ${units.point} `)}`
  })

  const rateToken = new RegExp(String.raw`^([^/\\\s]+)\/(${alternatives(Object.keys(units.rateTimes))})$`, "iu")
  const rateCountable = new Set(units.rateCountable.map((word) => word.toLowerCase()))
  const knownRate = (left: string, time: string): boolean =>
    /\d/.test(left) ||
    Object.hasOwn(units.storage, left) ||
    Object.hasOwn(units.rateLeft, left.toLowerCase()) ||
    rateCountable.has(left.toLowerCase()) ||
    Object.hasOwn(units.speeds, `${left}/${time}`.toLowerCase())

  // Whatever is left of `X/<time>` (the numbers and storage forms above already ran).
  out = out.replace(/\S+/g, (token) => {
    const lead = token.match(LEAD_PUNCTUATION)?.[0] ?? ""
    const trail = token.match(TRAIL_PUNCTUATION)?.[0] ?? ""
    const bare = token.slice(lead.length, token.length - trail.length)
    const match = rateToken.exec(bare)
    if (!match) return token
    const [, left, time] = match
    if (!knownRate(left, time)) return token
    const spokenLeft = units.storage[left]?.[1] ?? units.rateLeft[left.toLowerCase()] ?? left
    return `${lead}${spokenLeft} ${units.per} ${units.rateTimes[time.toLowerCase()]}${trail}`
  })

  out = out.replace(/(\d+(?:,\d+)?)\s*[–—]\s*(\d+(?:,\d+)?)/g, `$1 ${units.range} $2`)

  if (options.multiplier) out = out.replace(/(?<![\w.,])(\d+(?:,\d+)?)\s*[x×](?!\w)/g, `$1 ${units.multiplier}`)

  return out
}
