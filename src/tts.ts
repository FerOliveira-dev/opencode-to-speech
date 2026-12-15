import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { marked, type Token } from "marked"
import { initSync } from "../tools/tts-normalize/tts_normalize.js"
import { synthesizePocket } from "./pocket"
import type { TtsSettings } from "./settings"
import { applyAbbreviations, applyBeforeNormalization, applyInlinePhrases, applySpeechRules, applySpellingRules, expandOperatorSeparators, expandSymbols, expandUnits, normalizeStandaloneNumbers, spellLoneLetters, splitCamelWords } from "./speech/index"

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

function collect(tokens: Token[], out: string[], language: string): void {
  for (const token of tokens) {
    switch (token.type) {
      case "space":
        out.push("\n\n")
        break
      // Tables and fenced code are layout, not speech.
      case "table":
      case "code":
      case "hr":
      case "html":
      case "def":
      case "image":
        break
      // Inline code is read like the same text in plain prose: operators, units,
      // then file names and paths (known extensions are omitted), then every
      // remaining separator (slash, dash, underscore, dot) becomes a pause. A
      // whole hexadecimal span is a commit hash: dropped. Full dates and
      // contextual pronunciations such as SHA-256 and .cpp keep their readings.
      case "codespan": {
        if (typeof token.text === "string" && dropCommitHashes(token.text, "inline")) {
          const numbers: string[] = []
          // Protect full dates, signs and decimal/grouping dots from separator pauses.
          const prepared = applyInlinePhrases(applySpellingRules(expandUnits(expandSymbols(expandOperatorSeparators(applyAbbreviations(spellLoneLetters(token.text, language), language), { language }), { language }), { language }), language), language)
            .replace(/(?<![\p{L}\p{N}/])(?:\d{1,2}\/\d{1,2}\/\d{4}(?![\p{L}\p{N}/])|[-+]?\d+(?:[.,]\d+)*(?![\p{L}\p{N}]))/gu, (number) => {
              numbers.push(number)
              return `\u0001${numbers.length - 1}\u0001`
            })
          const words = prepared
            .split(/[/_.\-]+/)
            .map((word) => splitCamelWords(word, language).trim())
            .filter(Boolean)
            .join(", ")
            .replace(/\u0001(\d+)\u0001/g, (_, index: string) => numbers[Number(index)])
          if (words) out.push(words)
        }
        break
      }
      case "list":
        for (const item of token.items) {
          collect(item.tokens, out, language)
          out.push("\n\n")
        }
        break
      case "paragraph":
      case "heading":
      case "blockquote":
        if ("tokens" in token && token.tokens) collect(token.tokens, out, language)
        else if ("text" in token && typeof token.text === "string") out.push(token.text)
        out.push("\n")
        break
      case "br":
        out.push("\n")
        break
      default:
        if ("tokens" in token && token.tokens) collect(token.tokens, out, language)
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

function markdownProse(text: string, language = "pt-BR"): string {
  const tokens = marked.lexer(text.replace(/\r\n?/g, "\n"), { gfm: true })
  const out: string[] = []
  collect(tokens, out, language)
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
  return withStops.replace(/([,;:]+)[ \t]*(?=\.)/g, "")
}

/**
 * The text that should reach Libra: prose without Markdown, normalized for
 * speech. PT-BR also gets the manual layer: paths become words, units run
 * before number normalization, then the word-level rules run after it.
 */
export function cleanForSpeech(text: string, language = "pt-BR"): string {
  const portuguese = isPortuguese(language)
  const prose = addLineBreakPauses(markdownProse(text, language))
  if (!portuguese) return normalizeForSpeech(splitCamelWords(prose), language).trim()
  // Paths are classified before camelCase splitting: otherwise a camelCase
  // segment would break the token in two and lose its path context.
  // Units must expand before camelCase splitting and acronym spelling:
  // kB is kilobytes (not k + B), and GB is gigabytes (not G + B).
  // Spaced arithmetic must win over numeric ranges (`5 - 2`) and separators.
  const prepared = splitCamelWords(applySpellingRules(expandUnits(expandSymbols(expandOperatorSeparators(prose))), language))
  // Separate comma-delimited items so the next number reaches normalization.
  // A decimal comma follows a digit, not a letter, and stays untouched.
  const expanded = normalizeStandaloneNumbers(applyBeforeNormalization(prepared))
    .replace(/(?<=\p{L}),(?=[\p{L}\p{N}])/gu, ", ")
  return applySpeechRules(normalizeForSpeech(expanded, language))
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
  const cleaned = cleanForSpeech(text, language)
  const paragraphs = cleaned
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

  return chunks
}

export async function synthesize(text: string, tts: TtsSettings, signal?: AbortSignal): Promise<Buffer> {
  return synthesizePocket([cleanForSpeech(text, tts.libraLanguage ?? "")], signal, { engine: "libra", voice: tts.voice, style: tts.libraStyle, lang: tts.libraLanguage, pace: tts.libraPace, seed: tts.libraSeed, temperature: tts.libraTemperature, gap: tts.libraGap })
}

export async function streamSpeech(text: string, tts: TtsSettings, write: (chunk: Buffer) => void, signal?: AbortSignal): Promise<void> {
  await synthesizePocket([cleanForSpeech(text, tts.libraLanguage ?? "")], signal, {
    engine: "libra", voice: tts.voice, style: tts.libraStyle, lang: tts.libraLanguage, pace: tts.libraPace, seed: tts.libraSeed, temperature: tts.libraTemperature, gap: tts.libraGap,
    onAudio: (pcm) => { const header = Buffer.alloc(4); header.writeUInt32LE(pcm.length); write(Buffer.concat([header, pcm])) },
  })
  write(Buffer.alloc(4))
}

export function ttsMimeType(_tts: TtsSettings): string { return "audio/wav" }
