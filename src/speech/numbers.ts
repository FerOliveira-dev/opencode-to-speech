import type { NumbersPack } from "./pronunciations.ts"

/**
 * The numerical grammar of the SELECTED pack — grouping separators, the
 * decimal target and the accepted decimal inputs are data (`numbers`), and
 * ONE compiled policy serves every consumer (units, rates, the lexical
 * quantity context, the standalone pass and the classifier), so no pass
 * re-decides a separator convention. Without the section the grammar is the
 * NEUTRAL structural one: sign and digits only — no locale separator is
 * assumed, nothing is converted, standalone decimals are not recognized.
 * That neutral shape is a clearly defined no-op, never a hidden convention.
 */
interface CompiledNumbers {
  /** Quantity source fragment: signed digits plus the pack's separators. */
  source: string
  /** Separator characters (decimal inputs + grouping), escaped for embedding
   * in a consumer character class. Empty without data. */
  separators: string
  quantityText: RegExp
  rangeText: RegExp
  chainText: RegExp
  groupedText: RegExp
  quantityLikeText: RegExp
  standalone: RegExp | undefined
}

const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const escapeClass = (value: string): string => value.replace(/[\\\]^-]/g, "\\$&")

const NEUTRAL_SOURCE = String.raw`[-+]?\d+`
/** A regex that never matches: an absent convention, never a default. */
const NEVER = /(?!)/u
const neutral: CompiledNumbers = {
  source: NEUTRAL_SOURCE,
  separators: "",
  quantityText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  rangeText: new RegExp(`^${NEUTRAL_SOURCE}[-–—]${NEUTRAL_SOURCE}$`, "u"),
  chainText: new RegExp(`^[-+]?\\d+(?:[\\/:]\\d+)*$`, "u"),
  groupedText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  quantityLikeText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  standalone: undefined,
}

function compile(numbers: NumbersPack): CompiledNumbers {
  const inputs = numbers.decimalInputs.map(escapeClass).join("")
  const separators = [...numbers.decimalInputs, numbers.groupSeparator].map(escapeClass).join("")
  // Grouping exists only with a real separator and a real group size — an
  // empty character would match partially. The LEADING group follows the
  // SAME groupSize (1..groupSize digits), never a fixed width.
  const grouped = numbers.groupSeparator !== "" && numbers.groupSize >= 1
  // Decimals exist only with accepted inputs and a real target.
  const decimals = numbers.decimalInputs.length > 0 && numbers.decimalSeparator !== ""
  const group = escapeLiteral(numbers.groupSeparator)
  const target = escapeLiteral(numbers.decimalSeparator)
  const size = numbers.groupSize
  const groupSource = grouped ? `\\d{1,${size}}(?:${group}\\d{${size}})+` : ""
  // AMBIGUITY AND PRIORITY: the grouping separator may also be an accepted
  // decimal input (pt: the dot is both). The GROUPED form wins — it comes
  // first in the alternation (current contract): "1.000" is grouped
  // thousands under the pt grammar, never a bare decimal.
  const tailSource = grouped && decimals ? `(?:${target}\\d+)?` : ""
  const plainSource = decimals ? `\\d+(?:[${inputs}]\\d+)?` : "\\d+"
  const source = `[-+]?(?:${grouped ? `${groupSource}${tailSource}|` : ""}${plainSource})`
  const groupedShape = grouped ? `${groupSource}${tailSource}` : ""
  const decimalFragment = decimals ? `\\d+[${inputs}]\\d+` : ""
  const quantityLikeAlternatives = [groupedShape, decimalFragment].filter((part) => part !== "")
  return {
    source,
    separators,
    quantityText: new RegExp(`^${source}$`, "u"),
    rangeText: new RegExp(`^${source}[-–—]${source}$`, "u"),
    // A digit chain with the pack's separators plus the structural slash and
    // colon (fractions and clocks); without data only the structural marks.
    chainText: new RegExp(`^[-+]?\\d+(?:[${separators}/:]\\d+)*$`, "u"),
    // The grouped shape for normalization detection: the leading group has
    // 1..groupSize digits; without grouping nothing is "grouped".
    groupedText: grouped ? new RegExp(String.raw`^[-+]?\d{1,${size}}(?:${group}\d{${size}})+${tailSource}$`, "u") : NEVER,
    quantityLikeText: quantityLikeAlternatives.length > 0
      ? new RegExp(`^[-+]?(?:${quantityLikeAlternatives.join("|")})$`, "u")
      : NEVER,
    // The standalone pass SHARES the grammar: candidates are quantity forms
    // (grouped or decimal), and the inner shape decides the conversion. The
    // guards keep versions, IPs, dates and identifiers intact.
    standalone: grouped || numbers.decimalInputs.length > 0
      ? new RegExp(`(?<![\\p{L}\\p{N}_./:])${source}(?![\\p{L}\\p{N}_/:]${numbers.decimalInputs.length > 0 ? `|[${inputs}]\\d` : ""})`, "gu")
      : undefined,
  }
}

const numbersCache = new WeakMap<NumbersPack, CompiledNumbers>()

function policy(numbers: NumbersPack | undefined): CompiledNumbers {
  if (!numbers) return neutral
  let compiled = numbersCache.get(numbers)
  if (!compiled) {
    compiled = compile(numbers)
    numbersCache.set(numbers, compiled)
  }
  return compiled
}

/** The quantity source fragment of the pack's numerical grammar (or the
 * neutral structural shape without data) — consumers compose their own
 * patterns from it; ONE grammar decides for all of them. */
export function quantitySource(numbers?: NumbersPack): string {
  return policy(numbers).source
}

/** The pack's separator characters, escaped for a consumer character class
 * (empty without data — consumers embed only their structural marks). */
export function separatorClass(numbers?: NumbersPack): string {
  return policy(numbers).separators
}

export function isQuantityText(token: string, numbers?: NumbersPack): boolean {
  const compiled = policy(numbers)
  return compiled.quantityText.test(token) || compiled.rangeText.test(token)
}

/** A numeric range between two quantities — the same grammar as `isQuantityText`. */
export function isNumericRange(text: string, numbers?: NumbersPack): boolean {
  return policy(numbers).rangeText.test(text)
}

/** A digit chain with the pack's separators plus the structural slash and
 * colon — the classifier keeps these intact until the numeric passes. */
export function isNumericChain(text: string, numbers?: NumbersPack): boolean {
  return policy(numbers).chainText.test(text)
}

/**
 * The numeric role of a token's full source — one central shared query for
 * every context decision, not one textual exception per case. `quantity`
 * when the token is itself a pure quantity under the pack's grammar: sign,
 * decimal, digit grouping or a numeric range. That is the only role that
 * licenses a following unit symbol (`5 h`, `10-20 km`). Versions (`v1.2`),
 * clocks (`10:30`), decades (`1990s`), dates, compact quantities with units
 * (`32GB`) and rates (`2MB/s`) are numeric-looking but not pure quantities:
 * the positive criterion excludes them without a per-format exception list,
 * and the last word alone (`v1.2` -> `2`, `10:30` -> `30`) would destroy the
 * context.
 */
export function numericRole(source: string, numbers?: NumbersPack): "quantity" | "other" {
  return isQuantityText(source, numbers) ? "quantity" : "other"
}

/**
 * Standardize a quantity's separators to the pack's convention before the
 * native normalizer reads it: grouped values lose their grouping separator
 * (grouping is independent of the accepted decimals); an accepted decimal
 * input that is not the target becomes the target. Without data — or without
 * a real target — the value is returned untouched: nothing is invented.
 */
export function normalizedQuantity(value: string, numbers?: NumbersPack): string {
  if (!numbers) return value
  const compiled = policy(numbers)
  if (compiled.groupedText.test(value)) return value.split(numbers.groupSeparator).join("")
  if (numbers.decimalSeparator === "") return value
  return numbers.decimalInputs.reduce(
    (text, separator) => (separator === numbers.decimalSeparator ? text : text.split(separator).join(numbers.decimalSeparator)),
    value,
  )
}

/** IPv4 components are complete decimal octets, not a decimal quantity. */
export function isIPv4(value: string): boolean {
  const octets = value.split(".")
  return octets.length === 4 && octets.every((part) =>
    /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)
}

/** Split the unambiguous `IPv4:port` endpoint shape. The address remains a
 * complete IPv4 value; the port is any 1..5-digit shape — an out-of-range
 * value is still the user's intended port, so it is announced with the pack
 * label instead of flattening both numbers into one quantity. */
export function splitIPv4Port(value: string): { address: string; port: string } | undefined {
  const match = /^((?:\d{1,3}\.){3}\d{1,3}):(\d{1,5})$/u.exec(value)
  if (!match || !isIPv4(match[1] ?? "")) return undefined
  return { address: match[1] ?? "", port: match[2] ?? "" }
}

/** Leave versions, IP addresses, dates and identifiers to their own rules.
 * Without pack data there is no decimal convention, so the pass is a no-op. */
export function normalizeStandaloneNumbers(text: string, numbers?: NumbersPack): string {
  const compiled = policy(numbers)
  if (!compiled.standalone) return text
  return text.replace(
    compiled.standalone,
    (number) => {
      if (isIPv4(number)) return number
      return compiled.quantityLikeText.test(number) ? normalizedQuantity(number, numbers) : number
    },
  )
}