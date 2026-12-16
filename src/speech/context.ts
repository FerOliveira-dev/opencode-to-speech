import { rewriteUncuratedSource, speechEngine } from "./pronunciations"
import { withSymbolsProtected } from "./text"

/** Only canonical uppercase Roman numerals, from I to MMMCMXCIX. */
function romanValue(source: string): number | undefined {
  if (!source || !/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(source)) return undefined
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }
  return [...source].reduce((total, letter, index) => {
    const value = values[letter]
    return total + (value < (values[source[index + 1]] ?? 0) ? -value : value)
  }, 0)
}

/** Contextual numbers must be recognized before ranges and acronym spelling. */
export function expandContextualNumbers(text: string, language = "pt-BR"): string {
  const engine = speechEngine(language)
  if (!engine) return text
  const romanContexts = ["século", "inciso", "capítulo", "artigo", "título"]
  // Abbreviated contexts keep their source until the dictionary renders them.
  // Derive aliases from the user's readings instead of duplicating inc., séc., etc.
  const contextKeys = [...romanContexts, ...Object.entries(engine.pack.words)
    .filter(([, spoken]) => romanContexts.includes(spoken.toLowerCase()))
    .map(([key]) => key)]
  const contexts = contextKeys.sort((a, b) => b.length - a.length)
    .map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
  const romanPattern = new RegExp(String.raw`(?<![\p{L}\p{N}_])(${contexts})([ \t]+)([a-z]+)(?![\p{L}\p{N}_-])`, "giu")
  return withSymbolsProtected(text, (source) => {
    let out = rewriteUncuratedSource(source, engine, /(?<![\p{L}\p{N}_])CEP([ \t]*:[ \t]*|[ \t]+)(\d{5}-?\d{3})(?![\p{L}\p{N}_-])/giu, (match) =>
      `${match[0].slice(0, 3)}${match[1]}${match[2].replace(/-/g, "").split("").map((digit) => engine.pack.digits[digit]).join(" ")}`)
    out = rewriteUncuratedSource(out, engine, romanPattern, (match) => {
      const value = romanValue(match[3])
      return value === undefined ? match[0] : `${match[1]}${match[2]}${value}`
    })
    return out
  })
}
