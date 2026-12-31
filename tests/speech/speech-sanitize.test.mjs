import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const [{ cleanForSpeech, splitForSpeech }, { sanitizeSpeechSeparators }] = await Promise.all([
  importBuild({ entryPoints: ["src/reading/synthesis.ts"] }),
  importBuild({ entryPoints: ["src/speech/sanitize.ts"] }),
])
const pronunciations = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8")).words

/** The barrier resolves technical separators without changing prose hyphens. */
function both(input, expected) {
  for (const text of [input, `\`${input}\``]) {
    assert.equal(cleanForSpeech(text), expected, text)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "), text)
  }
}

test("edge underscores never reach the synthesizer", () => {
  both("_private", pronunciations.private)
  both("foo_bar_", "foo bar")
  both("__init__", "init")
  both("Use _private agora", `Use ${pronunciations.private} agora`)
  both("o arquivo _config.yaml", "o arquivo config")
})

test("a colon joining two words reads as a separator, not as punctuation", () => {
  both("build:gui", `${pronunciations.build} gui`)
  both("type:check", "táipe tchék")
  both("foo:bar", "foo bar")
})

test("the barrier resolves identifier punctuation and preserves ordinary prose", () => {
  // Internal snake_case separates; ordinary hyphenated words stay intact.
  both("minha_variavel", "minha variavel")
  both("pré-processamento", "pré-processamento")
  both("speedtest-cli", "speedtest-cli")
  both("foo-bar", "foo-bar")
  assert.equal(cleanForSpeech("Pronto feito agá_emoji."), "Pronto feito agá emoji.")
  assert.equal(cleanForSpeech("o `a-b_c.d` final"), "o a bê cê ponto dê final")
  // Colons that are not between two words keep their reading.
  both("10:30", "dez horas e trinta minutos")
  both("p.s.: POST", "post scriptum: póust")
  both("Use: .env", "Use: envi")
})

test("sanitizeSpeechSeparators is idempotent and never invents separators", () => {
  const samples = ["_private", "foo_bar_", "__init__", "build:gui", "a:b", "agá_emoji", "n/a", "10:30", "", "___", "a _ b"]
  for (const text of samples) {
    const once = sanitizeSpeechSeparators(text)
    assert.equal(sanitizeSpeechSeparators(once), once, text)
  }
  assert.equal(sanitizeSpeechSeparators("_private"), "private")
  assert.equal(sanitizeSpeechSeparators("build:gui"), "build gui")
  assert.equal(sanitizeSpeechSeparators("agá_emoji"), "agá emoji")
})

test("clean speech has no leaked edge underscore or word colon", () => {
  const story = readFileSync(new URL("../fixtures/speech-validation-story.md", import.meta.url), "utf8")
  const corpus = [
    story,
    "_private", "foo_bar_", "__init__", "build:gui", "type:check", "foo:bar",
    "tools/tts-normalize", "src/speech", "teste_teste_bananas", "snake_case_com_numero_2",
    "rode npm run build:gui agora", "veja src/gui-ps/entry.ts", "o campo _config e a rota /api/v1/x",
  ]
  const edgeUnderscore = /(?<![\p{L}\p{N}])_+(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}])_+(?![\p{L}\p{N}])/gu
  const wordColon = /(?<=[\p{L}\p{N}]):(?=[\p{L}\p{N}])/gu
  for (const text of corpus) {
    const speech = cleanForSpeech(text)
    assert.doesNotMatch(speech, edgeUnderscore, text)
    assert.doesNotMatch(speech, wordColon, text)
  }
})

test("prepared speech stays stable when cleaned again", () => {
  // The historical approved fixture remains a fixed-point reference.
  const approved = readFileSync(new URL("../fixtures/approved-stock-reply.speech.txt", import.meta.url), "utf8").trimEnd()
  const once = cleanForSpeech(approved)
  assert.equal(cleanForSpeech(once), once)
})
