import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

// The one operator reading: the classifier and the word-level helper
// share `readOperatorRuns`, so there is no parallel operator classifier with
// a different precedence. These tests are that single, tested guarantee.
const { readOperatorRuns } = await importBuild({ entryPoints: ["src/speech/operators.ts"] })
const { words, operators, symbols, letters, currencies } = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

test("operators have their own category and are not duplicated in words", () => {
  assert.ok(Object.keys(operators).length > 0)
  for (const operator of Object.keys(operators)) {
    assert.equal(Object.hasOwn(words, operator), false, operator)
  }
  assert.equal(operators.X, undefined)
  // Letters live in `letters`, never duplicated as words.
  assert.equal(Object.hasOwn(words, "X"), false)
  assert.equal(letters.X, "chiz")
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
    assert.equal(readOperatorRuns(`a${operator}2`, operators), `a ${spoken} 2`, operator)
    assert.equal(readOperatorRuns(`a ${operator} 2`, operators), `a  ${spoken}  2`, operator)
    assert.equal(readOperatorRuns(operator, operators), ` ${spoken} `, operator)
  }
  assert.equal(readOperatorRuns("a>=2", { ">=": "no mínimo" }), "a no mínimo 2")
  assert.equal(readOperatorRuns("a>=2", {}), "a>=2")
  assert.equal(readOperatorRuns("x=1", { "=": "recebe" }), "x recebe 1")
})

test("unknown compounds stay whole instead of falling back to shorter operators", () => {
  for (const text of ["a=>b", "a====b", "a<>b", "a!==>b", "<<", ">>", "!", "<!DOCTYPE"]) {
    assert.equal(readOperatorRuns(text, operators), text, text)
  }
  assert.equal(readOperatorRuns("10:50:15 10h30min a/b", operators), "10:50:15 10h30min a/b")
})

test("arithmetic and logical operators use the category without rewriting word fragments", () => {
  for (const [operator, spoken] of [["+", "mais"], ["-", "menos"], ["*", "vezes"], ["/", "dividido por"], ["&&", "e"], ["||", "ou"]]) {
    assert.equal(operators[operator], spoken, operator)
    assert.equal(readOperatorRuns(`a ${operator} b`, operators), `a  ${spoken}  b`, operator)
    // A glued `+` is read — the mathematical sign, never a compound joiner;
    // the other runs keep their compound shape when glued.
    assert.equal(
      readOperatorRuns(`a${operator}b`, operators),
      operator === "+" ? `a ${spoken} b` : `a${operator}b`,
      operator,
    )
    assert.equal(readOperatorRuns(operator, operators), ` ${spoken} `, operator)
  }
  assert.equal(readOperatorRuns("a + b", { "+": "somado a" }), "a  somado a  b")
  // A repeated `+` is several additions, everywhere: the one reading splits
  // it instead of keeping an unlisted run. This is the classifier's own
  // precedence — the old helper reached it through a separate pre-pass
  // (`expandRepeatedAddition`), which no longer exists. The raw reading keeps
  // its operator spacing; downstream passes collapse it, so compare collapsed.
  const collapsed = (text) => text.replace(/\s+/gu, " ").trim()
  assert.equal(collapsed(readOperatorRuns("C++", operators)), "C mais mais")
  assert.equal(collapsed(readOperatorRuns("CMake++", operators)), "CMake mais mais")
  assert.equal(collapsed(readOperatorRuns("++", operators)), "mais mais")
  for (const text of ["pré-processamento", "foo-bar", "src/a-b.ts", "https://example.com/a", "a/b", "-2", "--", "**"]) {
    assert.equal(readOperatorRuns(text, operators), text, text)
  }
})

test("a glued plus is read, and a minus only before a currency", () => {
  // A `+` is the mathematical sign and the quantity sign — no prose compound
  // claims it, and the raw symbol would reach the voice as "plus". A `-` is
  // read before a currency only, where a hyphen compound can never reach;
  // before a digit it stays: the numerical grammar owns negatives and ranges.
  const collapsed = (text) => text.replace(/\s+/gu, " ").trim()
  assert.equal(collapsed(readOperatorRuns("a+b", operators)), "a mais b")
  assert.equal(collapsed(readOperatorRuns("a+-b", operators)), "a mais -b")
  assert.equal(collapsed(readOperatorRuns("a_+_b", operators)), "a_ mais _b")
  assert.equal(collapsed(readOperatorRuns("2+3", operators)), "2 mais 3")
  assert.equal(collapsed(readOperatorRuns("C+1", operators)), "C mais 1")
  assert.equal(collapsed(readOperatorRuns("a+1", operators)), "a mais 1")
  assert.equal(collapsed(readOperatorRuns("10+1", operators)), "10 mais 1")
  assert.equal(collapsed(readOperatorRuns("+2", operators)), "mais 2")
  assert.equal(collapsed(readOperatorRuns("+abc", operators)), "mais abc")
  assert.equal(collapsed(readOperatorRuns("+R$ 10", operators, symbols, currencies)), "mais R$ 10")
  assert.equal(collapsed(readOperatorRuns("-R$ 5", operators, symbols, currencies)), "menos R$ 5")
  assert.equal(collapsed(readOperatorRuns("-$ 5", operators, symbols, currencies)), "menos $ 5")
  for (const text of ["foo-bar", "a-b", "-2", "2-3", "5-2"]) {
    assert.equal(readOperatorRuns(text, operators), text, text)
  }
  // Without the pack's currency section the minus before a currency stays;
  // the `+` reading does not depend on it.
  assert.equal(readOperatorRuns("-R$ 5", operators, symbols), "-R$ 5")
  assert.equal(collapsed(readOperatorRuns("+R$ 10", operators, symbols)), "mais R$ 10")
})

test("single bars have configurable literal readings without splitting compound operators", () => {
  assert.equal(operators["|"], undefined)
  assert.equal(symbols["|"], "barra vertical")
  assert.equal(readOperatorRuns("a|b", operators, symbols), "a barra vertical b")
  assert.equal(readOperatorRuns("a|b", {}, { "|": "pipe" }), "a pipe b")
  assert.equal(readOperatorRuns("a|b", {}), "a|b")
  assert.equal(readOperatorRuns("a|b", { "|": "operador indevido" }), "a|b")
  for (const token of ["a||b", "a|||b", "a|&b"]) {
    assert.equal(readOperatorRuns(token, {}, { "|": "pipe" }), token, token)
  }
  assert.equal(readOperatorRuns("a || b", operators, symbols), "a  ou  b")
  assert.equal(readOperatorRuns("5 - 2", operators, symbols), "5  menos  2")
  assert.equal(readOperatorRuns("a || b", {}, { "||": "não é operador" }), "a || b")
})
