import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { marked, type Token } from "marked"
import { initSync } from "../tools/tts-normalize/tts_normalize.js"
import { synthesizeLibra } from "./libra"
import type { TtsSettings } from "./settings"
import { withAbbreviationsProtected, applyBeforeNormalization, applyInlinePhrases, applySpeechRules, applySpellingRules, expandOperatorSeparators, expandSymbols, expandUnits, normalizeStandaloneNumbers, spellLoneLetters, splitCamelWords } from "./speech/index"
import { expandContextualNumbers } from "./speech/context"
import { classifySpeechSource } from "./speech/source"
import { isAdjacentAngleComparison, isMarkupPlaceholder } from "./speech/markup"
import { agreePortugueseCounts } from "./speech/lang/pt"
import { speechEngine } from "./speech/pronunciations"

/**
 * Text normalization is delegated to tts-normalize (MIT, WebAssembly), the
 * normalizer used by pocket-tts-server. It writes numbers, dates, times,
 * money and abbreviations as words in the target language. It does not
 * invent spoken labels for Markdown, so `marked` only extracts the prose.
 */
function wasmPath(): string {
  if (import.meta.url.startsWith("file:")) {
    return fileURLToPath(new URL("../tools/tts-normalize/tts_normalize.wasm", import.meta.url))
  }
  return join(process.cwd(), "tools/tts-normalize/tts_normalize.wasm")
}

const normalizer = initSync(readFileSync(wasmPath()))

function collect(tokens: Token[], out: string[], language: string, punctuateHeadings = false): void {
  const context = tokens.map((token) => "text" in token ? token.text : "").join("")
  for (const [index, token] of tokens.entries()) {
    switch (token.type) {
      case "space":
        out.push("\n\n")
        break
      // Tables and fenced code are layout, not speech.
      case "table":
      case "code":
      case "hr":
      case "def":
      case "image":
        break
      case "html": {
        const previous = tokens[index - 1]
        const next = tokens[index + 1]
        const before = previous && "text" in previous ? previous.text : ""
        const after = next && "text" in next ? next.text : ""
        if (isMarkupPlaceholder(token.text, before, after, context) || isAdjacentAngleComparison(token.text, before, after, context)) out.push(token.text)
        break
      }
      // Keep source intact for the shared classifier. Only a whole inline hash
      // and an explicitly written sequence of lone letters need inline context.
      case "codespan": {
        if (typeof token.text === "string" && dropCommitHashes(token.text, "inline")) {
          out.push(spellLoneLetters(token.text, language))
        }
        break
      }
      case "list":
        for (const item of token.items) {
          collect(item.tokens, out, language, punctuateHeadings)
          out.push("\n\n")
        }
        break
      case "heading": {
        const parts: string[] = []
        if ("tokens" in token && token.tokens) collect(token.tokens, parts, language, punctuateHeadings)
        else if (typeof token.text === "string") parts.push(token.text)
        let heading = parts.join("").trimEnd()
        if (punctuateHeadings && /[\p{L}\p{N}]/u.test(heading) && !/[.!?…]$/.test(heading)) heading = heading.replace(/[,;:]+$/, "") + "."
        out.push(heading, "\n")
        break
      }
      case "paragraph":
      case "blockquote":
        if ("tokens" in token && token.tokens) collect(token.tokens, out, language, punctuateHeadings)
        else if ("text" in token && typeof token.text === "string") out.push(token.text)
        out.push("\n")
        break
      case "br":
        out.push("\n")
        break
      default:
        if ("tokens" in token && token.tokens) collect(token.tokens, out, language, punctuateHeadings)
        else if ("text" in token && typeof token.text === "string") out.push(token.text)
    }
  }
}

/**
 * A commit hash written in prose: a standalone hexadecimal token that mixes
 * letters and digits. Inline code drops any 7+ hex span; prose also requires a
 * digit and a letter, so plain numbers like `1234567` and words such as
 * `defaced` keep their reading.
 */
const HEX_HASH = "[0-9a-f]{7,64}"
const INLINE_COMMIT_HASH = new RegExp(`^${HEX_HASH}$`, "i")
const PROSE_COMMIT_HASH = new RegExp(`(?<![0-9a-z_-])${HEX_HASH}(?![0-9a-z_-])`, "gi")

// Inline events understood by Libra. They must survive Markdown removal and
// the PT-BR normalizer untouched; otherwise they are read aloud as words.
const LIBRA_INLINE_TAGS = new Set([
  "laugh", "chuckle", "giggle", "snicker", "sigh", "gasp", "breath", "heavy breath",
  "exhales", "phew", "short pause", "long pause", "cough", "throat-clearing", "sneeze",
  "yawn", "sob", "cry", "whimper", "groan", "tsk", "shout",
])
const LIBRA_INLINE_TAG = /<[^<>]{1,40}>/g
const LIBRA_TAG_PLACEHOLDER = /\ue000([\ue100-\uf8ff])/g

function maskLibraTags(text: string): { text: string; restore(value: string): string } {
  const tags: string[] = []
  const masked = text.replace(LIBRA_INLINE_TAG, (tag) => {
    const normalized = tag.slice(1, -1).replace(/\s+/g, " ").toLowerCase()
    if (!LIBRA_INLINE_TAGS.has(normalized)) return tag
    tags.push(`<${normalized}>`)
    return `\ue000${String.fromCharCode(0xe100 + tags.length - 1)}`
  })
  return {
    text: masked,
    restore: (value) => value.replace(LIBRA_TAG_PLACEHOLDER, (_, code: string) => tags[code.charCodeAt(0) - 0xe100] ?? ""),
  }
}

function dropCommitHashes(text: string, context: "prose" | "inline" = "prose"): string {
  if (context === "inline") return INLINE_COMMIT_HASH.test(text) ? "" : text
  const cleaned = text.replace(PROSE_COMMIT_HASH, (token) => (
    /\d/.test(token) && /[a-f]/i.test(token) ? "" : token
  ))
  if (cleaned === text) return text
  return cleaned
    // Close the gap the hash left before a full stop or comma, but keep a
    // dotfile such as `.env` attached to its sentence.
    .replace(/[ \t]+(?=[,;:!?]|\.(?![\p{L}\p{N}]))/gu, "")
}

function markdownProse(text: string, language = "pt-BR", punctuateHeadings = false): string {
  const tokens = marked.lexer(text.replace(/\r\n?/g, "\n"), { gfm: true })
  const out: string[] = []
  collect(tokens, out, language, punctuateHeadings)
  const prose = dropCommitHashes(out.join(""))
    // Drop only selected visual markers; keep punctuation, operators and currency.
    .replace(/[→←↔↑↓⇒⇐⇔•▪■□▲▼●○✓✔✗✘]/gu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return prose
}

/** Markdown in, plain prose out. No spoken labels are added. */
export function stripMarkdown(text: string, language = "pt-BR"): string {
  return splitCamelWords(markdownProse(text, language), language)
}

/** Only an explicitly Portuguese locale enables the manual PT-BR layer. */
function isPortuguese(language: string): boolean {
  return /^pt(?:[-_][a-z0-9]+)*$/i.test(language.trim())
}

/** Normalize in the selected language; auto must not implicitly become Portuguese. */
export function normalizeForSpeech(text: string, language = "pt-BR"): string {
  const locale = language.trim()
  if (!locale || locale.toLowerCase() === "auto") return text
  return normalizer.normalize(text, isPortuguese(locale) ? "pt-BR" : locale)
}

/** A line break closes the previous sentence with a full stop, so Libra pauses. */
function addLineBreakPauses(text: string): string {
  const withStops = text.replace(/[ \t]*\n+[ \t]*/g, (boundary, offset: number) => {
    const lineBreaks = (boundary.match(/\n/g) ?? []).length
    const before = text.slice(0, offset).trimEnd()
    const after = text.slice(offset + boundary.length).trimStart()
    if (!before || !after) return boundary
    const stop = /[.!?…]$/.test(before) ? "" : "."
    return `${stop}${lineBreaks > 1 ? "\n\n" : "\n"}`
  })
  // A comma, semicolon or colon right before the inserted stop would read as two pauses.
  return withStops.replace(/([,;:]+)[ \t]*(?=\.\n)/g, "")
}

/**
 * The text that should reach Libra: prose without Markdown, normalized for
 * speech. PT-BR also gets the manual layer: paths become words, units run
 * before number normalization, then the word-level rules run after it.
 */
export function cleanForSpeech(text: string, language = "pt-BR"): string {
  const masked = maskLibraTags(text)
  const portuguese = isPortuguese(language)
  const prose = addLineBreakPauses(markdownProse(masked.text, language, portuguese))
  if (!portuguese) return masked.restore(normalizeForSpeech(splitCamelWords(prose), language).trim())
  // Paths are classified before camelCase splitting: otherwise a camelCase
  // segment would break the token in two and lose its path context.
  // Units must expand before camelCase splitting and acronym spelling:
  // kB is kilobytes (not k + B), and GB is gigabytes (not G + B).
  // Spaced arithmetic must win over numeric ranges (`5 - 2`) and separators.
  const contextual = expandContextualNumbers(prose, language)
  const cleaned = withAbbreviationsProtected(contextual, language, (abbreviated) => {
    const arithmetic = expandOperatorSeparators(abbreviated)
    const classified = classifySpeechSource(arithmetic, (token) => normalizeForSpeech(expandUnits(token), language), language)
    const prepared = splitCamelWords(applyInlinePhrases(applySpellingRules(expandUnits(expandSymbols(classified)), language), language))
    // Separate comma-delimited items so the next number reaches normalization.
    // A decimal comma follows a digit, not a letter, and stays untouched.
    const expanded = normalizeStandaloneNumbers(applyBeforeNormalization(prepared))
      .replace(/(?<=\p{L}),(?=[\p{L}\p{N}])/gu, ", ")
    const normalized = normalizeForSpeech(expanded, language)
    const agreed = agreePortugueseCounts(normalized, speechEngine(language)!.pack.units)
    return applySpeechRules(agreed)
  })
  return masked.restore(cleaned)
}

function splitLongSentence(sentence: string, maxChars: number): string[] {
  if (sentence.length <= maxChars) return [sentence]
  const parts: string[] = []
  let rest = sentence
  while (rest.length > maxChars) {
    let cut = Math.max(
      rest.lastIndexOf(", ", maxChars),
      rest.lastIndexOf("; ", maxChars),
      rest.lastIndexOf(": ", maxChars),
      rest.lastIndexOf(" ", maxChars),
    )
    if (cut < maxChars * 0.4) cut = maxChars
    parts.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) parts.push(rest)
  return parts.filter(Boolean)
}

/**
 * Splits a reply into speakable chunks with no character limit on the reply:
 * paragraphs, then sentences, then a hard split only for giant sentences.
 * The concatenation of the chunks preserves every spoken word.
 */
export function splitForSpeech(text: string, maxChars = 320, language = "pt-BR"): string[] {
  const masked = maskLibraTags(cleanForSpeech(text, language))
  const paragraphs = masked.text
    .split(/\n+/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean)

  const chunks: string[] = []
  for (const paragraph of paragraphs) {
    const sentences = paragraph.split(/(?<=[.!?…])\s+/)
    let current = ""
    for (const sentence of sentences) {
      for (const piece of splitLongSentence(sentence, maxChars)) {
        if (!piece) continue
        if (!current) {
          current = piece
          continue
        }
        if (current.length + 1 + piece.length <= maxChars) {
          current = `${current} ${piece}`
        } else {
          chunks.push(current)
          current = piece
        }
      }
    }
    if (current) chunks.push(current)
  }

  return chunks.map(masked.restore)
}

export async function synthesize(text: string, tts: TtsSettings, signal?: AbortSignal): Promise<Buffer> {
  return synthesizeLibra([cleanForSpeech(text, tts.libraLanguage ?? "")], signal, { engine: "libra", voice: tts.voice, style: tts.libraStyle, lang: tts.libraLanguage, pace: tts.libraPace, seed: tts.libraSeed, temperature: tts.libraTemperature, gap: tts.libraGap, gpu: tts.libraGpu ?? undefined })
}

export async function streamSpeech(text: string, tts: TtsSettings, write: (chunk: Buffer) => void, signal?: AbortSignal): Promise<void> {
  return streamPreparedSpeech(cleanForSpeech(text, tts.libraLanguage ?? ""), tts, write, signal)
}

/** Server-prepared blocks have already passed through normalization exactly once. */
export async function streamPreparedSpeech(text: string, tts: TtsSettings, write: (chunk: Buffer) => void, signal?: AbortSignal, format?: "wav", drainOnAbort = false): Promise<void> {
  let started = false
  await synthesizeLibra([text], signal, {
    drainOnAbort,
    engine: "libra", voice: tts.voice, style: tts.libraStyle, lang: tts.libraLanguage, pace: tts.libraPace, seed: tts.libraSeed, temperature: tts.libraTemperature, gap: tts.libraGap, gpu: tts.libraGpu ?? undefined,
    onAudio: (pcm) => {
      if (format === "wav") {
        if (!started) {
          // Unknown-length PCM WAV: native players can consume samples as they
          // arrive rather than waiting for a final file length or HTTP EOF.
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
          started = true
        }
        write(pcm)
      } else {
        const header = Buffer.alloc(4)
        header.writeUInt32LE(pcm.length)
        write(Buffer.concat([header, pcm]))
      }
    },
  })
  if (format !== "wav") write(Buffer.alloc(4))
}

export function ttsMimeType(_tts: TtsSettings): string { return "audio/wav" }
