import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const [{ buildSpeechEngine, applyTerms }, { cleanForSpeech }] = await Promise.all(
  ["src/speech/pronunciations.ts", "src/reading/synthesis.ts"].map((entry) => importBuild({ entryPoints: [entry] })),
)

test("the current dictionary builds without patterns or source configuration", () => {
  assert.equal(Object.hasOwn(pack, "patterns"), false)
  assert.equal(Object.hasOwn(pack, "source"), false)
  const engine = buildSpeechEngine(pack)
  assert.equal(applyTerms("Olá mundo.", engine.after), "Olá mundo.")
  assert.equal(applyTerms("Olá mundo.", engine.before), "Olá mundo.")
  assert.equal(applyTerms("Olá mundo.", engine.spellings), "Olá mundo.")
})

test("speech preparation does not require removed dictionary sections", () => {
  assert.equal(cleanForSpeech("Teste de leitura."), "Teste de leitura.")
  assert.equal(cleanForSpeech("x86_64"), "chiz oitenta e seis sessenta e quatro")
  assert.equal(cleanForSpeech("$HOME/.config"), "variável HOME config")
  for (const word of ["private", "device", "framework", "backend", "frontend"]) {
    assert.equal(cleanForSpeech(word), pack.words[word], word)
  }
})
