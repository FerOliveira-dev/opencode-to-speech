import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const bundled = await build({ entryPoints: ["src/speech/operators.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { applyOperators } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`
)
const { words, operators, symbols } = JSON.parse(readFileSync(new URL("../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

test("operators have their own category and are not duplicated in words", () => {
  assert.ok(Object.keys(operators).length > 0)
  for (const operator of Object.keys(operators)) {
    assert.equal(Object.hasOwn(words, operator), false, operator)
  }
  assert.equal(operators.X, undefined)
  assert.equal(words.X, "chiz")
})

test("comparison and assignment readings come from the language dictionary", () => {
  const readings = {
    "=": "igual", "==": "igual a", "===": "estritamente igual a",
    "!=": "diferente de", "!==": "estritamente diferente de",
    "<": "menor que", ">": "maior que",
    "<=": "menor ou igual a", ">=": "maior ou igual a",
    "≤": "menor ou igual a", "≥": "maior ou igual a", "≠": "diferente de",
  }
  for (const [operator, spoken] of Object.entries(readings)) {
    assert.equal(operators[operator], spoken, operator)
    assert.equal(applyOperators(`a${operator}2`, operators), `a ${spoken} 2`, operator)
    assert.equal(applyOperators(`a ${operator} 2`, operators), `a  ${spoken}  2`, operator)
    assert.equal(applyOperators(operator, operators), ` ${spoken} `, operator)
  }
  assert.equal(applyOperators("a>=2", { ">=": "no mínimo" }), "a no mínimo 2")
  assert.equal(applyOperators("a>=2", {}), "a>=2")
  assert.equal(applyOperators("x=1", { "=": "recebe" }), "x recebe 1")
})

test("unknown compounds stay whole instead of falling back to shorter operators", () => {
  for (const text of ["a=>b", "a====b", "a<>b", "a!==>b", "<<", ">>", "!", "<!DOCTYPE"]) {
    assert.equal(applyOperators(text, operators), text, text)
  }
  assert.equal(applyOperators("10:50:15 10h30min a/b", operators), "10:50:15 10h30min a/b")
})

test("arithmetic and logical operators use the category without rewriting word fragments", () => {
  for (const [operator, spoken] of [["+", "mais"], ["-", "menos"], ["*", "vezes"], ["/", "dividido por"], ["&&", "e"], ["||", "ou"]]) {
    assert.equal(operators[operator], spoken, operator)
    assert.equal(applyOperators(`a ${operator} b`, operators), `a  ${spoken}  b`, operator)
    assert.equal(applyOperators(`a${operator}b`, operators), `a${operator}b`, operator)
    assert.equal(applyOperators(operator, operators), ` ${spoken} `, operator)
  }
  assert.equal(applyOperators("a + b", { "+": "somado a" }), "a  somado a  b")
  for (const text of ["C++", "CMake++", "pré-processamento", "foo-bar", "src/a-b.ts", "https://example.com/a", "a/b", "-2", "+2", "a_+_b", "++", "--", "**"]) {
    assert.equal(applyOperators(text, operators), text, text)
  }
})

test("single bars have configurable literal readings without splitting compound operators", () => {
  assert.equal(operators["|"], undefined)
  assert.equal(symbols["|"], "barra vertical")
  assert.equal(applyOperators("a|b", operators, symbols), "a barra vertical b")
  assert.equal(applyOperators("a|b", {}, { "|": "pipe" }), "a pipe b")
  assert.equal(applyOperators("a|b", {}), "a|b")
  assert.equal(applyOperators("a|b", { "|": "operador indevido" }), "a|b")
  for (const token of ["a||b", "a|||b", "a|&b"]) {
    assert.equal(applyOperators(token, {}, { "|": "pipe" }), token, token)
  }
  assert.equal(applyOperators("a || b", operators, symbols), "a  ou  b")
  assert.equal(applyOperators("5 - 2", operators, symbols), "5  menos  2")
  assert.equal(applyOperators("a || b", {}, { "||": "não é operador" }), "a || b")
})
