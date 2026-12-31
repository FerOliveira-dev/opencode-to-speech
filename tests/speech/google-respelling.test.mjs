import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const { cleanForSpeech, splitForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })
const vowels = [
  "a", "e", "i", "o", "u",
  "á", "à", "â", "ã", "é", "ê", "í", "ó", "ô", "õ", "ú", "ü",
  "ā", "ē", "ī", "ō", "ə", "ä",
]
const consonants = [
  "b", "c", "d", "f", "g", "ɡ", "h", "j", "k", "l", "m",
  "n", "p", "q", "r", "s", "t", "v", "w", "x", "y", "z",
]
const digraphs = ["T͟H", "TH", "SH", "ZH", "CH", "NG", "KH", "o͝o", "o͞o"]
const alphabet = [
  ...vowels, ...consonants, ...digraphs, "ˈ", "ˌ", " ", "(", ")",
].sort((a, b) => b.length - a.length)

function conforms(text) {
  for (let offset = 0; offset < text.length;) {
    const symbol = alphabet.find((candidate) => text.startsWith(candidate, offset))
    if (!symbol) return false
    offset += symbol.length
  }
  return text.length > 0
}

test("reviewed transcriptions use the selected notation without IPA conversion", () => {
  for (const word of ["framework", "backend", "frontend", "build", "worker", "queue", "cache", "normalize", "private", "device", "example"]) {
    assert.ok(conforms(pack.words[word]), word)
  }
  for (const incompatible of ["fɹeɪmwɜɹk", "bækɛnd", "/bild/", "frām-wərk", "TH.in", "TH\\in", "fɹʌnt", ""]) {
    assert.equal(conforms(incompatible), false, incompatible)
  }
})

test("stress and phonetic symbols survive preparation exactly across casing and inline code", () => {
  for (const [source, expected] of [
    ["cache", "kéch"], ["queue", "quíu"], ["framework", "ˈfrāmˌwərk"],
    ["frontend", "ˌfrəntˈend"], ["private", "ˈpráivit"],
  ]) {
    for (const variant of [source, source.toUpperCase(), `\`${source}\``]) {
      const prepared = cleanForSpeech(variant)
      assert.equal(prepared, expected)
      assert.equal(cleanForSpeech(prepared), expected)
      assert.equal(cleanForSpeech(`${prepared} agora.`), `${expected} agora.`)
      assert.equal(splitForSpeech(variant).join(" "), expected)
    }
  }
})
