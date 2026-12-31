import assert from "node:assert/strict"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

// Segmentation regressions for the splitForSpeech contract (speech planning
// and automatic readers): limit adherence, content preservation, progress on
// giant inputs and defined handling of empty, spaceless and mixed text.
const { cleanForSpeech, splitForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })

/** Non-space characters in order: cutting may move spaces, never drop text. */
const contentOf = (text) => text.replace(/\s+/gu, "")

test("chunks respect the limit and never drop content of a giant sentence", () => {
  const sentence = "a leitura em voz alta prepara o texto uma única vez, e o plano só decide onde cortar "
  const text = sentence.repeat(8)
  for (const limit of [40, 80, 160]) {
    const chunks = splitForSpeech(text, limit)
    assert.ok(chunks.length > 1, `esperava vários blocos no limite ${limit}`)
    for (const chunk of chunks) {
      assert.ok(chunk.length <= limit, `bloco com ${chunk.length} chars excede ${limit}`)
      assert.ok(chunk.length > 0 && chunk.trim() === chunk)
    }
    assert.equal(contentOf(chunks.join(" ")), contentOf(cleanForSpeech(text)))
  }
})

test("a word larger than the limit is hard-cut without losing characters", () => {
  const word = "pneumonoultramicroscopicsilicovolcanoconiosis".repeat(8)
  const chunks = splitForSpeech(word, 100)
  assert.ok(chunks.length >= 4)
  for (const chunk of chunks) assert.ok(chunk.length <= 100)
  assert.equal(chunks.join(""), word)
})

test("text without spaces is cut on the limit and short tokens stay whole", () => {
  const dense = "ABCDEFGHIJ".repeat(25)
  const chunks = splitForSpeech(dense, 60)
  assert.ok(chunks.length >= 4)
  for (const chunk of chunks) assert.ok(chunk.length <= 60)
  assert.equal(chunks.join(""), dense)
  assert.deepEqual(splitForSpeech("zz", 320), [cleanForSpeech("zz")])
})

test("paragraphs never mix into one chunk even when they would fit", () => {
  assert.deepEqual(
    splitForSpeech("Primeiro parágrafo.\n\nSegundo parágrafo."),
    ["Primeiro parágrafo.", "Segundo parágrafo."],
  )
  assert.deepEqual(
    splitForSpeech("Linha um\n\nLinha dois\nLinha três."),
    ["Linha um.", "Linha dois.", "Linha três."],
  )
})

test("sentences pack into one chunk when they fit and split when they do not", () => {
  assert.deepEqual(splitForSpeech("Fim da primeira. Fim da segunda.", 320), ["Fim da primeira. Fim da segunda."])
  assert.deepEqual(splitForSpeech("Fim da primeira. Fim da segunda.", 20), ["Fim da primeira.", "Fim da segunda."])
})

test("a preferred cut keeps punctuation with the phrase before it", () => {
  assert.deepEqual(splitForSpeech("alpha, beta gamma delta", 8, "auto"), [
    "alpha,",
    "beta",
    "gamma",
    "delta",
  ])
})

test("a cut never starts the next chunk inside a word that fits", () => {
  assert.deepEqual(splitForSpeech("abc def", 3, "auto"), ["abc", "def"])
  const first = "a".repeat(320)
  const second = "b".repeat(320)
  assert.deepEqual(splitForSpeech(`${first} ${second}`, 320, "auto"), [first, second])
  assert.deepEqual(splitForSpeech("one two three", 7, "auto"), ["one two", "three"])
})

test("empty and whitespace-only input produce no chunks", () => {
  assert.deepEqual(splitForSpeech(""), [])
  assert.deepEqual(splitForSpeech("   \n  \n "), [])
  assert.deepEqual(splitForSpeech("→ ✓ ■"), [])
})

test("degenerate limits still progress instead of hanging or emitting empty chunks", () => {
  for (const limit of [0, -5, Number.NaN]) {
    const chunks = splitForSpeech("um dois", limit)
    assert.ok(chunks.length >= 2, `esperava progresso com limite ${limit}`)
    for (const chunk of chunks) {
      assert.ok(chunk.length > 0 && chunk.trim() === chunk)
      assert.ok(chunk.length <= 1, `bloco ${JSON.stringify(chunk)} excede o limite clampado`)
    }
    assert.equal(contentOf(chunks.join(" ")), contentOf(cleanForSpeech("um dois")))
  }
})

test("a separator-free giant sentence terminates with every character preserved", () => {
  const dense = "a".repeat(2000)
  const prepared = cleanForSpeech(dense)
  assert.equal(prepared, dense)
  const chunks = splitForSpeech(dense, 320)
  assert.equal(chunks.length, Math.ceil(2000 / 320))
  assert.equal(chunks.join(""), dense)
})

test("many one-character chunks do not overflow the call stack", () => {
  const dense = "a".repeat(20_000)
  const chunks = splitForSpeech(dense, 1, "auto")
  assert.equal(chunks.length, dense.length)
  assert.ok(chunks.every((chunk) => chunk.length === 1))
  assert.equal(chunks.join(""), dense)
})

test("a long terminal punctuation run is scanned once and preserved", () => {
  const text = `Texto${".".repeat(16_000)}`
  const chunks = splitForSpeech(text, 320, "auto")
  assert.equal(chunks.join(""), text)
  assert.ok(chunks.every((chunk) => chunk.length <= 320))
})

test("the prepared text is normalized once and chunks stay idempotent under preparation", () => {
  const text = "**Integrado**, no commit `9a29792`.\n\nDepois o setup valida os downloads."
  const chunks = splitForSpeech(text)
  assert.ok(chunks.length >= 1)
  for (const chunk of chunks) assert.equal(cleanForSpeech(chunk), chunk)
  assert.equal(contentOf(chunks.join(" ")), contentOf(cleanForSpeech(text)))
})
