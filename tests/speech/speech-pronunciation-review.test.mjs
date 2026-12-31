import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { cleanForSpeech, splitForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

const reviewed = new Map([
  ["framework", "ˈfrāmˌwərk"],
  ["backend", "ˈbakˌend"],
  ["frontend", "ˌfrəntˈend"],
  ["build", "bild"],
  ["worker", "ˈwərkər"],
  ["queue", "quíu"],
  ["cache", "kéch"],
  ["normalize", "ˈnôrməˌláiz"],
  ["private", "ˈpráivit"],
  ["device", "diˈváis"],
])

test("private and device keep the accepted alternatives without restoring rejected ī readings", () => {
  for (const [word, expected, rejected] of [
    ["private", "ˈpráivit", ["ˈprīvit", "ˈprīvət"]],
    ["device", "diˈváis", ["diˈvīs", "dəˈvīs"]],
  ]) {
    assert.equal(pack.words[word], expected)
    assert.equal(cleanForSpeech(word), expected)
    assert.equal(cleanForSpeech(`\`${word}\``), expected)
    assert.equal(cleanForSpeech(`Use ${word} agora.`), `Use ${expected} agora.`)
    assert.equal(cleanForSpeech(expected), expected)
    for (const reading of rejected) assert.notEqual(expected, reading)
  }
  assert.equal(cleanForSpeech("O campo private pertence ao device."), "O campo ˈpráivit pertence ao diˈváis.")
})

test("the supplied phonetic transcriptions keep their readings in the dictionary", () => {
  assert.equal(reviewed.size, 10)
  assert.equal(pack.words.example, "iɡˈzampəl")
  for (const [word, transcription] of reviewed) assert.equal(pack.words[word], transcription, word)
  assert.equal(pack.words.framework, "ˈfrāmˌwərk")
  assert.equal(pack.words.backend, "ˈbakˌend")
  assert.equal(pack.words.frontend, "ˌfrəntˈend")
})

test("the exact transcriptions reach speech across casing, inline code, paths and repeated preparation", () => {
  for (const [word, transcription] of reviewed) {
    for (const variant of [word, word.toLowerCase(), word.toUpperCase()]) {
      for (const source of [variant, `\`${variant}\``]) {
        assert.equal(cleanForSpeech(source), transcription, source)
        assert.equal(cleanForSpeech(cleanForSpeech(source)), transcription, source)
      }
    }
    assert.equal(cleanForSpeech(`Use ${word} agora.`), `Use ${transcription} agora.`, word)
    assert.equal(cleanForSpeech(`src/${word}.ts`), `sórs ${transcription}`, word)
  }
})

test("the full listening sample is stable and keeps phonetic marks when chunked", () => {
  const text = readFileSync(new URL("../fixtures/pronunciation-review.md", import.meta.url), "utf8")
  const prepared = cleanForSpeech(text)
  for (const [, transcription] of reviewed) assert.ok(prepared.includes(transcription), transcription)
  assert.equal(cleanForSpeech(prepared), prepared)
  assert.equal(splitForSpeech(text).join(" "), prepared.replace(/\s+/g, " "))
  assert.doesNotMatch(prepared, /[\uE000-\uF8FF]/u)
})

test("Portuguese letters, abbreviations and complete numbers keep their readings", () => {
  assert.equal(cleanForSpeech("gui-ps"), "gui pê ésse")
  assert.equal(cleanForSpeech("HTML SQL CPP"), "agá tê ême éle ésse quê éle cê pê pê")
  assert.equal(cleanForSpeech("x86_64"), "chiz oitenta e seis sessenta e quatro")
  assert.equal(cleanForSpeech("pág. 42"), "página quarenta e dois")
})
