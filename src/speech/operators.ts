/** Comparisons need symbol boundaries, not the word boundaries used by prose. */
function isComparisonOperator(word: string): boolean {
  return /^[!<>=≤≥≠]+$/u.test(word)
}

/**
 * The one operator reading, shared by the classifier and the word-level
 * helper: a repeated `+` is several additions (`C++` -> "cê mais mais"),
 * comparisons and the literal bar are read even between word characters, and
 * any other run between word characters stays intact (hyphens and slashes of
 * compounds). The spoken forms come from the pack tables; an unknown run keeps
 * its source. There is no second operator reader with a different precedence.
 */
export function readOperatorRuns(text: string, operators: Record<string, string>, symbols: Record<string, string> = {}): string {
  // A repeated `+` is several additions: separate the symbols, keeping the
  // adjacency to a following word character (`a++b` -> `a + +b`).
  const separated = text
    .replace(/([\p{L}\p{N}])(\+{2,})/gu, "$1 $2")
    .replace(/\+{2,}/gu, (run) => run.split("").join(" "))
  return separated.replace(/[+*/&|\-]+|[!<>=≤≥≠]+/gu, (run: string, offset: number) => {
    const before = separated.slice(0, offset).slice(-1)
    const after = separated.slice(offset + run.length).slice(0, 1)
    const comparison = /^[!<>=≤≥≠]+$/.test(run)
    if (run !== "|" && !comparison && (isWordEdge(before) || isWordEdge(after))) return run
    const spoken = run === "|" ? symbols["|"] : operators[run]
    return spoken === undefined ? run : ` ${spoken} `
  })
}

function isWordEdge(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}_]/u.test(char)
}