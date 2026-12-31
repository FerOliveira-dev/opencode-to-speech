import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importCode } from "../helpers/build-module.mjs"

// One bundle so the injected synthetic pack reaches the same module
// instances the pipeline uses. The curated pt-BR.json stays untouched.
const mod = await importCode(`
  export { cleanForSpeech } from "./src/reading/synthesis"
  export { registerSpeechPack, buildSpeechEngine } from "./src/speech/pronunciations"
  export { buildTokenPolicy } from "./src/speech/policy"
  export { classifySpeechSource } from "./src/speech/source"
  export { classifySpeechToken, isPathLike, expandPaths, tokenPieces } from "./src/speech/tokens"
  export { withSymbolsProtected } from "./src/speech/text"
  export { expandSymbols } from "./src/speech/index"
`)

const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const synthetic = {
  ...pack,
  words: { ...pack.words, "${HOME}": "pasta principal", "jan/2026": "data principal" },
  nomenclature: {
    ...pack.nomenclature,
    labels: { ...pack.nomenclature.labels, "(VAR)": "marcador", "!VAR!": "alerta", "%VAR%": "percentual" },
  },
}
mod.registerSpeechPack("pt-BR", synthetic)
const identity = (token) => token

test("a curated pronunciation wins over every marker, with external punctuation", () => {
  // Whole-source marker and the same marker quoted: the dictionary reading wins.
  assert.equal(mod.cleanForSpeech("Use ${HOME} agora"), "Use pasta principal agora")
  assert.equal(mod.cleanForSpeech('Use "${HOME}" agora'), 'Use "pasta principal" agora')
  assert.equal(mod.classifySpeechSource("${HOME}", identity, "pt-BR"), "${HOME}")
  assert.equal(mod.classifySpeechSource('"${HOME}"', identity, "pt-BR"), '"${HOME}"')
  // Without the curated entry the marker announces its label.
  const bare = mod.buildSpeechEngine(pack)
  const barePolicy = mod.buildTokenPolicy(bare)
  assert.equal(mod.classifySpeechToken("${HOME}", { labels: barePolicy.labels }).reading, "variável HOME")
})

test("marker templates keep their delimiters with quotes, parentheses, endings and suffixes", () => {
  for (const [input, expected] of [
    ["(nome)", "marcador nome"],
    ['"(nome)"', '"marcador nome"'],
    ["((nome))", "(marcador nome)"],
    ["(nome).", "marcador nome."],
    ["(nome),", "marcador nome,"],
    // The rest after a marker takes the one letter decision: a lone `x` is
    // read by its letter name, exactly as in prose.
    ["(nome)x", "marcador nome chiz"],
    ["!nome!", "alerta nome"],
    ['"!nome!"', '"alerta nome"'],
    ["!nome!,", "alerta nome,"],
    ["%nome%", "percentual nome"],
  ]) {
    assert.equal(mod.classifySpeechSource(input, identity, "pt-BR"), expected, input)
    const token = mod.classifySpeechToken(input, { labels: synthetic.nomenclature.labels })
    assert.equal(token.kind, "identifier", input)
    assert.equal(token.opaque, true, input)
  }
  // End to end through the full preparation.
  assert.equal(mod.cleanForSpeech('Use "(nome)" agora'), 'Use "marcador nome" agora')
  assert.equal(mod.cleanForSpeech("!nome!"), "alerta nome")
})

test("helpers and symbol protection share the classifier decision", () => {
  const engine = mod.buildSpeechEngine(synthetic)
  const policy = mod.buildTokenPolicy(engine)
  // isPathLike agrees with the classifier kind on the shared policy.
  assert.equal(mod.isPathLike("src/speech", policy), true)
  // With the curated ${HOME} entry the token is prose, so protection leaves it.
  assert.equal(mod.isPathLike("${HOME}", policy), false)
  // Without the curated entry the marker is announced and protected.
  const barePolicy = mod.buildTokenPolicy(mod.buildSpeechEngine(pack))
  assert.equal(mod.isPathLike("${HOME}", barePolicy), true)
  assert.equal(mod.isPathLike("(nome)", policy), true)
  assert.equal(mod.isPathLike("texto", policy), false)
  assert.equal(mod.isPathLike("1990s", policy), false)
  // The protection masks exactly the tokens the classifier calls structural.
  const masked = mod.withSymbolsProtected("src/speech (nome) casa", (input) => input.replace(/s/g, "X"), policy)
  assert.equal(masked, "src/speech (nome) caXa")
  // expandPaths and expandSymbols rewrite with the same decision.
  assert.equal(mod.expandPaths("pasta/arquivo.ts", policy), "pasta arquivo")
  assert.equal(mod.expandSymbols("pasta/arquivo.ts"), "pasta arquivo")
})

test("numeric kinds come from the pack vocabulary, never from the normalizer", () => {
  const engine = mod.buildSpeechEngine(synthetic)
  const identity = (token) => token
  const policy = mod.buildTokenPolicy(engine, identity)
  // The kind is decided by the explicit shapes and the reading stays intact
  // for the phrase-level unit pass, whatever the normalizer does.
  for (const input of [
    "5kg", "500ms", "10h", "10h30", "11h00min01s", "2x", "32GB", "2MB/s",
    "2tokens/s", "MB/s", "GB/s", "req/s", "v1.2", "v2.1", "1990s", "2026s",
    "1993s", "2020s", "2GB/min", "10-20GB", "2s",
  ]) {
    const token = mod.classifySpeechToken(input, policy)
    assert.equal(token.kind, "number", input)
    assert.equal(token.reading, input, input)
  }
  // Unknown letter runs stay identifiers: the compact shape only accepts
  // units, the multiplier symbol and the native metric contract.
  for (const input of ["2xx", "2fa", "1080p", "15sec"]) {
    assert.equal(mod.classifySpeechToken(input, policy).kind, "identifier", input)
  }
  // Missing unit vocabulary is an explicit contract, not a normalizer side
  // effect: shapes resolve from the pack, so without units the token keeps
  // its identifier kind.
  const withoutUnits = { ...policy }
  delete withoutUnits.units
  assert.equal(mod.classifySpeechToken("5kg", withoutUnits).kind, "identifier")
})

test("decades announce the year and other year-s tokens are durations", () => {
  // Only final-zero years announce a decade; the ambiguity of a
  // multiple-of-ten year read as a duration is intentional (decade wins).
  assert.equal(mod.cleanForSpeech("1990s"), "mil novecentos e noventa")
  assert.equal(mod.cleanForSpeech("2020s"), "dois mil e vinte")
  assert.equal(mod.cleanForSpeech("2026s"), "dois mil e vinte e seis segundos")
  assert.equal(mod.cleanForSpeech("1993s"), "mil novecentos e noventa e três segundos")
})

test("a known month/year wins over the path helper without a bypass", () => {
  // The curated entry is prose for the classifier; the path helper leaves it
  // untouched instead of re-deciding it as a month/year number.
  assert.equal(mod.classifySpeechSource("jan/2026", identity, "pt-BR"), "jan/2026")
  assert.equal(mod.expandSymbols("jan/2026"), "jan/2026")
  assert.equal(mod.expandSymbols("Use jan/2026 agora"), "Use jan/2026 agora")
  assert.equal(mod.expandSymbols("jan/2026."), "jan/2026.")
  assert.equal(mod.expandSymbols("(jan/2026)"), "(jan/2026)")
  // The full preparation reads the curated entry.
  assert.equal(mod.cleanForSpeech("Use jan/2026 agora"), "Use data principal agora")
  // An unknown month/year keeps the two-word number reading.
  assert.equal(mod.classifySpeechSource("jan/2027", identity, "pt-BR"), "jan 2027")
  assert.equal(mod.expandSymbols("jan/2027"), "jan 2027")
})

test("the language policy is one deterministic decision for every consumer", () => {
  const engine = mod.buildSpeechEngine(synthetic)
  const first = mod.buildTokenPolicy(engine)
  const second = mod.buildTokenPolicy(engine)
  for (const input of ["src/speech", "${HOME}", "(nome)", "~/x", "@opencode/plugin", "1990s", "10:30", "texto"]) {
    const a = mod.classifySpeechToken(input, first)
    const b = mod.classifySpeechToken(input, second)
    assert.deepEqual({ kind: a.kind, reading: a.reading, opaque: a.opaque }, { kind: b.kind, reading: b.reading, opaque: b.opaque }, input)
  }
  // The shared rate pre-pass splits lists the same way for pipeline and helper.
  assert.deepEqual(mod.tokenPieces("req/s,req/s", first.rate), ["req/s", ",", "req/s"])
})