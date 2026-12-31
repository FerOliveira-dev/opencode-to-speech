import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const [{ classifySpeechSource }, { classifySpeechToken }, { applyLowercaseLetterRules }, { buildSpeechEngine }, { buildTokenPolicy }, { expandSymbols, applySpeechRules, applyCanonicalSpeechRules }, { cleanForSpeech }] = await Promise.all(
  ["src/speech/source.ts", "src/speech/tokens.ts", "src/speech/lexical.ts", "src/speech/pronunciations.ts", "src/speech/policy.ts", "src/speech/index.ts", "src/reading/synthesis.ts"]
    .map((entry) => importBuild({ entryPoints: [entry] })),
)
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const engine = buildSpeechEngine(pack)
const identity = (token: string) => token
const spaced = (text: string) => text.replace(/\s+/g, " ").trim()

test("new marker templates keep their punctuation and announce their label", () => {
  const templates: Array<[string, string]> = [
    ["(VAR)", "(nome)"], ["!VAR!", "!nome!"], ["%VAR%", "%nome%"], ["<<VAR>>", "<<nome>>"],
    ["<VAR>", "<nome>"], ["{VAR}", "{nome}"], ["[VAR]", "[nome]"],
  ]
  for (const [marker, example] of templates) {
    const token = classifySpeechToken(example, { labels: { [marker]: "marcador" } })
    assert.equal(token.reading, "marcador nome", `${marker}: ${example}`)
    assert.equal(token.opaque, true, marker)
    assert.equal(classifySpeechToken(`${example}.`, { labels: { [marker]: "marcador" } }).reading, "marcador nome.", `${marker} with punctuation`)
  }
})

test("source classification and prose rules share one spelling decision", () => {
  for (const [input, expected] of [
    ["help", "help"], ["dry", "dê érre ípsolôn"], ["rsrs", "érre ésse érre ésse"],
    ["xyz", "chiz ípsolôn zê"], ["kb ms", "kb ms"],
  ]) {
    assert.equal(classifySpeechSource(input, identity, "pt-BR"), expected, input)
    assert.equal(spaced(applyLowercaseLetterRules(input, engine)), expected, input)
  }
})

test("the classifier decides the lexical reading of letters, acronyms and options", () => {
  const engine = buildSpeechEngine(pack)
  const policy = buildTokenPolicy(engine)
  // The canonical reading is decided in the classifier: a lone letter, an
  // acronym and an option body all take their letter decision here.
  assert.equal(classifySpeechToken("b", policy).reading, "bê")
  assert.equal(classifySpeechToken("ABC", policy).reading, "á bê cê")
  assert.equal(classifySpeechToken("--dry-run", policy).reading, "dê érre ípsolôn run")
  assert.equal(classifySpeechToken("HTTP", policy).reading, "agá tê tê pê")
  assert.equal(classifySpeechToken("E", policy).reading, "E")
  // The post-classification pass never chooses another spelling: the
  // canonical reading is a fixed point of it.
  for (const reading of ["bê", "á bê cê", "dê érre ípsolôn run", "agá tê tê pê", "E"]) {
    assert.equal(applyCanonicalSpeechRules(reading), reading, reading)
  }
  // The pipeline agrees with the classifier.
  assert.equal(cleanForSpeech("b"), "bê")
  assert.equal(cleanForSpeech("ABC"), "á bê cê")
  assert.equal(cleanForSpeech("--dry-run"), "dê érre ípsolôn run")
  // The letter-list decision is one and lives in the classifier entry, with
  // sequence context: the shared `letterListReading` in tokens.ts reads a
  // lone-letter sequence by its pack names, and Markdown extraction never
  // spells on its own — it hands the sequence to classification.
  assert.equal(classifySpeechSource("A, E, I, O, U", identity, "pt-BR"), "á, é, í, ó, ú")
  assert.equal(applySpeechRules("A, E, I, O, U"), cleanForSpeech("A, E, I, O, U"))
})

test("post-classification passes never call a lexical detector", () => {
  // Source-level architecture check: the passes that run after the
  // classification only apply pronunciation tables and spacing. They must not
  // invoke the letter/acronym/operator detectors, and the pipeline must not
  // re-read operators before classification either. `applyBeforeNormalization`
  // and `applySpellingRules` were removed with the old passes: their tables
  // are always empty, so the pipeline calls were no-ops.
  const indexSource = readFileSync(new URL("../../src/speech/index.ts", import.meta.url), "utf8")
  const ttsSource = readFileSync(new URL("../../src/reading/synthesis.ts", import.meta.url), "utf8")
  const detectors = ["shapeLetterRuns", "applyAcronyms", "applyLowercaseLetterRules", "applyOperators", "expandSnakeCase", "expandRepeatedAddition", "expandOperatorSeparators", "applyBeforeNormalization", "applySpellingRules"]
  const bodyOf = (source: string, name: string): string => {
    const start = source.indexOf(`export function ${name}`)
    assert.ok(start >= 0, `${name} not found`)
    // The parameter list may contain braces (default object arguments);
    // the body starts at the first brace after the closing paren.
    const braceStart = source.indexOf("{", source.indexOf(")", start))
    let depth = 0
    for (let i = braceStart; i < source.length; i++) {
      if (source[i] === "{") depth += 1
      else if (source[i] === "}") {
        depth -= 1
        if (depth === 0) return source.slice(start, i + 1)
      }
    }
    return source.slice(start)
  }
  const canonical = bodyOf(indexSource, "applyCanonicalSpeechRules")
  for (const detector of detectors) assert.ok(!canonical.includes(detector), `applyCanonicalSpeechRules calls ${detector}`)
  for (const detector of detectors) assert.ok(!ttsSource.includes(detector), `tts.ts references ${detector}`)
  // The removed passes stay removed: no dead definitions in the index.
  assert.ok(!indexSource.includes("export function applyBeforeNormalization"))
  assert.ok(!indexSource.includes("export function applySpellingRules"))
  assert.ok(!indexSource.includes("function expandRepeatedAddition"))
  // Extraction never spells: the letter-list decision left markdownProse
  // and lives in the shared classifier entry (tokens.ts), not in tts.ts.
  assert.ok(!ttsSource.includes("spellLoneLetters"))
  // The word-level helper delegates: its body drives the shared classifier
  // entry and never rebuilds an identification order of its own — no
  // operator reader, no snake-case expander, no acronym pass.
  const helperBody = bodyOf(indexSource, "applySpeechRules")
  assert.ok(helperBody.includes("classifySpeechSource"))
  for (const forbidden of ["readOperatorRuns", "expandSnakeCase", "applyAcronyms"]) {
    assert.ok(!helperBody.includes(forbidden), `applySpeechRules calls ${forbidden}`)
  }
})

test("the word-level helper and the pipeline share one operator and letter precedence", () => {
  // The one precedence guarantee: on word-level text, applySpeechRules and
  // the canonical pipeline decide operators and letters with the same
  // reading — the shared operator reader and the shared letter decision.
  // Numbers staying digits in the helper is its documented word-level scope
  // (the pipeline normalizes them), so numeric readings are not compared.
  for (const input of ["a + b", "a && b", "a <= b", "a / b", "a - b", "C++", "HTTP", "gpu", "b c d"]) {
    const helper = applySpeechRules(input)
    const pipeline = cleanForSpeech(input)
    assert.equal(helper, pipeline, input)
  }
})

test("the home marker announces the directory alone and with numeric segments", () => {
  const labels = engine.pack.nomenclature.labels
  assert.equal(classifySpeechToken("~/", { labels }).reading, "diretório pessoal")
  assert.equal(classifySpeechToken("~/.", { labels }).reading, "diretório pessoal.")
  assert.equal(classifySpeechToken("~/123", { labels }).reading, "diretório pessoal 123")
  assert.equal(cleanForSpeech("Salve em ~/."), "Salve em diretório pessoal.")
  assert.equal(cleanForSpeech("Salve em ~/123"), "Salve em diretório pessoal cento e vinte e três")
})

test("month/year tokens are read as two words by the path helper", () => {
  assert.equal(expandSymbols("jan/2026"), "jan 2026")
})
