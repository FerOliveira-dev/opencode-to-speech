// Text preparation and execution of local Libra synthesis.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { marked, type Token } from "marked"
import { initSync } from "../../tools/tts-normalize/tts_normalize.js"
import { synthesizeLibra } from "./libra.ts"
import type { TtsSettings } from "../settings/schema.ts"
import {
  applyCanonicalSpeechRules,
  expandUnits,
  normalizeStandaloneNumbers,
  splitCamelWords,
  withAbbreviationsProtected,
  withCuratedReadingsProtected,
} from "../speech/index.ts"
import { expandContextualNumbers } from "../speech/context.ts"
import { collapseRepeatedPunctuation } from "../speech/text.ts"
import { sanitizeSpeechSeparators } from "../speech/sanitize.ts"
import { classifySpeechSource } from "../speech/source.ts"
import { buildTokenPolicy } from "../speech/policy.ts"
import { isAdjacentAngleComparison, isMarkupPlaceholder } from "../speech/markup.ts"
import { agreeCounts } from "../speech/agreement.ts"
import {
  speechEngine,
  withRenderedPhrasesProtected,
  withRenderedReadingsProtected,
  type ClocksPack,
} from "../speech/pronunciations.ts"

/**
 * Speech preparation pipeline. Numbers, dates, clocks and money are written
 * out by the vendored tts-normalize WASM module (MIT); `marked` only extracts
 * prose, and the project's speech layer applies PT-BR rules to that prose.
 */
function locateNormalizer(): string {
  if (import.meta.url.startsWith("file:")) {
    const fromModule = fileURLToPath(new URL("../../tools/tts-normalize/tts_normalize.wasm", import.meta.url))
    // Bundled test runs place the module outside src/, so fall back to the
    // checkout root when the vendored module is not reachable from here.
    if (existsSync(fromModule)) return fromModule
  }
  return join(process.cwd(), "tools/tts-normalize/tts_normalize.wasm")
}

const normalizeModule = initSync(readFileSync(locateNormalizer()))

interface ExtractOptions {
  language: string
  punctuateHeadings: boolean
}

function walkTokens(tokens: Token[], output: string[], options: ExtractOptions): void {
  const context = tokens.map((token) => ("text" in token ? token.text : "")).join("")
  for (let position = 0; position < tokens.length; position++) {
    const token = tokens[position] as Token & { text?: string; tokens?: Token[]; items?: Token[] }
    switch (token.type) {
      case "space":
        output.push("\n\n")
        continue
      case "table":
      case "code":
      case "hr":
      case "def":
      case "image":
        // Layout blocks are not spoken.
        continue
      case "html": {
        const previous = tokens[position - 1]
        const next = tokens[position + 1]
        const before = previous && "text" in previous ? String(previous.text) : ""
        const after = next && "text" in next ? String(next.text) : ""
        const text = String(token.text ?? "")
        if (
          isMarkupPlaceholder(text, before, after, context) ||
          isAdjacentAngleComparison(text, before, after, context)
        ) {
          output.push(text)
        }
        continue
      }
      case "codespan":
        if (typeof token.text === "string") output.push(token.text)
        continue
      case "list":
        for (const item of (token as unknown as { items?: Array<{ tokens: Token[] }> }).items ?? []) {
          walkTokens(item.tokens, output, options)
          output.push("\n\n")
        }
        continue
      case "heading": {
        const collected: string[] = []
        if (token.tokens) walkTokens(token.tokens, collected, options)
        else if (typeof token.text === "string") collected.push(token.text)
        let heading = collected.join("").trimEnd()
        if (
          options.punctuateHeadings &&
          /[\p{L}\p{N}]/u.test(heading) &&
          !/[.!?…]$/.test(heading)
        ) {
          heading = heading.replace(/[,;:]+$/, "") + "."
        }
        output.push(heading, "\n")
        continue
      }
      case "paragraph":
      case "blockquote":
        if (token.tokens) walkTokens(token.tokens, output, options)
        else if (typeof token.text === "string") output.push(token.text)
        output.push("\n")
        continue
      case "br":
        output.push("\n")
        continue
      default:
        if (token.tokens) walkTokens(token.tokens, output, options)
        else if (typeof token.text === "string") output.push(token.text)
    }
  }
}

/** Removes standalone hexadecimal commit hashes from spoken prose. */
function removeCommitHashes(source: string): string {
  const candidate = /(?<![0-9a-z_-])[0-9a-f]{7,64}(?![0-9a-z_-])/gi
  let removed = false
  const stripped = source.replace(candidate, (token) => {
    const isHash = /\d/.test(token) && /[a-f]/i.test(token)
    if (!isHash) return token
    removed = true
    return ""
  })
  if (!removed) return source
  return stripped.replace(/[ \t]+(?=[,;:!?]|\.(?![\p{L}\p{N}]))/gu, "")
}

const TILDE = "\uE200"

function extractProse(text: string, language = "pt-BR", punctuateHeadings = false): string {
  let sentinel = TILDE
  while (text.includes(sentinel)) sentinel += TILDE
  const protectedSource = text.replace(/(?<=[\p{L}\p{N}])~(?=[\p{L}\p{N}])/gu, sentinel)
  const tokens = marked.lexer(protectedSource.replace(/\r\n?/g, "\n"), { gfm: true })
  const pieces: string[] = []
  walkTokens(tokens, pieces, { language, punctuateHeadings })
  const restored = pieces.join("").split(sentinel).join("~")
  return removeCommitHashes(restored)
    // Drop visual markers only; punctuation, currency and operators stay.
    .replace(/[→←↔↑↓⇒⇐⇔•▪■□▲▼●○✓✔✗✘]/gu, " ")
    .replace(/[ \t]{1,}/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n").trim()
}

/** Markdown in, plain prose out; no spoken labels are introduced here. */
export function stripMarkdown(text: string, language = "pt-BR"): string {
  return splitCamelWords(extractProse(text, language), language)
}

const compiledZeroHour = new WeakMap<ClocksPack, RegExp>()

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function aliasPattern(value: string | string[]): string {
  const values = Array.isArray(value) ? value : [value]
  return values.length === 1
    ? escapeRegExp(values[0])
    : `(?:${values.map(escapeRegExp).join("|")})`
}

function zeroHourExpression(clocks: ClocksPack | undefined): RegExp | undefined {
  if (!clocks) return undefined
  const cached = compiledZeroHour.get(clocks)
  if (cached) return cached
  const colonShape = ":00(?::\\d{2})?"
  const unitShape = clocks.zeroHour
    ? `${aliasPattern(clocks.zeroHour.hour)}(?:00(?:${aliasPattern(clocks.zeroHour.minute)}(?:\\d{1,2}(?:${aliasPattern(clocks.zeroHour.second)})?)?)?)?`
    : undefined
  const body = unitShape ? `(?:${colonShape}|${unitShape})` : colonShape
  const compiled = new RegExp(
    `(?<![\\p{L}\\p{N}_:+-])0{1,2}${body}(?![\\p{L}\\p{N}_]|:\\d)`,
    "gu",
  )
  compiledZeroHour.set(clocks, compiled)
  return compiled
}

function rewriteClockLabels(spoken: string, readings: ClocksPack["readings"]): string {
  let result = spoken
  for (const reading of readings) {
    result = result.replace(
      new RegExp(`^${escapeRegExp(reading.from)}\\b`),
      reading.to,
    )
  }
  return result
}

/**
 * The native normalizer reads the sign of a number — "-1" becomes "menos
 * um" — but keeps a plus intact, so a signed quantity (`+1 teste`, `+2 kB`,
 * whose unit pass keeps the sign glued for agreement) would reach the
 * synthesizer as a raw symbol read as "plus". This boundary supplies the
 * pack's "+" reading for the sign of a signed quantity only. Operator
 * symbols in prose (`2+3`, `C+1`, `+R$ 10`, `-R$ 5`) are the shared
 * operator reader's decision (`operators.ts`) and never reach this pass —
 * there is no second operator reader. A sign glued to a word character
 * gains the separating space. Without the pack reading nothing is invented.
 */
function readSignedQuantitySign(text: string, spoken: string | undefined): string {
  if (spoken === undefined || spoken === "") return text
  return text.replace(/\+(?=\d)/gu, (match, offset: number) =>
    `${offset > 0 && /[\p{L}\p{N}_]/u.test(text[offset - 1]) ? " " : ""}${spoken} `)
}

/** Map accepted currency aliases to forms the native normalizer recognizes. */
function normalizeCurrencyAliases(text: string, aliases: Record<string, string> = {}): string {
  return Object.entries(aliases)
    .sort(([a], [b]) => b.length - a.length)
    .reduce((result, [alias, canonical]) => result.replace(
      new RegExp(String.raw`(?<![\p{L}\p{N}_./\\:@?=&%#$])${escapeRegExp(alias)}(?=\s*\d+(?:\.\d{3})*(?:,\d+)?(?![\p{L}\p{N}_/\\]|[.,][\p{L}\p{N}_]))`, "giu"),
      () => canonical,
    ), text)
}

/** Normalizes numbers/dates/etc. for the selected language; `auto` is left alone. */
export function normalizeForSpeech(text: string, language = "pt-BR"): string {
  const locale = language.trim()
  if (!locale || locale.toLowerCase() === "auto") return text
  const engine = speechEngine(locale)
  const target = engine ? engine.pack.language : locale
  const aliased = normalizeCurrencyAliases(text, engine?.pack.currencyAliases)
  const signed = readSignedQuantitySign(aliased, engine?.pack.operators["+"])
  const clocks = engine?.pack.clocks
  const clockPattern = zeroHourExpression(clocks)
  const readings = clocks?.readings
  const prepared = clockPattern && readings
    ? signed.replace(clockPattern, (clock) => rewriteClockLabels(normalizeModule.normalize(clock, target), readings))
    : signed
  return normalizeModule.normalize(prepared, target)
}

/** A line break closes the previous sentence so the synthesizer pauses. */
function punctuateLineBreaks(text: string): string {
  const withStops = text.replace(/[ \t]*\n+[ \t]*/g, (boundary, offset: number) => {
    const breaks = boundary.match(/\n/g)?.length ?? 0
    const before = text.slice(0, offset).trimEnd()
    const after = text.slice(offset + boundary.length).trimStart()
    if (!before || !after) return boundary
    const stop = /[.!?…]$/.test(before) ? "" : "."
    return `${stop}${breaks > 1 ? "\n\n" : "\n"}`
  })
  return withStops.replace(/([,;:]+)[ \t]*(?=\.\n)/g, "")
}

/** Full server-side preparation of one reply for Libra TTS. */
export function cleanForSpeech(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  const prose = normalizeCurrencyAliases(
    punctuateLineBreaks(extractProse(text, language, engine !== undefined)),
    engine?.pack.currencyAliases,
  )
  if (!engine) return normalizeForSpeech(splitCamelWords(prose, language), language).trim()
  const contextual = expandContextualNumbers(prose, language)
  const normalize = (fragment: string) => normalizeForSpeech(expandUnits(fragment, { language }), language)
  const policy = buildTokenPolicy(engine, normalize)
  const speech = withRenderedReadingsProtected(contextual, language, (terminal) =>
    withAbbreviationsProtected(terminal, language, (abbreviated) =>
      withRenderedPhrasesProtected(abbreviated, language, (phased) => {
        const classified = classifySpeechSource(phased, normalize, language, policy)
        const prepared = withCuratedReadingsProtected(classified, engine, (source) =>
          expandUnits(source, {
            language,
            normalize: (fragment: string) => normalizeForSpeech(fragment, language),
          }),
        )
        return withRenderedPhrasesProtected(prepared, language, (phasedAgain) => {
          const collapsed = collapseRepeatedPunctuation(phasedAgain)
          const expanded = normalizeStandaloneNumbers(collapsed, engine.pack.numbers)
            .replace(/(?:(?<=\p{L}),(?=\d)|,(?=\p{L}))/gu, ", ")
          const normalized = normalizeForSpeech(expanded, language)
          const agreed = agreeCounts(normalized, engine.pack)
          return sanitizeSpeechSeparators(
            punctuateLineBreaks(applyCanonicalSpeechRules(agreed, language)),
          )
        })
      }),
    ),
  )
  return (
    /\s/u.test(prose) &&
    prose.endsWith(".") &&
    !/[.!?…]$/.test(speech) &&
    !engine.spokenLower.has(prose.toLowerCase())
  )
    ? `${speech}.`
    : speech
}

// --- Speech segmentation -----------------------------------------------------
// Specification shared by planReplySpeech and the automatic readers: `cleanForSpeech`
// has already normalized the text once, in the selected language, so the
// segmenter only decides WHERE to cut it — it never re-prepares anything.
//
// 1. Recognition: each line of the prepared text is a paragraph; inside a
//    paragraph a sentence ends at a run of . ! ? … that whitespace follows.
//    Paragraphs never mix into one chunk.
// 2. Size cutting: scan one bounded window and choose its last word boundary;
//    punctuation stays with the word before it. A hard character cut is used
//    only when the window contains no word boundary.
// 3. Packing: pieces are joined with single spaces into the largest groups
//    that fit the limit; a piece that alone fills the limit opens a chunk.
//
// The blocks module (speech/blocks.ts) is deliberately NOT reused here: it
// recognizes Markdown structure in raw replies, while this segmenter receives
// prose that cleanForSpeech already prepared — feeding prepared text back
// through Markdown recognition would confuse layout rules with spoken text.
// The public entry keeps the signature used by planReplySpeech and the readers.

const DEFAULT_CHUNK_LIMIT = 320
const SENTENCE_STOPS = new Set([".", "!", "?", "…"])

/** A limit below one character (or NaN) would stall cutting; clamp it. */
function resolveCapacity(requested: number): number {
  return Number.isNaN(requested) ? 1 : Math.max(1, requested)
}

/** Recognition: prepared text → paragraph groups of sentence fragments. */
function recognizeParagraphs(prepared: string): string[][] {
  const paragraphs: string[][] = []
  for (const line of prepared.split("\n")) {
    const flat = line.replace(/\s+/g, " ").trim()
    if (!flat) continue
    const sentences: string[] = []
    let start = 0
    for (let index = 0; index < flat.length; index++) {
      if (!SENTENCE_STOPS.has(flat[index])) continue
      let end = index + 1
      while (end < flat.length && SENTENCE_STOPS.has(flat[end])) end++
      // Consume a whole run even when it is terminal. Otherwise a long run
      // without following whitespace is rescanned from every character.
      index = end - 1
      // A stop ends a sentence only when whitespace follows it.
      if (end >= flat.length || flat[end] !== " ") continue
      sentences.push(flat.slice(start, end))
      start = end + 1
    }
    const tail = flat.slice(start)
    if (tail) sentences.push(tail)
    paragraphs.push(sentences)
  }
  return paragraphs
}

/** Find a readable cut in one bounded window, or hard-cut an unbroken token. */
function findCut(fragment: string, start: number, capacity: number): number {
  const hardEnd = Math.min(fragment.length, start + capacity)
  let lastWordBoundary = -1
  for (let index = start; index < hardEnd; index++) {
    if (/\s/u.test(fragment[index])) lastWordBoundary = index
  }
  return lastWordBoundary > start ? lastWordBoundary : hardEnd
}

/** Size cutting: keep each selected word boundary with its preceding phrase. */
function cutToCapacity(fragment: string, capacity: number): string[] {
  if (fragment.length <= capacity) return [fragment]
  const pieces: string[] = []
  let start = 0
  while (start < fragment.length) {
    // A cut is a boundary between tokens, not the beginning of the next
    // piece. Consume separators before opening the next window.
    while (start < fragment.length && /\s/u.test(fragment[start])) start++
    if (start >= fragment.length) break
    if (fragment.length - start <= capacity) {
      pieces.push(fragment.slice(start).trim())
      break
    }
    const cut = findCut(fragment, start, capacity)
    const head = fragment.slice(start, cut).trim()
    if (head) pieces.push(head)
    start = cut
  }
  return pieces
}

/** Packing: fragments joined with spaces into chunks that fit the limit. */
function packChunks(fragments: string[], capacity: number): string[] {
  const output: string[] = []
  let open: string[] = []
  let openLength = 0
  const flush = (): void => {
    if (!open.length) return
    output.push(open.join(" "))
    open = []
    openLength = 0
  }
  for (const piece of fragments) {
    if (piece.length === 0) continue
    if (open.length && openLength + 1 + piece.length > capacity) flush()
    openLength += open.length ? 1 + piece.length : piece.length
    open.push(piece)
  }
  flush()
  return output
}

/** Splits prepared text into chunks of at most `maxChars` characters. */
export function splitForSpeech(text: string, maxChars = DEFAULT_CHUNK_LIMIT, language = "pt-BR"): string[] {
  const capacity = resolveCapacity(maxChars)
  const output: string[] = []
  for (const paragraph of recognizeParagraphs(cleanForSpeech(text, language))) {
    const pieces: string[] = []
    for (const sentence of paragraph) {
      // Avoid spreading arbitrarily many pieces into Array.push: a long
      // separator-free reply and a one-character limit can exceed the engine's
      // argument-count ceiling even though every individual cut makes progress.
      for (const piece of cutToCapacity(sentence, capacity)) pieces.push(piece)
    }
    for (const chunk of packChunks(pieces, capacity)) output.push(chunk)
  }
  return output
}

export async function synthesize(
  text: string,
  tts: TtsSettings,
  signal?: AbortSignal,
): Promise<Buffer> {
  return synthesizeLibra([cleanForSpeech(text, tts.libraLanguage ?? "")], signal, {
    engine: "libra",
    voice: tts.voice,
    style: tts.libraStyle,
    lang: tts.libraLanguage,
    pace: tts.libraPace,
    seed: tts.libraSeed,
    temperature: tts.libraTemperature,
    gap: tts.libraGap,
    gpu: tts.libraGpu ?? undefined,
  })
}

export async function streamSpeech(text: string, tts: TtsSettings, write: (chunk: Buffer) => void, signal?: AbortSignal): Promise<void> {
  return streamPreparedSpeech(cleanForSpeech(text, tts.libraLanguage ?? ""), tts, write, signal)
}

/** Streams server-prepared blocks that were already normalized exactly once. */
export async function streamPreparedSpeech(
  text: string,
  tts: TtsSettings,
  write: (chunk: Buffer) => void,
  signal?: AbortSignal,
  format?: "wav",
): Promise<void> {
  let wavHeaderWritten = false
  await synthesizeLibra([text], signal, {
    engine: "libra",
    voice: tts.voice,
    style: tts.libraStyle,
    lang: tts.libraLanguage,
    pace: tts.libraPace,
    seed: tts.libraSeed,
    temperature: tts.libraTemperature,
    gap: tts.libraGap,
    gpu: tts.libraGpu ?? undefined,
    onAudio: (pcm) => {
      if (format === "wav") {
        if (!wavHeaderWritten) {
          // Unknown-length PCM WAV so native players can start before EOF.
          const header = Buffer.alloc(44)
          header.write("RIFF", 0)
          header.writeUInt32LE(0xffffffff, 4)
          header.write("WAVEfmt ", 8)
          header.writeUInt32LE(16, 16)
          header.writeUInt16LE(1, 20)
          header.writeUInt16LE(1, 22)
          header.writeUInt32LE(24000, 24)
          header.writeUInt32LE(48000, 28)
          header.writeUInt16LE(2, 32)
          header.writeUInt16LE(16, 34)
          header.write("data", 36)
          header.writeUInt32LE(0xffffffff, 40)
          write(header)
          wavHeaderWritten = true
        }
        write(pcm)
        return
      }
      // Framed PCM: [uint32 LE byte count][PCM16 mono 24 kHz], one frame per sentence.
      const prefixed = Buffer.alloc(4)
      prefixed.writeUInt32LE(pcm.length)
      write(Buffer.concat([prefixed, pcm]))
    },
  })
  // A zero-size frame marks end of stream for the incremental player.
  if (format !== "wav") write(Buffer.alloc(4))
}

export function ttsMimeType(_tts: TtsSettings): string {
  return "audio/wav"
}
