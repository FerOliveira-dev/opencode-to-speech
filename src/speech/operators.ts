/** Comparisons need symbol boundaries, not the word boundaries used by prose. */
function isComparisonOperator(word: string): boolean {
  return /^[!<>=≤≥≠]+$/u.test(word)
}

/** Recognize whole runs, then consult the operator or literal-symbol category. */
export function applyOperators(text: string, operators: Record<string, string>, symbols: Record<string, string> = {}): string {
  return text.replace(/[!<>=≤≥≠]+|[+*/&|\-]+/gu, (operator, offset: number) => {
    // Arithmetic and logical symbols keep their previous word boundaries:
    // `a / b` is an operation, but `a/b`, `pré-processamento` and C++ are not.
    if (operator !== "|" && !isComparisonOperator(operator) && (
      /[\p{L}\p{N}_]$/u.test(text.slice(0, offset)) ||
      /^[\p{L}\p{N}_]/u.test(text.slice(offset + operator.length))
    )) return operator
    const spoken = operator === "|" ? symbols[operator] : operators[operator]
    return spoken === undefined ? operator : ` ${spoken} `
  })
}
