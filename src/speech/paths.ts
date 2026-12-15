/**
 * Path, route, URL and file-name normalization.
 *
 * Detection, classification and treatment are separate steps, so prose and
 * inline code always read the same token the same way:
 *
 * - URL: only the last path segment; host, query and fragment stay silent.
 * - Route: every segment as words, parameters (`:id`, `{id}`, `[id]`) included.
 * - File: the name only, without directories or unmarked extensions.
 * - Directory: only the last segment; the rest is screen information.
 *
 * Separators never reach Libra. An optional source rewriter preserves marked
 * spellings before punctuation is lost; other curated readings run later.
 */

export type PathKind = "url" | "route" | "file" | "directory"

/** Preserve explicit readings in retained source before punctuation loss. */
export type SegmentRewriter = (text: string, transform: (text: string, offset: number) => string) => string

export const LEAD_PUNCTUATION = /^[([{"'«“‘]+/
export const TRAIL_PUNCTUATION = /[)\]}"'»”’.,;:!?]+$/

const FILE_EXTENSIONS = new Set([
  "ts", "tsx", "js", "mjs", "cjs", "jsx", "json", "jsonc", "py", "md", "wav", "mp3",
  "bin", "log", "sh", "yml", "yaml", "toml", "ini", "txt", "csv", "png", "jpg",
  "jpeg", "svg", "html", "css", "lock", "safetensors", "onnx", "wasm",
])

/** `file.ts:42` and `file.ts:42:7` carry a location after the file name. */
const LOCATION_SUFFIX = /^(.*?):(\d+(?::\d+)?)$/

/** Slash pairs that are words, labels or fractions, never paths. */
const NON_PATH = new Set(["e/ou", "ou/e", "and/or", "n/a", "s/n", "i/o"])

/** Dates, versions and fractions are numbers, not paths. */
const DATE_LIKE = /^\d+(?:[/.]\d+)+$/
/** `dez/2026` is a month and a year, but `src/2026` is still a path. */
const MONTHS = new Set(["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"])

/**
 * `X/<time>` is a rate or a label, not a path: `MB/s`, `req/s`, `1.500/mês`,
 * `dia/mês`. The left side must be a number, a unit or a countable word, so
 * `src/min` is still a path.
 */
const RATE_TOKEN = /^([^/\\\s]+)\/(h|hora|min|minuto|s|segundo|dia|semana|mês|mes|ano)$/iu
const RATE_LEFT = /^(?:\d[\d.,]*|(?:ki|mi|gi|ti|k|m|g|t|p)?b(?:it|yte)?s?|[kmgt]?flops?|re(?:q|qs)|ops|tokens?|tok|itens|linhas|eventos|mensagens|msgs?|msg|quadros|frames|km|m|h|hora|minutos?|segundos?|dias?|semanas?|m[êe]s|anos?)$/i

/** Absolute URLs, protocol-relative addresses and `www.` hosts. */
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/\/|www\.)/i

/** A word before the token tells a route from a directory. */
const ROUTE_PREVIOUS = new Set([
  "get", "post", "put", "patch", "delete", "head", "options", "trace",
  "rota", "rotas", "route", "routes", "endpoint", "endpoints",
  "branch", "ramo",
])

/** Conventional API prefixes that mark a route. */
const ROUTE_ROOTS = new Set([
  "api", "graphql", "rest", "health", "healthz", "metrics", "oauth", "webhooks",
  "v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9",
])

/** Conventional git branch prefixes; the whole ref is spoken. */
const BRANCH_ROOTS = new Set([
  "fix", "feature", "feat", "hotfix", "bugfix", "release", "chore", "refactor",
])

/**
 * `PyTorch/MLX` and `CPU/GPU` are alternatives in prose, not a directory:
 * a relative token whose every segment starts uppercase is read as words.
 */
function isCapitalizedPair(core: string, segments: string[]): boolean {
  if (segments.length < 2) return false
  if (/^[/\\~]/.test(core) || /^[a-z]:/i.test(core)) return false
  return segments.every((segment) => /^[A-Z]/.test(segment))
}

/** Segment-level readings that are not plain words. */
const SEGMENT_WORDS: Record<string, string> = {
  www: "dáblio dáblio dáblio",
}

function isUrl(core: string): boolean {
  return URL_LIKE.test(core)
}

function isRateLike(bare: string): boolean {
  const match = RATE_TOKEN.exec(bare)
  if (!match) return false
  return /\d/.test(match[1]) || RATE_LEFT.test(match[1])
}

/** A rate with an identifier suffix is not a directory; retain both parts. */
export function separateRateIdentifier(token: string): string {
  const { lead, core, trail } = splitToken(token)
  const match = /^(.+?)_([\p{L}\p{N}_]+)$/u.exec(core)
  if (!match || !isRateLike(match[1])) return token
  return `${lead}${match[1]} ${match[2].replace(/_+/g, " ")}${trail}`
}

/** Split rate lists, not URL punctuation or decimal commas. Keep separators. */
export function splitRateList(token: string): string[] {
  if (isUrl(splitToken(token).core)) return [token]
  const parts = token.split(/((?<!\d),|,(?!\d)|;)/u)
  return parts.some((part) => isRateLike(splitToken(part).core)) ? parts : [token]
}

function isMonthYear(bare: string): boolean {
  const match = /^([a-z]{3})\/(\d{4})$/i.exec(bare)
  if (!match) return false
  return MONTHS.has(match[1].toLowerCase())
}

function isFileSegment(segment: string): boolean {
  const name = LOCATION_SUFFIX.exec(segment)?.[1] ?? segment
  // A dotfile (.htaccess, .env) is a file without an extension.
  if (/^\.[a-z]/i.test(name)) return true
  const dot = name.lastIndexOf(".")
  return dot > 0 && FILE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase())
}

function splitSegments(value: string): string[] {
  return value.replace(/\\/g, "/").split("/").filter(Boolean)
}

/** Removes the scheme and the host: only the path of a URL is spoken. */
function urlPathSegments(core: string): string[] {
  const value = core
    .replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//i, "")
    .replace(/^www\./i, "")
    .split(/[?#]/)[0]
  const slash = value.indexOf("/")
  return slash < 0 ? [] : splitSegments(value.slice(slash + 1))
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
function splitToken(token: string): { lead: string; core: string; trail: string } {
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

function isRoute(segments: string[], previousWord: string): boolean {
  if (segments.length === 0) return false
  const first = segments[0].toLowerCase()
  if (ROUTE_PREVIOUS.has(previousWord.toLowerCase())) return true
  if (segments.length > 1 && BRANCH_ROOTS.has(first)) return true
  return ROUTE_ROOTS.has(first)
}

/** `url`, `route`, `file` or `directory`, from the token and its context. */
export function classifyPath(core: string, previousWord = ""): PathKind {
  if (isUrl(core)) return "url"
  const segments = splitSegments(core)
  if (hasRouteParam(segments)) return "route"
  const tail = segments[segments.length - 1] ?? ""
  if (isFileSegment(tail)) return "file"
  if (isCapitalizedPair(core, segments)) return "route"
  if (isRoute(segments, previousWord)) return "route"
  return "directory"
}

/** One path segment as plain words, with `www` spelled out. */
function speakSegment(segment: string, rewrite?: SegmentRewriter, end = segment.length): string {
  const retain = (text: string, offset: number): string => text.slice(0, Math.max(0, end - offset))
  const prepared = rewrite ? rewrite(segment, retain) : retain(segment, 0)
  const cleaned = prepared
    .replace(/^:+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (!cleaned) return ""
  return SEGMENT_WORDS[cleaned.toLowerCase()] ?? cleaned
}

/** Omit unmarked extensions; keep explicit readings in the original file name. */
function speakFile(segment: string, rewrite?: SegmentRewriter): string {
  const location = LOCATION_SUFFIX.exec(segment)
  const name = location?.[1] ?? segment
  const dot = name.lastIndexOf(".")
  const end = /^\.[a-z]/i.test(name) || dot <= 0 ? name.length : dot
  const spoken = speakSegment(name, rewrite, end)
  return location ? `${spoken}, ${location[2].replace(/:/g, ", ")}` : spoken
}

/** Plain words for a path token. */
export function spokenPath(core: string, kind: PathKind = classifyPath(core), rewrite?: SegmentRewriter): string {
  if (kind === "url") {
    const segments = urlPathSegments(core)
    const tail = segments[segments.length - 1] ?? ""
    return tail ? speakFile(tail, rewrite) : ""
  }
  if (kind === "route") {
    // Every route segment is retained. Match against the intact source first,
    // so a marked reading may span separators without losing its context.
    // Files, directories and URLs deliberately rewrite only their retained tail.
    const speakRoute = (source: string): string => splitSegments(source)
      .map((segment) => speakSegment(segment)).filter(Boolean).join(" ")
    return rewrite ? rewrite(core, speakRoute) : speakRoute(core)
  }
  const segments = splitSegments(core)
  const tail = segments[segments.length - 1] ?? ""
  if (!tail) return ""
  return kind === "file" ? speakFile(tail, rewrite) : speakSegment(tail, rewrite)
}

/**
 * True for a token that must go through the path rules. Dates, versions,
 * fractions, rates and slash words such as `e/ou` are explicitly excluded.
 */
export function isPathLike(token: string): boolean {
  const bare = splitToken(token).core
  if (!bare) return false
  // A lone separator such as `/` is an operator or punctuation, not a path.
  if (/^[/\\]+$/.test(bare)) return false
  if (NON_PATH.has(bare.toLowerCase())) return false
  if (DATE_LIKE.test(bare) || isMonthYear(bare)) return false
  if (isRateLike(bare) || separateRateIdentifier(token) !== token) return false
  if (isUrl(bare)) return true
  if (/[/\\~]/.test(bare)) return true
  if (/^\.[a-z]/i.test(bare)) return true
  return isFileSegment(bare)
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
 * Rewrites every path-like token into words, so Libra never receives `/`,
 * `\`, `-`, `_`, route markers or unmarked file extensions.
 */
export function expandPaths(text: string, rewrite?: SegmentRewriter): string {
  const out: string[] = []
  let previous = ""
  const prepared = text.replace(/\S+/g, separateRateIdentifier)
  for (const piece of prepared.split(/(\s+)/).flatMap(splitRateList)) {
    if (!piece) continue
    if (/^\s+$/.test(piece)) {
      out.push(piece)
      continue
    }
    const { lead, core, trail } = splitToken(piece)
    // Month/year dates are read as two words, never as a directory.
    if (isMonthYear(core)) {
      out.push(`${lead}${core.replace("/", " ")}${trail}`)
      previous = lastWord(piece)
      continue
    }
    if (!isPathLike(piece)) {
      out.push(piece)
      previous = lastWord(piece)
      continue
    }
    const spoken = spokenPath(core, classifyPath(core, previous), rewrite)
    if (spoken) out.push(`${lead}${spoken}${trail}`)
    previous = lastWord(piece)
  }
  return tidySpacing(out.join(""))
}
