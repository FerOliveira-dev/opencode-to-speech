/** Comparisons need symbol boundaries, not the word boundaries used by prose. */
function isComparisonOperator(word: string): boolean {
  return /^[!<>=≤≥≠]+$/u.test(word)
}

/**
 * The one operator reading, shared by the classifier and the word-level
 * helper: a repeated `+` is several additions (`C++` -> "cê mais mais"),
 * comparisons and the literal bar are read even between word characters, and
 * any other run between word characters stays intact (hyphens and slashes of
 * compounds). A `+` is the one run no compound can claim: it is the
 * mathematical sign and the quantity sign (`a+b` -> "a mais b", `2+3`,
 * `C+1`, `+R$ 10`), and the raw symbol would reach the voice as "plus" — so
 * it is read even glued. A `-` is read before a currency only (`-R$ 5`),
 * where a hyphen compound can never reach; before a digit it stays, because
 * the numerical grammar owns negatives and ranges. The spoken forms come
 * from the pack tables; an unknown run keeps its source. There is no second
 * operator reader with a different precedence.
 */
export function readOperatorRuns(text: string, operators: Record<string, string>, symbols: Record<string, string> = {}, currencies: string[] = []): string {
  // A repeated `+` is several additions: separate the symbols, keeping the
  // adjacency to a following word character (`a++b` -> `a + +b`).
  const separated = text
    .replace(/([\p{L}\p{N}])(\+{2,})/gu, "$1 $2")
    .replace(/\+{2,}/gu, (run) => run.split("").join(" "))
  const plusesRead = separated.replace(/\+/gu, (run) => {
    const spoken = operators[run]
    return spoken === undefined ? run : ` ${spoken} `
  })
  return plusesRead.replace(/[*/&|\-]+|[!<>=≤≥≠]+/gu, (run: string, offset: number) => {
    const before = plusesRead.slice(0, offset).slice(-1)
    const rest = plusesRead.slice(offset + run.length)
    const after = rest.slice(0, 1)
    const comparison = /^[!<>=≤≥≠]+$/.test(run)
    // A `-` is read before a currency only — a hyphen compound never
    // precedes one — and stays before a digit: the numerical grammar owns
    // negatives/ranges. Plus signs were handled independently above, so a
    // neighboring operator cannot hide one inside a mixed run (`a+-b`).
    const spokenSign = run === "-" && currencies.some((currency) => rest.startsWith(currency))
    if (run !== "|" && !comparison && !spokenSign && (isWordEdge(before) || isWordEdge(after))) return run
    const spoken = run === "|" ? symbols["|"] : operators[run]
    return spoken === undefined ? run : ` ${spoken} `
  })
}

function isWordEdge(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}_]/u.test(char)
}
