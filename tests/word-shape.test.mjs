import assert from "node:assert/strict"
import { test } from "node:test"
import { hasPortugueseWordShape } from "../src/speech/lang/pt.ts"
import { build } from "esbuild"

const bundle = await build({ entryPoints: ["src/speech/word-shape.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { wordRecognizer } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)

test("the language registry selects the Portuguese module for Portuguese locales", () => {
  for (const language of ["pt", "pt-BR", "pt-PT", "pt_BR", "PT-br", " pt-BR "]) {
    const recognize = wordRecognizer(language)
    assert.equal(typeof recognize, "function", language)
    assert.equal(recognize("device"), true, language)
    assert.equal(recognize("xkz"), false, language)
  }
})

test("languages without their own module do not fall back to Portuguese recognition", () => {
  for (const language of ["en", "en-US", "es", "fr", "de", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur", "auto", "", "unknown", "constructor"]) {
    assert.equal(wordRecognizer(language), undefined, language)
  }
})

test("Portuguese syllabic shapes recognize pronounceable letter runs without a vocabulary", () => {
  for (const word of ["device", "casa", "porta", "palavra", "armazenamento", "português", "ação", "coração", "chave", "filho", "ninho", "prato", "flor", "sol", "transporte", "texto", "saúde", "queijo", "guerra", "CASA", "Casa", "parse", "devica", "ação".normalize("NFD")]) {
    assert.equal(hasPortugueseWordShape(word), true, word)
  }
})

test("long invalid identifiers do not cause repeated-syllable backtracking", { timeout: 1000 }, () => {
  assert.equal(hasPortugueseWordShape("a".repeat(10000) + "xkz"), false)
})

test("digits, punctuation and non-syllabic letter runs are not word shapes", () => {
  for (const code of ["", "a", "r", "d", "p", "xkz", "abc", "eth", "enp", "html", "sql", "cpp", "rsrs", "r2d2", "device2", "42", "foo_bar"]) {
    assert.equal(hasPortugueseWordShape(code), false, code)
  }
})

test("internal consonants in Portuguese words do not require a vocabulary exception", () => {
  for (const word of ["objeto", "observar", "opção", "adjetivo", "advogado", "ritmo", "pacto", "apto", "atlas", "magnético", "técnico", "perspectiva"]) {
    assert.equal(hasPortugueseWordShape(word), true, word)
  }
})
