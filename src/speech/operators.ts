const OPERATOR_SPEECH: Record<string, string> = {
  "!==": " diferente de ",
  "!=": " diferente de ",
  "<=": " menor ou igual a ",
  ">=": " maior ou igual a ",
}

const operatorPattern = /!==|!=|<=|>=/g

/** Comparison, assignment and the isolated `x` in `x = 1`. */
export function applyOperators(text: string): string {
  const out = text.replace(operatorPattern, (operator) => OPERATOR_SPEECH[operator])
  return out
    .replace(/(?<![\w])x(?=\s*=\s)/g, "xis")
    .replace(/(?<![=!<>])=(?!=)/g, " igual a ")
}
