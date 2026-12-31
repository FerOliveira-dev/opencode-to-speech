import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { importBuild } from "../helpers/build-module.mjs"

const { wordRecognizerFor } = await importBuild({ entryPoints: ["src/speech/word-shape.ts"] })
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

test("the recognizer is the selected pack's phonology: no language registry, no name dispatch", () => {
  // What recognizes words is the pack data itself, keyed by the data — there
  // is no locale string to dispatch on.
  const recognize = wordRecognizerFor(pack.lexical)
  assert.equal(typeof recognize, "function")
  assert.equal(recognize("device"), true)
  assert.equal(recognize("xkz"), false)
  // A different pack object carrying the same data behaves identically.
  const clone = { ...pack.lexical, phonology: { ...pack.lexical.phonology } }
  assert.equal(wordRecognizerFor(clone)("device"), true)
  assert.equal(wordRecognizerFor(clone)("xkz"), false)
})

test("a pack without phonology data gets no recognizer — never a built-in fallback", () => {
  // The structural no-op: with no data there is no alphabet to recognize, and
  // the engine never substitutes a hardcoded language for the missing pack.
  assert.equal(wordRecognizerFor({ ...pack.lexical, phonology: undefined }), undefined)
  assert.equal(wordRecognizerFor(undefined), undefined)
})

test("the pack's vowel inventory drives recognition: adding `y` makes `xyz` pronounceable", () => {
  // SINTÉTICO: mesma estrutura, inventário de vogais alterado em memória.
  // O motor segue o pack: com `y` vogal, `xyz` tem sílaba e é palavra; no
  // pack real (sem `y`), não é.
  const withY = {
    ...pack.lexical,
    vowels: [...pack.lexical.vowels, "y"],
    phonology: { ...pack.lexical.phonology },
  }
  assert.equal(wordRecognizerFor(withY)("xyz"), true)
  assert.equal(wordRecognizerFor(pack.lexical)("xyz"), false)
})

test("Portuguese syllabic shapes recognize pronounceable letter runs without a vocabulary", () => {
  const recognize = wordRecognizerFor(pack.lexical)
  for (const word of ["device", "casa", "porta", "palavra", "armazenamento", "português", "ação", "coração", "chave", "filho", "ninho", "prato", "flor", "sol", "transporte", "texto", "saúde", "queijo", "guerra", "CASA", "Casa", "parse", "devica", "ação".normalize("NFD")]) {
    assert.equal(recognize(word), true, word)
  }
})

test("long invalid identifiers do not cause repeated-syllable backtracking", { timeout: 1000 }, () => {
  const recognize = wordRecognizerFor(pack.lexical)
  assert.equal(recognize("a".repeat(10000) + "xkz"), false)
})

test("digits, punctuation and non-syllabic letter runs are not word shapes", () => {
  const recognize = wordRecognizerFor(pack.lexical)
  for (const code of ["", "a", "r", "d", "p", "xkz", "abc", "eth", "enp", "html", "sql", "cpp", "rsrs", "r2d2", "device2", "42", "foo_bar"]) {
    assert.equal(recognize(code), false, code)
  }
})

test("internal consonants in Portuguese words do not require a vocabulary exception", () => {
  const recognize = wordRecognizerFor(pack.lexical)
  for (const word of ["objeto", "observar", "opção", "adjetivo", "advogado", "ritmo", "pacto", "apto", "atlas", "magnético", "técnico", "perspectiva"]) {
    assert.equal(recognize(word), true, word)
  }
})