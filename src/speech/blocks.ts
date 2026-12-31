import { speechEngine } from "./pronunciations.ts"
import type { PronunciationPack } from "./pronunciations.ts"
import { HTML_ELEMENTS } from "./markup.ts"

const abbreviationCache = new WeakMap<PronunciationPack, string[]>()

/** The abbreviation keys of the SELECTED pack, from its `abbreviations.marks`
 * data: a word key ending with any accepted mark guards a sentence boundary.
 * Without the section no key is an abbreviation — the engine holds no mark
 * set of its own. The cache is keyed by the pack object: a spread pack that
 * changes the marks rebuilds the set (identity, never name). */
function abbreviationsOf(pack: PronunciationPack): string[] {
  let keys = abbreviationCache.get(pack)
  if (!keys) {
    const marks = pack.abbreviations?.marks ?? []
    keys = Object.keys(pack.words).filter((word) => marks.some((mark) => word.endsWith(mark))).map((word) => word.toLowerCase())
    abbreviationCache.set(pack, keys)
  }
  return keys
}

/** Raw Markdown blocks. Never normalize a fragment that is still being written.
 * The optional language selects the pack whose abbreviations guard sentence
 * boundaries. Omitting the language applies the central default selection; an
 * EXPLICIT language without a pack gets an empty abbreviation set — never an
 * implicit linguistic fallback (the splitter simply has no abbreviation guard,
 * like the classifier's bare path). */
export function speechBlocks(source: string, final = false, target = 320, language?: string): { blocks: string[]; rest: string } {
  const engine = speechEngine(language)
  const abbreviations = engine ? abbreviationsOf(engine.pack) : []
  const blocks: string[] = []
  let start = 0
  let inline = 0
  let fence = ""
  let brackets = 0
  let parentheses = 0
  let lineStart = 0
  let structural = false
  const emit = (end: number): void => {
    blocks.push(source.slice(start, end))
    start = end
    structural = false
  }
  for (let index = 0; index < source.length; index++) {
    if (index === lineStart && !inline) {
      const lineEnd = source.indexOf("\n", index)
      const line = source.slice(index, lineEnd < 0 ? undefined : lineEnd)
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
      if (marker) {
        if (!fence) fence = marker
        else if (marker[0] === fence[0] && marker.length >= fence.length && /^\s*$/.test(line.slice(line.indexOf(marker) + marker.length))) fence = ""
        structural = true
        // A fence is not an inline code span.
        index += line.length - 1
        continue
      }
      if (/^(?: {4}|\t| {0,3}(?:[#>|]|[-+*]\s|\d+[.)]\s))/.test(line) || /[|*_~]/.test(line) || /<\/?[A-Za-z!]/.test(line)) structural = true
    }
    const character = source[index]
    if (character === "\n") lineStart = index + 1
    if (fence) continue
    if (character === "\\") { index++; continue }
    if (character === "`") {
      const run = /^`+/.exec(source.slice(index))![0].length
      if (!inline) inline = run
      else if (inline === run) inline = 0
      index += run - 1
      continue
    }
    if (inline) continue
    if (character === "[") brackets++
    if (character === "]") brackets = Math.max(0, brackets - 1)
    if (character === "(") parentheses++
    if (character === ")") parentheses = Math.max(0, parentheses - 1)
    if (brackets || parentheses) continue
    const boundary = /^\n[ \t\r]*\n(?:[ \t\r]*\n)*/.exec(source.slice(index))
    if (boundary) {
      // Wait for the next block's first character: a split CR/LF or marker
      // must not change the interpretation of the paragraph just emitted.
      const end = index + boundary[0].length
      const fragment = source.slice(start, end)
      const continuesList = /^\s*(?:[-+*]|\d+[.)])\s/.test(fragment) && /^(?:[ \t]|[-+*]|\d)/.test(source.slice(end))
      if ((end < source.length || final) && !continuesList && !needsDocumentContext(fragment)) emit(end)
      index = end - 1
      lineStart = end
      continue
    }
    if (structural || !/[.!?…]/.test(character) || index - start < target || needsDocumentContext(source.slice(start, index + 1))) continue
    const whitespace = /^\s+/.exec(source.slice(index + 1))?.[0]
    if (!whitespace || index + 1 + whitespace.length >= source.length) continue
    if (character === ".") {
      const prefix = source.slice(start, index + 1).toLowerCase()
      if (abbreviations.some((word) => prefix.endsWith(word) && !/[\p{L}\p{N}_]/u.test(prefix[prefix.length - word.length - 1] ?? ""))) continue
      // Initials and numbered list prefixes are not sentence boundaries.
      if (/(?:^|\s)(?:[A-Za-z]|\d+)\.$/.test(prefix)) continue
    }
    emit(index + 1 + whitespace.length)
  }
  if (final && start < source.length) emit(source.length)
  return { blocks, rest: source.slice(start) }
}

/** Definitions and paired HTML may depend on text in a later paragraph. */
function needsDocumentContext(source: string): boolean {
  const prose = source.replace(/(`+)[\s\S]*?\1/g, "")
  if (/(?<!!)\[[^\]\n]+\](?!\()/u.test(prose)) return true
  const tags: string[] = []
  for (const match of prose.matchAll(/<(\/?)([A-Za-z][\w-]*)\b[^>]*>/g)) {
    const name = match[2].toLowerCase()
    if (/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name) || /\/>$/.test(match[0])) continue
    if (!match[1] && (HTML_ELEMENTS.has(name) || /(?:^|\n)[ \t]*$/.test(prose.slice(0, match.index)))) tags.push(name)
    else if (tags.at(-1) === name) tags.pop()
  }
  return tags.length > 0
}
