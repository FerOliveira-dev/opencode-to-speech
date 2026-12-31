import { rewriteUncuratedSource, speechEngine, type SpeechEngine } from "./pronunciations.ts"
import { withSymbolsProtected } from "./text.ts"
import { buildTokenPolicy } from "./policy.ts"
import type { ContextualPack } from "./pronunciations.ts"

/** Only canonical uppercase Roman numerals, from I to MMMCMXCIX. */
function romanValue(source: string): number | undefined {
  if (!source || !/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(source)) return undefined
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
  return [...source].reduce((total, letter, index) => {
    const value = values[letter]
    return total + (value < (values[source[index + 1]] ?? 0) ? -value : value)
  }, 0)
}

const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** The digit shape of a contextual reading, from the pack's groups: each
 * group is a run of digits, and the optional hyphen sits between groups. */
function digitShape(entry: ContextualPack["digitReadings"][number]): string {
  return entry.groups
    .map((count, index) => `${index > 0 && entry.hyphen ? "-?" : ""}\\d{${count}}`)
    .join("")
}

/** One contextual digit reading: the trigger word and the formatted number
 * are pack data; the algorithm reads every digit by the pack's digit names.
 * No trigger and no digit format is hardcoded. */
function rewriteDigitReading(text: string, engine: SpeechEngine, entry: ContextualPack["digitReadings"][number]): string {
  const pattern = new RegExp(String.raw`(?<![\p{L}\p{N}_])${escapeLiteral(entry.trigger)}([ \t]*:[ \t]*|[ \t]+)(${digitShape(entry)})(?![\p{L}\p{N}_-])`, "giu")
  return rewriteUncuratedSource(text, engine, pattern, (match) =>
    `${match[0].slice(0, entry.trigger.length)}${match[1]}${match[2].replace(/-/g, "").split("").map((digit) => engine.pack.digits[digit]).join(" ")}`)
}

/** Contextual numbers must be recognized before ranges and acronym spelling. */
export function expandContextualNumbers(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  const romanContexts = engine.pack.nomenclature?.romanContexts ?? []
  // Abbreviated contexts keep their source until the dictionary renders them.
  // Derive aliases from the user's readings instead of duplicating inc., séc., etc.
  const contextKeys = [...romanContexts, ...Object.entries(engine.pack.words)
    .filter(([, spoken]) => romanContexts.includes(spoken.toLowerCase()))
    .map(([key]) => key)]
  const contexts = contextKeys.sort((a, b) => b.length - a.length)
    .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
  const romanPattern = new RegExp(String.raw`(?<![\p{L}\p{N}_])(${contexts})([ \t]+)([a-z]+)(?![\p{L}\p{N}_-])`, "giu")
  // Contextual digit readings come from the pack: without the section the
  // algorithm never runs (a capability, never a language name).
  const digitReadings = engine.pack.contextual?.digitReadings ?? []
  return withSymbolsProtected(text, (source) => {
    let out = source
    for (const entry of digitReadings) out = rewriteDigitReading(out, engine, entry)
    out = rewriteUncuratedSource(out, engine, romanPattern, (match) => {
      const value = romanValue(match[3])
      return value === undefined ? match[0] : `${match[1]}${match[2]}${value}`
    })
    return out
  }, buildTokenPolicy(engine))
}