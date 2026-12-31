import { isIPv4, isNumericChain, isNumericRange, numericRole, quantitySource, separatorClass, splitIPv4Port } from "./numbers.ts"
import { RUN_COMPONENTS, isSingleLetter, shapeLetterRuns, shapeRunComponent } from "./lexical.ts"
import { readOperatorRuns } from "./operators.ts"
import type { DecadesPack, LexicalPack, NumbersPack } from "./pronunciations.ts"
import type { UnitPack } from "./units.ts"

/**
 * Label markers come from the language pack (`nomenclature.labels`). Each key
 * is a readable marker template: a run of letters/digits stands for "any
 * identifier", with an optional leading dot so dotfile segments (`~/.config`,
 * `.env`) also count. The code builds one regex per template and applies them
 * in order, so adding a marker to the JSON is enough for it to work.
 */
const IDENT_SOURCE = String.raw`[\p{L}_][\p{L}\p{N}_]*`
const IDENT_RUN = /[\p{L}\p{N}_]+/gu
const IDENT_CHAR = /[\p{L}\p{N}_]/u
const IDENT_FULL = new RegExp(`^${IDENT_SOURCE}$`, "u")
const REGEXP_SPECIAL = new Set(["$", "+", ".", "*", "?", "(", ")", "[", "]", "{", "}", "|", "^", "\\"])

interface LabelMatcher {
  regex: RegExp
  reading: string
  /** Literal prefix/suffix of the template, stripped to expose the content. */
  lead: string
  trail: string
}

const labelMatcherCache = new WeakMap<Record<string, string>, LabelMatcher[]>()

function labelMatchers(labels: Record<string, string>): LabelMatcher[] {
  const cached = labelMatcherCache.get(labels)
  if (cached) return cached
  const matchers: LabelMatcher[] = []
  for (const [key, reading] of Object.entries(labels)) {
    const runs = [...key.matchAll(IDENT_RUN)]
    const lead = runs.length ? key.slice(0, runs[0].index) : key
    const last = runs.at(-1)
    const trail = last ? key.slice((last.index ?? 0) + last[0].length) : ""
    let source = ""
    let i = 0
    while (i < key.length) {
      const ch = key[i]
      if (IDENT_CHAR.test(ch)) {
        let j = i
        while (j < key.length && IDENT_CHAR.test(key[j])) j += 1
        // The optional dot makes dotfile segments (~/.config, .env) count
        // as identifiers. After a literal `/`, a path segment may also start
        // with a digit (`~/123`), so those runs accept digits from the start.
        const start = source.endsWith("/") ? "[\\p{L}\\p{N}_]" : "[\\p{L}_]"
        source += `\\.?${start}[\\p{L}\\p{N}_]*`
        i = j
      } else {
        source += REGEXP_SPECIAL.has(ch) ? `\\${ch}` : ch
        i += 1
      }
    }
    matchers.push({ regex: new RegExp(`^${source}`, "u"), reading, lead, trail })
  }
  labelMatcherCache.set(labels, matchers)
  return matchers
}

/**
 * Path, route, URL and file-name normalization.
 *
 * Detection, classification and treatment are separate steps, so prose and
 * inline code always read the same token the same way:
 *
 * - URL: host and whole path; credentials, query and fragment stay silent.
 * - Route: every segment as words, parameters (`:id`, `{id}`, `[id]`) included.
 * - File: whole path, without unmarked extensions.
 * - Directory: every segment.
 *
 * Separators never reach Libra. An optional source rewriter preserves marked
 * spellings before punctuation is lost; other curated readings run later.
 */

export type PathKind = "url" | "route" | "file" | "directory"

/** Preserve explicit readings in retained source before punctuation loss. */
export type SegmentRewriter = (text: string, transform: (text: string, offset: number) => string) => string

export const LEAD_PUNCTUATION = /^[([{"'«“‘]+/
export const TRAIL_PUNCTUATION = /[)\]}"'»”’.,;:!?]+$/

/** `file.ts:42` and `file.ts:42:7` carry a location after the file name. */
const LOCATION_SUFFIX = /^(.*?):(\d+(?::\d+)?)$/

/** Dates, versions and fractions are numbers, not paths. */
const DATE_LIKE = /^\d+(?:[/.]\d+)+$/

/** Month/year dates are read as two words, never as a directory. */
function monthYearReading(core: string): string {
  return core.replace("/", " ")
}

/** Absolute URLs, protocol-relative addresses and `www.` hosts. */
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/\/|www\.)/i

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export interface RatePatterns {
  token: RegExp
  left: RegExp
}

/** Language nomenclature used by path/route detection; it lives in the JSON pack. */
export interface NomenclaturePack {
  months: string[]
  nonPath: string[]
  routePrevious: string[]
  routeRoots: string[]
  fileExtensions: string[]
  spokenExtensions: string[]
  romanContexts: string[]
  labels: Record<string, string>
}

type NomenclatureSets = Record<Exclude<keyof NomenclaturePack, "labels" | "romanContexts">, Set<string>>

const nomenclatureCache = new WeakMap<NomenclaturePack, NomenclatureSets>()

function nomenclatureSets(nomenclature: NomenclaturePack): NomenclatureSets {
  const cached = nomenclatureCache.get(nomenclature)
  if (cached) return cached
  const sets = {
    months: new Set(nomenclature.months.map((word) => word.toLowerCase())),
    nonPath: new Set(nomenclature.nonPath.map((word) => word.toLowerCase())),
    routePrevious: new Set(nomenclature.routePrevious.map((word) => word.toLowerCase())),
    routeRoots: new Set(nomenclature.routeRoots.map((word) => word.toLowerCase())),
    fileExtensions: new Set(nomenclature.fileExtensions.map((word) => word.toLowerCase())),
    spokenExtensions: new Set(nomenclature.spokenExtensions.map((word) => word.toLowerCase())),
  }
  nomenclatureCache.set(nomenclature, sets)
  return sets
}

/** Rate vocabulary comes from the language pack, never from a code list. The
 * digit-chain shape reads the pack's numerical grammar (or the neutral
 * structural one without data) — the SAME policy every other pass uses. */
export function createRatePatterns(units: UnitPack, numbers?: NumbersPack): RatePatterns {
  const times = [...Object.keys(units.rateTimes), ...Object.values(units.rateTimes)]
  const left = [
    ...Object.keys(units.storage), ...Object.keys(units.rates), ...Object.keys(units.durations),
    ...Object.keys(units.rateLeft), ...units.rateCountable, ...times,
    ...Object.keys(units.speeds).map((speed) => speed.split("/")[0] ?? ""),
  ].filter(Boolean)
  const byLength = (a: string, b: string): number => b.length - a.length
  const token = [...new Set(times)].sort(byLength).map(escapeRegExp).join("|")
  const leftPattern = [...new Set(left)].sort(byLength).map(escapeRegExp).join("|")
  return {
    token: new RegExp(`^([^/\\\\\\s]+)\\/(${token})$`, "iu"),
    left: new RegExp(`^(?:\\d[${separatorClass(numbers)}\\d]*|${leftPattern})$`, "iu"),
  }
}

/**
 * Decade notation is ONE pack-driven rule compiled from `decades`: the
 * century prefixes plus one free digit ending at the pack's end digit,
 * followed by the suffix — only years of that shape announce a decade
 * (`1990s`, `2020s`); every other `<year>s` is a quantity with a duration
 * unit (`2026s`, `1993s`). A present-but-EMPTY section DISABLES the
 * convention: an empty alternation would match years WITHOUT the century
 * prefix — no defaults are invented. Without the section the suffix reads
 * structurally (a duration unit), never as a hidden locale mark. No other
 * pass re-decides a decade.
 */
const decadeCache = new WeakMap<DecadesPack, RegExp>()

export function decadePattern(decades: DecadesPack | undefined): RegExp | undefined {
  if (!decades || decades.centuries.length === 0 || decades.endDigit === "" || decades.suffix === "") return undefined
  let pattern = decadeCache.get(decades)
  if (!pattern) {
    const centuries = decades.centuries.map(escapeRegExp).join("|")
    pattern = new RegExp(`(?<![\\p{L}\\p{N}_])((?:${centuries})\\d${escapeRegExp(decades.endDigit)})${escapeRegExp(decades.suffix)}\\b`, "gu")
    decadeCache.set(decades, pattern)
  }
  return pattern
}

/** Explicit numeric shapes resolved from the language pack, never from
 * normalizer side effects. The kind is decided here; the linguistic reading
 * stays intact for the phrase-level unit pass and the normalizer. */
interface NumericShapes {
  version: RegExp
  unitOrTime: RegExp
  timeUnit: RegExp
  speeds: RegExp
  compact: RegExp
  sequence: RegExp
  sequenceAbbr: RegExp
  rate: RegExp
  rateLeft: RegExp
  rangeUnit: RegExp
}

const numericCache = new WeakMap<UnitPack, { numbers: NumbersPack | undefined; shapes: NumericShapes }>()

function numericShapes(units: UnitPack, numbers?: NumbersPack): NumericShapes {
  // The cache is valid only for the EXACT numerical grammar: a spread pack
  // that changes `numbers` rebuilds the shapes (identity, never name).
  const cached = numericCache.get(units)
  if (cached && cached.numbers === numbers) return cached.shapes
  const byLength = (a: string, b: string): number => b.length - a.length
  const source = (keys: string[]) =>
    [...new Set(keys.map((key) => key.toLowerCase()))].sort(byLength).map(escapeRegExp).join("|")
  const unitKeys = [...Object.keys(units.storage), ...Object.keys(units.rates), ...Object.keys(units.durations), ...Object.keys(units.rateLeft), ...units.rateCountable]
  const timeKeys = [...Object.keys(units.rateTimes), ...Object.keys(units.durations)]
  const leftKeys = [...Object.keys(units.storage), ...Object.keys(units.rates), ...Object.keys(units.rateLeft), ...units.rateCountable]
  // The quantity grammar comes from the pack's `numbers` data — the SAME
  // policy every consumer shares; without data the neutral structural shape.
  const quantity = `(?:${quantitySource(numbers)})`
  const unitOrTime = source([...unitKeys, ...timeKeys])
  const timeUnit = source(timeKeys)
  const shapes: NumericShapes = {
    version: /^v\d+(?:\.\d+)*$/i,
    unitOrTime: new RegExp(`^(?:${unitOrTime})$`, "iu"),
    timeUnit: new RegExp(`^(?:${timeUnit})$`, "iu"),
    speeds: new RegExp(`^(?:${source(Object.keys(units.speeds))})$`, "iu"),
    compact: new RegExp(`^${quantity}(${unitOrTime}|[x×]|[a-z]{1,10})$`, "iu"),
    sequence: new RegExp(`^(?:${quantity}(?:${timeUnit}))+${quantity}?$`, "iu"),
    sequenceAbbr: new RegExp(`^(?:${quantity}(?:${timeUnit}))+${quantity}[a-z]{2,}$`, "iu"),
    rate: new RegExp(`^${quantity}?(?:${source(leftKeys)})\\/(?:${timeUnit})$`, "iu"),
    rateLeft: new RegExp(`^(?:${source(leftKeys)})$`, "iu"),
    rangeUnit: new RegExp(`^${quantity}[-–—]${quantity}(?:${unitOrTime})?$`, "iu"),
  }
  numericCache.set(units, { numbers, shapes })
  return shapes
}

/**
 * `PyTorch/MLX` and `CPU/GPU` are alternatives in prose, not a directory:
 * a relative token whose every segment starts uppercase is read as words.
 */
function isCapitalizedPair(core: string, segments: string[]): boolean {
  if (segments.length < 2) return false
  if (/^[/\\~]/.test(core) || /^[a-z]:/i.test(core)) return false
  return segments.every((segment) => /^[A-Z]/.test(segment))
}

function isUrl(core: string): boolean {
  return URL_LIKE.test(core)
}

function isMonthYear(bare: string, nomenclature?: NomenclaturePack): boolean {
  const match = /^([a-z]{3})\/(\d{4})$/i.exec(bare)
  return !!match && !!nomenclature && nomenclatureSets(nomenclature).months.has(match[1].toLowerCase())
}

function isRoute(segments: string[], previousWord: string, nomenclature?: NomenclaturePack): boolean {
  if (!nomenclature || segments.length === 0) return false
  const sets = nomenclatureSets(nomenclature)
  if (sets.routePrevious.has(previousWord.toLowerCase())) return true
  return segments.length > 1 && sets.routeRoots.has(segments[0].toLowerCase())
}

function isRateLike(bare: string, rate?: RatePatterns): boolean {
  if (!rate) return false
  const match = rate.token.exec(bare)
  if (!match) return false
  return /\d/.test(match[1]) || rate.left.test(match[1])
}

/** A rate with an identifier suffix is not a directory; retain both parts. */
export function separateRateIdentifier(token: string, rate?: RatePatterns): string {
  const { lead, core, trail } = splitToken(token)
  const match = /^(.+?)_([\p{L}\p{N}_]+)$/u.exec(core)
  if (!match || !isRateLike(match[1], rate)) return token
  return `${lead}${match[1]} ${match[2].replace(/_+/g, " ")}${trail}`
}

/** Split rate lists, not URL punctuation or decimal commas. Keep separators. */
export function splitRateList(token: string, rate?: RatePatterns): string[] {
  if (isUrl(splitToken(token).core)) return [token]
  const parts = token.split(/((?<!\d),|,(?!\d)|;)/u)
  return parts.some((part) => isRateLike(splitToken(part).core, rate)) ? parts : [token]
}

function isFileSegment(segment: string, nomenclature?: NomenclaturePack): boolean {
  const name = LOCATION_SUFFIX.exec(segment)?.[1] ?? segment
  // A dotfile (.htaccess, .env) is a file without an extension.
  if (/^\.[a-z]/i.test(name)) return true
  const dot = name.lastIndexOf(".")
  if (dot <= 0) return false
  const extension = name.slice(dot + 1).toLowerCase()
  if (nomenclature) return nomenclatureSets(nomenclature).fileExtensions.has(extension)
  // Without the pack, only a real name.ext shape counts; `p.ex` stays an abbreviation.
  return name.slice(0, dot).length > 1 && /^[a-z]{2,}$/iu.test(extension)
}

function splitSegments(value: string): string[] {
  return value.replace(/\\/g, "/").split("/").filter(Boolean)
}

/** Route parameters are written with a marker, never as a literal symbol. */
function hasRouteParam(segments: string[]): boolean {
  return segments.some((segment) => /^:[A-Za-z_]/.test(segment) || /\{[^}]+\}|\[[^\]]+\]/.test(segment) || segment === "*")
}

/** Brackets that belong to a route parameter, not to the surrounding text. */
const BRACKET_PAIRS: Array<[string, string]> = [["{", "}"], ["[", "]"]]

function countChar(text: string, character: string): number {
  return text.split(character).length - 1
}

/**
 * Splits a token into leading punctuation, core and trailing punctuation.
 * A closing bracket that balances an opener inside the token stays in the
 * core, so `{id}` and `[id]` reach the route rule whole.
 */
export function splitToken(token: string): { lead: string; core: string; trail: string } {
  // Whole placeholders own their braces; these are not surrounding punctuation.
  const parameter = /^([("'«“‘]*)(\{[\p{L}_][\p{L}\p{N}_]*\}|\[[\p{L}_][\p{L}\p{N}_]*\]|\$\{[\p{L}_][\p{L}\p{N}_]*\})([)"'»”’.,;:!?]*)$/u.exec(token)
  if (parameter) return { lead: parameter[1], core: parameter[2], trail: parameter[3] }
  const lead = token.match(LEAD_PUNCTUATION)?.[0] ?? ""
  let trail = token.match(TRAIL_PUNCTUATION)?.[0] ?? ""
  let core = token.slice(lead.length, token.length - trail.length)
  for (const [open, close] of BRACKET_PAIRS) {
    if (countChar(core, open) > countChar(core, close) && trail.startsWith(close)) {
      core += close
      trail = trail.slice(close.length)
    }
  }
  return { lead, core, trail }
}

/**
 * Template match position inside a raw token: the token start, or after a run
 * of external punctuation. The generic splitter can eat a marker's own
 * delimiters, so the scan skips exactly the characters it would drop; quotes
 * and parentheses around a marker stay visible to the template.
 */
function matchTemplate(matcher: LabelMatcher, source: string): { offset: number; match: RegExpExecArray } | null {
  for (let offset = 0; offset <= source.length; offset += 1) {
    const match = matcher.regex.exec(source.slice(offset))
    if (match) return { offset, match }
    if (offset === source.length || !LEAD_PUNCTUATION.test(source.slice(offset, offset + 1))) return null
  }
  return null
}

/** `url`, `route`, `file` or `directory`, from the token and its context. */
export function classifyPath(core: string, previousWord = "", nomenclature?: NomenclaturePack): PathKind {
  if (isUrl(core)) return "url"
  const segments = splitSegments(core)
  if (hasRouteParam(segments)) return "route"
  const tail = segments[segments.length - 1] ?? ""
  if (isFileSegment(tail, nomenclature)) return "file"
  if (isCapitalizedPair(core, segments)) return "route"
  if (isRoute(segments, previousWord, nomenclature)) return "route"
  return "directory"
}

/** One path segment as plain words. */
function speakSegment(segment: string, rewrite?: SegmentRewriter, end = segment.length): string {
  const retain = (text: string, offset: number): string => text.slice(0, Math.max(0, end - offset))
  const prepared = rewrite ? rewrite(segment, retain) : retain(segment, 0)
  const cleaned = prepared
    .replace(/^:+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return ""
  return cleaned
}

/** Omit file extensions; configured extensions are spelled from the letter pack. */
function speakFile(segment: string, rewrite?: SegmentRewriter, nomenclature?: NomenclaturePack, spell?: (text: string) => string): string {
  const location = LOCATION_SUFFIX.exec(segment)
  const name = location?.[1] ?? segment
  const dot = name.lastIndexOf(".")
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : ""
  const spokenExtension = nomenclature && spell && nomenclatureSets(nomenclature).spokenExtensions.has(extension)
  if (spokenExtension) {
    const rawExtension = dot > 0 ? name.slice(dot + 1) : name.slice(1)
    const base = dot > 0 ? name.slice(0, dot) : ""
    const spoken = [base ? speakSegment(base, rewrite) : "", spell(rawExtension)].filter(Boolean).join(" ")
    return location ? `${spoken}, ${location[2].replace(/:/g, ", ")}` : spoken
  }
  const end = /^\.[a-z]/i.test(name) || dot <= 0 ? name.length : dot
  const spoken = speakSegment(name, rewrite, end)
  return location ? `${spoken}, ${location[2].replace(/:/g, ", ")}` : spoken
}

/** Split a URL authority host from a numeric port. A bracketed IPv6 literal
 * keeps its brackets (`[::1]:3306`); an ordinary host must have exactly one
 * colon, so internal address colons are never mistaken for a port. */
function splitHostPort(host: string): { host: string; port?: string } {
  if (host.startsWith("[")) {
    const end = host.indexOf("]")
    if (end < 0) return { host }
    const match = /^:(\d{1,5})$/u.exec(host.slice(end + 1))
    return match ? { host: host.slice(0, end + 1), port: match[1] } : { host }
  }
  const index = host.lastIndexOf(":")
  if (index <= 0 || index !== host.indexOf(":")) return { host }
  const candidate = host.slice(0, index)
  const port = host.slice(index + 1)
  if (!candidate || !/^\d{1,5}$/u.test(port)) return { host }
  return { host: candidate, port }
}

/** Plain words for a path token. */
export function spokenPath(core: string, kind: PathKind = classifyPath(core), rewrite?: SegmentRewriter, labels?: TokenPolicy["labels"], point?: string, nomenclature?: NomenclaturePack, spell?: (text: string) => string, portLabel?: string): string {
  if (kind === "url") {
    const address = core.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//i, "").split(/[?#]/)[0]
    // Never speak credentials, query tokens or fragments.
    const [authority, ...segments] = address.split("/")
    const { host, port } = splitHostPort(authority.slice(authority.lastIndexOf("@") + 1))
    const punctuateHost = (text: string) => point ? text.replace(/\./g, ` ${point} `) : text
    const spokenHost = rewrite ? rewrite(host, punctuateHost) : punctuateHost(host)
    const spokenPort = port === undefined ? "" : portLabel ? `${portLabel} ${port}` : port
    return [speakSegment(spokenHost), spokenPort, ...segments.map((segment, i) =>
      i === segments.length - 1 && isFileSegment(segment, nomenclature) ? speakFile(segment, rewrite, nomenclature, spell) : speakSegment(segment, rewrite),
    )].filter(Boolean).join(" ")
  }
  if (kind === "route") {
    // Every route segment is retained. Match against the intact source first,
    // so a marked reading may span separators without losing its context.
    // Files, directories and URLs rewrite each retained segment separately.
    const speakRoute = (source: string): string => {
      const matchers = labels ? labelMatchers(labels) : []
      return splitSegments(source)
        .map((segment) => {
          const matcher = matchers.find((m) => m.regex.test(segment))
          return `${matcher ? `${matcher.reading} ` : ""}${speakSegment(segment)}`
        }).filter(Boolean).join(" ")
    }
    return rewrite ? rewrite(core, speakRoute) : speakRoute(core)
  }
  const segments = splitSegments(core)
  return segments.map((segment, index) =>
    kind === "file" && index === segments.length - 1 ? speakFile(segment, rewrite, nomenclature, spell) : speakSegment(segment, rewrite),
  ).filter(Boolean).join(" ")
}

/**
 * True for a token that must go through the path rules. Dates, versions,
 * fractions, configured rates and slash words from the JSON pack are excluded.
 */
function detectPath(token: string, rate?: RatePatterns, nomenclature?: NomenclaturePack): boolean {
  const bare = splitToken(token).core
  if (!bare) return false
  // A lone separator such as `/` is an operator or punctuation, not a path.
  if (/^[/\\]+$/.test(bare)) return false
  if (DATE_LIKE.test(bare) || isMonthYear(bare, nomenclature)) return false
  if (nomenclature && nomenclatureSets(nomenclature).nonPath.has(bare.toLowerCase())) return false
  if (isRateLike(bare, rate) || separateRateIdentifier(token, rate) !== token) return false
  if (isUrl(bare)) return true
  if (/[/\\~]/.test(bare)) return true
  if (/^\.[a-z]/i.test(bare)) return true
  return isFileSegment(bare, nomenclature)
}

export type SpeechTokenKind = "prose" | "path" | "url" | "route" | "file" | "identifier" | "number" | "operator" | "punctuation"

export interface TokenPolicy {
  normalize?: (text: string) => string
  /** Lexical policy data of the SELECTED pack (vowel inventory, candidate
   * letters, run parameters, phonology): every letter/acronym decision reads
   * these, never a built-in alphabet or a language-name dispatch. */
  lexical?: LexicalPack
  word?: (text: string) => boolean
  spell?: (text: string) => string
  spelling?: (text: string) => boolean
  known?: (text: string) => boolean
  /** Explicit dictionary reading (the JSON `words`): a curated word is read
   * by the dictionary and never spelled as letters or kept as a unit symbol.
   * Distinct from `known`, which also covers the unit vocabulary. */
  pronounced?: (text: string) => boolean
  /** Unit symbol of the language pack (units vocabulary and `nativeSymbols`):
   * after a quantity it stays intact for the unit and normalization passes. */
  unitSymbol?: (text: string) => boolean
  /** Dictionary phrase pattern: tokens inside a phrase match keep their shape
   * until the phrase itself is replaced (`APP` in `APP STORE`). */
  phrases?: RegExp
  /** Spoken operator forms and literal symbol names from the JSON pack; the
   * classifier reads operator tokens and embedded runs with these tables. */
  operators?: Record<string, string>
  symbols?: Record<string, string>
  /** Currency symbols of the pack: the operator reading speaks a quantity
   * sign before them even glued (`+R$ 10`, `-R$ 5`) — no prose compound
   * precedes a currency. */
  currencies?: string[]
  /** Opt-in HTTP status class reading (`2xx`): one canonical decision the
   * classifier takes after the curated priority, with the ONE pack vocabulary
   * (digit name + configured letter name), never a hardcoded label. */
  httpStatus?: (core: string) => string | undefined
  camel?: (text: string) => string
  rewrite?: SegmentRewriter
  /** Marker -> reading: each key is an example of the marker it announces. */
  labels?: Record<string, string>
  /** Reading of `.` in hosts, identifiers and IP addresses (unit vocabulary). */
  point?: string
  /** Reading announced before a network endpoint port. */
  port?: string
  rate?: RatePatterns
  /** Unit vocabulary for explicit numeric shapes (versions, rates, durations). */
  units?: UnitPack
  /** Numerical grammar of the SELECTED pack (grouping and decimal separators)
   * — every quantity decision reads it; without data the neutral structural
   * shape applies, never a hidden locale convention. */
  numbers?: NumbersPack
  nomenclature?: NomenclaturePack
}

export interface SpeechToken {
  source: string
  kind: SpeechTokenKind
  /** Canonical lexical reading. Numbers use the supplied normalizer, never digit spelling. */
  reading: string
  /** Protect source punctuation until this structural token is rendered. */
  opaque?: boolean
}

const STRUCTURAL_KINDS = new Set<SpeechTokenKind>(["path", "url", "route", "file"])

/**
 * One quantity-context decision: a lone letter or unit symbol directly after
 * a quantity is a unit symbol (`1 h`, `5 km`), preserved for the unit and
 * normalization passes. The context is the previous token's FULL source, read
 * by the central numeric-role query under the pack's numerical grammar: a
 * pure quantity (sign, decimal, grouping, range) licenses the symbol, while a
 * version, clock, decade, compact unit quantity or rate never does — the last
 * word alone (`v1.2` -> `2`, `10:30` -> `30`) would destroy that context. The
 * previous token's kind stays as an additional protection: a pure quantity
 * token is a number.
 */
function isQuantityContext(previous: string, previousKind: SpeechTokenKind | undefined, previousSource: string | undefined, numbers?: NumbersPack): boolean {
  const source = previousSource ?? previous
  if (!source) return false
  if (numericRole(source, numbers) !== "quantity") return false
  return previousKind === undefined || previousKind === "number"
}

/**
 * A lone letter kept as a unit symbol after a quantity: its exact case must
 * be a unit of the pack or the multiplier symbol. Metric symbols are
 * case-sensitive (`m` is metro, a bare `M` is no unit), and a letter the unit
 * passes cannot read would survive the first pass only to be spelled by the
 * second — a broken fixed point (`5 M` -> "cinco ême", never "cinco M").
 */
function loneUnitLetter(core: string, units: UnitPack | undefined, policy: TokenPolicy): boolean {
  // The selected pack's letter inventory (either case) decides what a letter
  // is; the unit vocabulary then decides the exact-case symbol.
  if (!units || !isSingleLetter(core, policy)) return false
  return Object.hasOwn(units.storage, core) || Object.hasOwn(units.rates, core)
    || Object.hasOwn(units.durations, core) || Object.hasOwn(units.speeds, core)
    || Object.hasOwn(units.rateTimes, core) || Object.hasOwn(units.rateLeft, core)
    || (units.rateCountable ?? []).includes(core)
    || (units.nativeSymbols ?? []).includes(core)
    || /^[x×]$/.test(core)
}

/** Lone letters with list punctuation — sequences like `A, E, I, O, U`,
 * `b c d`, `K W`. The shape reads the SELECTED pack's letter inventory (in
 * either case): the engine holds no alphabet of its own, and a pack without
 * lexical data gets no letter-list decision. */
const letterSequenceCache = new WeakMap<LexicalPack, { sequence: RegExp; each: RegExp }>()

function letterListShapes(lexical: LexicalPack | undefined): { sequence: RegExp; each: RegExp } | undefined {
  if (!lexical) return undefined
  let shapes = letterSequenceCache.get(lexical)
  if (!shapes) {
    const anyCase = [...lexical.candidateLetters, ...lexical.candidateLetters.map((letter) => letter.toUpperCase())]
      .map((letter) => letter.replace(/[\\\]^-]/g, "\\$&"))
      .join("")
    shapes = {
      sequence: new RegExp(`^[${anyCase}](?:[\\s,;]+[${anyCase}])+[.,;!?]?$`, "u"),
      each: new RegExp(`[${anyCase}]`, "gu"),
    }
    letterSequenceCache.set(lexical, shapes)
  }
  return shapes
}

/**
 * The one letter-list decision, shared by every entry that classifies text
 * with sequence context: when a text is only lone letters (with list
 * punctuation), each letter is read by its name from the pack instead of
 * staying a function word — `A, E, I, O, U` becomes `á, é, í, ó, ú`. The
 * shape gate reads the pack's letter inventory, never a built-in alphabet. A
 * curated reading still wins over the letter name. Markdown extraction never
 * spells: it hands the sequence to classification, and the letter names come
 * from the pack, not from this decision.
 */
export function letterListReading(text: string, policy: TokenPolicy): string | undefined {
  const shapes = letterListShapes(policy.lexical)
  if (!shapes) return undefined
  const trimmed = text.trim()
  if (!shapes.sequence.test(trimmed)) return undefined
  const pronounced = policy.pronounced ?? (() => false)
  const spell = policy.spell ?? ((letter: string) => letter)
  return trimmed.replace(shapes.each, (letter) => pronounced(letter) ? letter : spell(letter))
}

/** The HTTP status class shape: one digit 1-5 followed by `xx`. One
 * definition: the classifier matches the token core; the word-level helper
 * rewrites the source with the same shape. The reading comes from the ONE
 * pack vocabulary — the digit name and the configured letter name — never a
 * hardcoded label. */
const HTTP_STATUS_CORE = /^([1-5])[xX]{2}$/u
export const HTTP_STATUS_PATTERN = /\b([1-5])[xX]{2}\b/g

export function httpStatusReading(core: string, pack: { digits: Record<string, string>; letters: Record<string, string> }): string | undefined {
  const match = HTTP_STATUS_CORE.exec(core)
  if (!match) return undefined
  const digit: string | undefined = pack.digits[match[1]]
  const letter: string | undefined = pack.letters.X ?? pack.letters.x
  if (digit === undefined || letter === undefined) return undefined
  return `${digit} ${letter} ${letter}`
}

/** Shared decision point, used by preparation and the compatibility helpers. */
export function classifySpeechToken(source: string, policy: TokenPolicy = {}, previous = "", previousKind?: SpeechTokenKind, previousSource?: string): SpeechToken {
  const { lead, core, trail } = splitToken(source)
  const result = (kind: SpeechTokenKind, reading = core, opaque = false): SpeechToken => ({ source, kind, reading: `${lead}${reading}${trail}`, opaque })
  if (!core) return { source, kind: "punctuation", reading: source }
  const normalize = policy.normalize ?? ((text: string) => text)
  const known = policy.known ?? (() => false)
  const pronounced = policy.pronounced ?? (() => false)
  const labels = policy.labels
  const point = policy.point
  const label = (word = "") => word.toLowerCase() === previous.toLowerCase() ? "" : word
  const identifier = (text: string, speakDots = false): string => {
    const camel = policy.camel?.(text) ?? text
    const dotted = speakDots && point ? camel.replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, ` ${point} `) : camel
    return dotted.split(/[\s_:@#~.\\/]+/u).filter(Boolean).map((part) => {
      // A single letter takes the letter decision even when it is also a
      // unit symbol; the quantity context of the sentence decides. What
      // counts as a letter is the selected pack's inventory, either case.
      if (isSingleLetter(part, policy)) {
        return shapeLetterRuns(part, policy).replace(/\s+/gu, " ").trim()
      }
      if (known(part)) return part
      // A pure-letter component takes the one letter/acronym decision; a
      // genuine mixed component separates numeric runs, not their digits.
      if (!/\p{L}/u.test(part) || !/\d/.test(part)) {
        if (/^\d+$/.test(part)) return normalize(part)
        return shapeLetterRuns(part, policy).replace(/\s+/gu, " ").trim()
      }
      // The one shared component decision (`shapeRunComponent`): complete
      // numeric components take the numeric decision — never digit-by-digit
      // spelling — and letter components take the one letter decision.
      return (part.match(RUN_COMPONENTS) ?? []).map((run) => shapeRunComponent(run, policy)).join(" ")
    }).join(" ").replace(/\s+/gu, " ").trim()
  }
  // Quantity context: a lone unit letter or a unit symbol right after a
  // quantity is a unit symbol (`1 h`, `5 km`), preserved for the unit and
  // normalization passes. The central numeric-role query on the previous
  // token's FULL source decides what "after a quantity" means — a version,
  // clock, decade or rate is not a pure quantity and never licenses one —
  // and an explicit dictionary reading wins over the unit context: the JSON
  // words priority applies to letters and unit symbols too.
  const units = policy.units
  if (units !== undefined && !pronounced(core) && isQuantityContext(previous, previousKind, previousSource, policy.numbers)) {
    if (loneUnitLetter(core, units, policy)) return result("prose", core)
    if (core.length > 1 && policy.unitSymbol?.(core.toLowerCase()) === true) {
      return result("prose", core)
    }
  }
  // One marker recognition for every template, with one precedence: an
  // explicit pronunciation (whole source or core) wins over any marker, and a
  // template matches at the token start or after a run of external
  // punctuation, so quotes and parentheses around a marker cannot hide its
  // delimiters. The label announces the marker, the content is read by the
  // same rules, and anything after the marker keeps its own reading;
  // trailing punctuation attaches to the reading instead of becoming a
  // stray word.
  if (known(source) || known(core)) {
    // A single letter is a letter decision even when it is also a unit
    // symbol (`b` = bit, `s` = second): a curated dictionary reading wins
    // over the letter name; after a real quantity the letter stays a unit
    // symbol only when its exact case is a unit of the pack; otherwise the
    // reading is canonical here like any other letter run. What counts as a
    // letter is the selected pack's inventory, either case.
    if (isSingleLetter(core, policy)) {
      if (pronounced(core)) return result("prose")
      if (isQuantityContext(previous, previousKind, previousSource, policy.numbers)
        && (units === undefined || loneUnitLetter(core, units, policy))) return result("prose")
      return result("prose", shapeLetterRuns(core, policy))
    }
    return result("prose")
  }
  // The opt-in HTTP status class is one canonical decision here: after the
  // curated priority — an explicit reading always wins — and before any
  // decomposition, read with the ONE pack vocabulary. No source-level pass
  // races this decision.
  if (policy.httpStatus) {
    const status = policy.httpStatus(core)
    if (status !== undefined) return result("identifier", status)
  }
  for (const matcher of labels ? labelMatchers(labels) : []) {
    const found = matchTemplate(matcher, source)
    if (!found) {
      // A template whose literal lead ends in `/` also announces the bare
      // prefix: `~/` is the home directory alone, with no segment after it.
      if (matcher.lead.endsWith("/") && core === matcher.lead) return result("identifier", label(matcher.reading), true)
      continue
    }
    const { offset, match } = found
    const contentStart = offset + matcher.lead.length
    const contentEnd = matcher.trail
      ? offset + match[0].length - matcher.trail.length
      : source.length - trail.length
    const content = source.slice(contentStart, Math.max(contentStart, contentEnd))
    const contentReading = !content
      ? ""
      : IDENT_FULL.test(content) ? identifier(content)
        : classifySpeechToken(content, policy, previous, previousKind, previousSource).reading
    let reading = [label(matcher.reading), contentReading].filter(Boolean).join(" ")
    // An open marker reads everything up to the stripped core end; a closed
    // one stops at its delimiter. Whatever follows keeps its own reading, and
    // trailing punctuation attaches instead of becoming a stray word.
    const rest = source.slice(Math.max(contentEnd, offset + match[0].length))
    if (rest) {
      const restToken = classifySpeechToken(rest, policy, previous, previousKind, previousSource)
      reading = restToken.kind === "punctuation" ? `${reading}${restToken.reading}` : [reading, restToken.reading].filter(Boolean).join(" ")
    }
    return { source, kind: "identifier", reading: source.slice(0, offset) + reading, opaque: true }
  }
  if (policy.spelling?.(core)) return result("identifier", policy.spell?.(core) ?? core)
  // Operator tokens are read here, with the pack tables: the classifier is
  // the only pass that discovers operators, so later passes never re-read
  // them. An unknown run keeps its source.
  if (/^[!<>=≤≥≠+*/&|\-]+$/u.test(core)) {
    const spoken = core === "|" ? policy.symbols?.["|"] : policy.operators?.[core]
    return result("operator", spoken === undefined ? core : spoken)
  }
  if (isIPv4(core) && point) return result("number", core.split(".").map(normalize).join(` ${point} `))
  // An IPv4 address with a port is one endpoint, not a numeric chain: every
  // octet keeps its complete reading and the port is announced with the pack
  // label. Without a configured label the address still keeps its own shape.
  const endpoint = splitIPv4Port(core)
  if (endpoint && point) {
    const address = endpoint.address.split(".").map(normalize).join(` ${point} `)
    const port = normalize(endpoint.port)
    return result("number", policy.port ? `${address} ${policy.port} ${port}` : `${address} ${port}`)
  }
  // Bracketed IPv6 literals — with or without a glued port — are one address:
  // the brackets are never spoken, every group takes the same letter/number
  // decision as any other component, and a port is announced with the pack
  // label when present. The match runs on the WHOLE token because the generic
  // splitter puts the closing bracket and surrounding punctuation into its
  // lead/trail; those wrappers are preserved raw, the literal itself is not.
  const six = /^([([{"'«“‘]*)(\[([0-9A-Fa-f:.]+)\])(?::(\d{1,5}))?([)\]}"'»”’.,;:!?]*)$/u.exec(source)
  if (six) {
    const groups = (six[3] ?? "").split(":").filter(Boolean)
    const address = groups.map((group) => classifySpeechToken(group, policy).reading).join(" ")
    const port = six[4] === undefined ? "" : policy.port ? `${policy.port} ${normalize(six[4])}` : normalize(six[4])
    const reading = [address, port].filter(Boolean).join(" ")
    return reading === ""
      ? { source, kind: "punctuation", reading: source }
      : { source, kind: "identifier", reading: `${six[1] ?? ""}${reading}${six[5] ?? ""}`, opaque: true }
  }
  const nomenclature = policy.nomenclature
  if (isMonthYear(core, nomenclature)) return result("number", monthYearReading(core))
  if (nomenclature && nomenclatureSets(nomenclature).nonPath.has(core.toLowerCase())) {
    // Label-like slash words are not paths; their components take the same
    // letter decision as any other component, so the reading is stable.
    return result("identifier", identifier(core.replace(/\//g, " ")))
  }
  // Keep quantities intact until the phrase-level numeric pass (32 GB must
  // still be available for unit agreement). Only runs inside identifiers are
  // normalized here. The chain and range shapes read the pack's numerical
  // grammar — the same policy the unit pass and the quantity context use.
  if (isNumericChain(core, policy.numbers) || isNumericRange(core, policy.numbers)) {
    if (core.includes(":") && normalize(core) === core) return result("number", core.split(":").map(normalize).join(" "))
    return result("number", core)
  }
  // Explicit numeric shapes: version, compact quantity+unit, time sequences
  // and rates. The kind is decided here from the pack vocabulary and the
  // token structure, never by normalizer side effects; the reading stays
  // intact and the phrase-level unit pass plus the normalizer produce the
  // linguistic reading.
  if (policy.units) {
    const shapes = numericShapes(policy.units, policy.numbers)
    if (shapes.version.test(core)) return result("number")
    const compact = shapes.compact.exec(core)
    if (compact) {
      const suffix = compact[1]
      // Pack units, the multiplier symbol and the JSON `nativeSymbols`
      // vocabulary are units; metric abbreviations the native normalizer
      // reads come from the pack, never from a code list. Everything else
      // (`2fa`, `2xx`, `2xyz`, `1080p`) stays an identifier.
      if (shapes.unitOrTime.test(suffix) || /^[x×]$/i.test(suffix)
        || policy.units.nativeSymbols?.includes(suffix.toLowerCase())) return result("number")
    }
    if (shapes.sequence.test(core) || shapes.sequenceAbbr.test(core)) return result("number")
    if (shapes.speeds.test(core) || shapes.rate.test(core)) return result("number")
    if (shapes.rangeUnit.test(core)) return result("number")
  }
  const marked = policy.rewrite?.(core, (text) => text)
  if (detectPath(source, policy.rate, nomenclature) || (marked !== undefined && marked !== core)) {
    const pathKind = classifyPath(core, previous, nomenclature)
    const kind = pathKind === "directory" ? "path" : pathKind
    const path = spokenPath(core, pathKind, policy.rewrite, labels, point, nomenclature, policy.spell, policy.port)
    const reading = path.split(/\s+/).map((part) => {
      if (normalize(part) !== part) return part
      // A location suffix joins with commas; the word before the comma keeps
      // the same canonical reading as any other path word.
      const punctuation = /[^\p{L}\p{N}]+$/u.exec(part)?.[0] ?? ""
      const word = punctuation ? part.slice(0, part.length - punctuation.length) : part
      return word ? `${identifier(word)}${punctuation}` : part
    }).join(" ")
    return result(kind, reading)
  }
  const angle = /^<([\p{L}_][\p{L}\p{N}_-]*)>$/u.exec(core)
  if (angle) return result("identifier", identifier(angle[1]))
  const option = /^-{1,2}([A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*)$/.exec(core)
  // The prefix rule is structural: separators and camel case only. The body
  // takes the same letter/acronym decision as any other component, so the
  // reading is canonical here and later passes never re-spell it.
  if (option) return result("identifier", identifier(option[1].replace(/-/g, " "), false))
  // Hyphens in ordinary compounds stay intact; technical compounds separate.
  // A leading minus belongs to a negative quantity, not to a hyphen split.
  const signedCurrency = core.startsWith("-")
    && (policy.currencies ?? []).some((currency) => core.slice(1).startsWith(currency))
  const technical = !signedCurrency && (
    /[_:@#~\\/]|\p{L}\d|\d\p{L}|[\p{L}\p{N}]\.[\p{L}\p{N}]/u.test(core)
    || (!/^\-\d/.test(core) && core.includes("-") && (/\d|[A-Z]{2}/.test(core)
      || core.split("-").some((part) => part.length > 1 && (policy.spelling?.(part) || known(part)))))
  )
  if (technical) return result("identifier", identifier(core.replace(/-/g, " "), true))
  // One decision for prose: operator runs are read with the one shared
  // operator reading (operators.ts), and letter runs take the one
  // letter/acronym decision. A core without letters or digits is
  // punctuation — unless the operator reading has something to say about it:
  // a sign glued to a bare currency symbol (`+$`, `-€`) is a readable
  // quantity sign, and the pack's operator readings are final — no letter
  // decision applies to them.
  const prose = readOperatorRuns(policy.camel?.(core) ?? core, policy.operators ?? {}, policy.symbols ?? {}, policy.currencies ?? [])
  if (!/[\p{L}\p{N}]/u.test(core)) {
    return prose === core ? result("punctuation") : result("prose", prose.replace(/\s+/gu, " ").trim())
  }
  return result("prose", shapeLetterRuns(prose, policy).replace(/\s+/gu, " ").trim())
}

/**
 * A token whose canonical reading replaces its source: structural path
 * tokens and announced markers. Shared by the path expander and by the
 * protection predicate, so both agree on what counts as structural.
 */
function replacesSource(kind: SpeechTokenKind, opaque?: boolean): boolean {
  return STRUCTURAL_KINDS.has(kind) || !!opaque
}

export function isPathLike(token: string, policy: TokenPolicy = {}): boolean {
  const classified = classifySpeechToken(token, policy)
  return replacesSource(classified.kind, classified.opaque)
}

/** Last alphanumeric word of a token, used as classification context. */
function lastWord(token: string): string {
  const words = token
    .replace(LEAD_PUNCTUATION, "")
    .replace(TRAIL_PUNCTUATION, "")
    .match(/[\p{L}\p{N}]+/gu)
  return words?.[words.length - 1]?.toLowerCase() ?? ""
}

function tidySpacing(text: string): string {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*(?=[,.;:!?])/g, "")
    .trim()
}

/**
 * Rate-aware token pieces of a text: the shared pre-pass that separates rate
 * identifiers and splits rate lists before classification. Used by the
 * language pipeline and by the path expander, so both see the same pieces.
 */
export function tokenPieces(text: string, rate?: RatePatterns): string[] {
  const prepared = rate ? text.replace(/\S+/g, (token) => separateRateIdentifier(token, rate)) : text
  return prepared.split(/(\s+)/).flatMap((token) => (rate ? splitRateList(token, rate) : [token]))
}

/**
 * Rewrites every path-like token into words, so Libra never receives `/`,
 * `\`, `-`, `_`, route markers or unmarked file extensions. Identification
 * comes from the same classifier and policy as the main pipeline; the
 * helper's own contract is only which tokens are replaced.
 */
export function expandPaths(text: string, policy: TokenPolicy = {}): string {
  const out: string[] = []
  let previous = ""
  let previousKind: SpeechTokenKind | undefined
  let previousSource = ""
  for (const piece of tokenPieces(text, policy.rate)) {
    if (!piece || /^\s+$/.test(piece)) {
      out.push(piece)
      continue
    }
    const token = classifySpeechToken(piece, policy, previous, previousKind, previousSource)
    // The label suppression keeps the last-word context; the numeric-role
    // query gets the previous piece's full source, so a version, clock or
    // rate fragment never licenses a unit symbol.
    previous = lastWord(piece)
    previousKind = token.kind
    previousSource = piece
    // Structural tokens and announced markers are rewritten; a numeric
    // reading that differs from its source (month/year dates) replaces it
    // too. A curated reading of `jan/2026` reaches here as prose and keeps
    // the source, because the classifier already decided it.
    const rewritten = replacesSource(token.kind, token.opaque) || (token.kind === "number" && token.reading !== piece)
    if (!rewritten) {
      out.push(piece)
      continue
    }
    if (token.reading) out.push(token.reading)
  }
  return tidySpacing(out.join(""))
}
