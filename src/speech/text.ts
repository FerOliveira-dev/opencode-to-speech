import { isPathLike } from "./paths"

/** Protects path-like tokens so word rules never touch them. */
export function withSymbolsProtected(text: string, run: (input: string) => string): string {
  const saved: string[] = []
  const masked = text.replace(/\S+/g, (token) => {
    if (!isPathLike(token)) return token
    saved.push(token)
    return `\u0001${saved.length - 1}\u0001`
  })
  const result = run(masked)
  return result.replace(/\u0001(\d+)\u0001/g, (_, index: string) => saved[Number(index)] ?? "")
}

/** Collapses the whitespace left behind by the rewrites above. */
export function tidySpacing(text: string): string {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/([,;:])\s*(?=[,.;:!?])/g, "")
    .trim()
}

/** `snake_case` becomes two words. */
export function expandSnakeCase(text: string): string {
  return text.replace(/(?<=[^\W_])_+(?=[^\W_])/g, " ")
}
