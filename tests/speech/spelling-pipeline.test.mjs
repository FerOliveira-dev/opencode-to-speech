import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const [{ cleanForSpeech }, { expandPaths }, { applyAcronyms }, { buildSpeechEngine }] = await Promise.all(
  ["src/reading/synthesis.ts", "src/speech/paths.ts", "src/speech/acronyms.ts", "src/speech/pronunciations.ts"]
    .map((entry) => importBuild({ entryPoints: [entry] })),
)
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

test("dictionary readings survive path, URL and route classification", () => {
  for (const [input, expected] of [
    ["pasta/arquivo.ts", "pasta arquivo"],
    ["pasta/arquivo.cpp", "pasta arquivo cê pê pê"],
    ["whisper.cpp", "whisper cê pê pê"],
    ["src/build.ts", `sórs ${pack.words.build}`],
    ["https://example.com/arquivo.cpp?q=ignored", `${pack.words.example} ponto com arquivo cê pê pê`],
    ["pasta/arquivo.cpp:42:7", "pasta arquivo cê pê pê, quarenta e dois, sete"],
    ["/api/build/id", `api ${pack.words.build} í dê`],
    ["pasta/.config", "pasta config"],
  ]) assert.equal(cleanForSpeech(input), expected, input)
})

test("extension handling keeps ordinary extensions silent and speaks .cpp globally", () => {
  for (const [input, expected] of [
    ["arquivo.js", "arquivo"],
    ["arquivo.test.ts", "arquivo test"],
    ["arquivo.qzz.ts", "arquivo quê zê zê"],
    ["arquivo.cpp", "arquivo cê pê pê"],
    ["https://host/arquivo.js?q=1#part", "host arquivo"],
  ]) assert.equal(cleanForSpeech(input), expected, input)
  assert.equal(expandPaths("pasta/arquivo.ts"), "pasta arquivo")
  assert.equal(expandPaths("pasta/.config"), "pasta config")
})

test("spelling output comes from the configured letter pack and adds no pauses", () => {
  const custom = buildSpeechEngine({ ...pack, words: {}, letters: { ...pack.letters, Q: "quê personalizado" } })
  assert.equal(applyAcronyms("QZZ", custom), "quê personalizado zê zê")
  // The mixed run shares the classifier's component decision: the complete
  // numeric component takes the numeric decision (identity here — the
  // facade's word-level scope keeps digits), never digit-by-digit spelling.
  assert.equal(applyAcronyms("Q2Q, pronto.", custom), "quê personalizado 2 quê personalizado, pronto.")
})
