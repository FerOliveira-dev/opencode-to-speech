import { isPathLike } from "./paths.ts"
import type { TokenPolicy } from "./tokens.ts"

/**
 * Protects path-like tokens so word rules never touch them. The protection
 * decision is the classifier's: callers with a language inject the shared
 * policy; without one the classifier runs with its default (empty) policy.
 */
export function withSymbolsProtected(text: string, run: (input: string) => string, policy?: TokenPolicy): string {
  const saved: string[] = []
  const masked = text.replace(/\S+/g, (token) => {
    if (!isPathLike(token, policy)) return token
    saved.push(token)
    return `\u0001${saved.length - 1}\u0001`
  })
  const result = run(masked)
  return result.replace(/\u0001(\d+)\u0001/g, (_, index: string) => saved[Number(index)] ?? "")
}

/**
 * Repeated separators collapse to a single mark: `,,`, `, ;` and `:.` runs
 * become one punctuation mark. Sentence punctuation is untouched — only
 * repeated [,;:] runs before another mark collapse. One shared definition:
 * the final tidy spacing and the early pipeline normalization agree, so a
 * repeated-punctuation reading converges with its single-mark form.
 */
export function collapseRepeatedPunctuation(text: string): string {
  return text.replace(/([,;:])\s*(?=[,.;:!?])/gu, "")
}

/** Collapses the whitespace left behind by the rewrites above. */
export function tidySpacing(text: string): string {
  return collapseRepeatedPunctuation(text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/ +([,.;:!?])/g, "$1"))
    .trim()
}
