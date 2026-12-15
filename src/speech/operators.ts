/** Comparisons need symbol boundaries, not the word boundaries used by prose. */
function isComparisonOperator(word: string): boolean {
  return /^[!<>=≤≥≠]+$/u.test(word)
}

/** Read whole operator runs so an unknown compound never falls back to pieces. */
export function applyOperators(text: string, operators: Record<string, string>): string {
  return text.replace(/[!<>=≤≥≠]+|[+*/&|\-]+/gu, (operator, offset: number) => {
    // Arithmetic and logical symbols keep their previous word boundaries:
    // `a / b` is an operation, but `a/b`, `pré-processamento` and C++ are not.
    if (!isComparisonOperator(operator) && (
      /[\p{L}\p{N}_]$/u.test(text.slice(0, offset)) ||
      /^[\p{L}\p{N}_]/u.test(text.slice(offset + operator.length))
    )) return operator
    const spoken = operators[operator]
    return spoken === undefined ? operator : ` ${spoken} `
  })
}
