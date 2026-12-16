import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

async function load(path) {
  const bundle = await build({ entryPoints: [path], bundle: true, platform: "node", format: "esm", write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)
}
const [{ cleanForSpeech, stripMarkdown }, { speechBlocks }] = await Promise.all([load("src/tts.ts"), load("src/speech/blocks.ts")])

test("Portuguese counted rates agree in gender and number before synthesis", () => {
  for (const [input, expected] of [
    ["2req/h", "duas requisições por hora"], ["2 req/h", "duas requisições por hora"],
    ["1req/h", "uma requisição por hora"], ["0req/h", "zero requisições por hora"],
    ["2mensagens/s", "duas mensagens por segundo"], ["1mensagens/s", "uma mensagem por segundo"],
    ["21req/h", "vinte e uma requisições por hora"],
    ["200req/h", "duzentas requisições por hora"],
    ["201mensagens/s", "duzentas e uma mensagens por segundo"],
    ["2000req/h", "duas mil requisições por hora"],
    ["2000000req/h", "dois milhões de requisições por hora"],
    ["2000201req/h", "dois milhões duzentas e uma requisições por hora"],
    ["-2req/h", "menos duas requisições por hora"],
    ["-1req/h", "menos uma requisição por hora"],
    ["1,5req/h", "uma vírgula cinco requisições por hora"],
    ["2,2mensagens/s", "duas vírgula dois mensagens por segundo"],
    ["1,0req/h", "uma vírgula zero requisição por hora"],
    ["1itens/s", "um item por segundo"], ["2itens/s", "dois itens por segundo"],
    ["1eventos/s", "um evento por segundo"], ["2eventos/s", "dois eventos por segundo"],
    ["2tokens/s", "dois tokens por segundo"], ["2linhas/s", "duas linhas por segundo"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline ${input}`)
  }
})

test("count agreement does not rewrite other nouns, configured abbreviations or units", () => {
  for (const [input, expected] of [
    ["2 corações", "dois corações"],
    ["2GB", "dois gigabytes"], ["2Mb", "dois megabits"],
    ["2msg/s", "dois msg por segundo"], ["2msgs/s", "dois msgs por segundo"],
    ["2ops/s", "dois ops por segundo"], ["device2", "device dois"],
  ]) assert.equal(cleanForSpeech(input), expected, input)
})

test("Portuguese heading stops are independent of whether the next paragraph is in the same block", () => {
  for (const heading of ["# Título", "## Título.", "### Pronto?", "## Atenção!", "## Título:", "## **Título**"]) {
    const alone = cleanForSpeech(heading)
    const together = cleanForSpeech(heading + "\n\nTexto.").split("\n\n")[0]
    assert.equal(alone, together, heading)
    assert.match(alone, /[.!?]$/)
    assert.doesNotMatch(alone, /[.!?:]{2}$/)
  }
  assert.equal(cleanForSpeech("## Título"), "Título.")
  assert.equal(stripMarkdown("## Título"), "Título")
  assert.equal(cleanForSpeech("## ![imagem](figura.png)"), "")
})

test("Portuguese grammar and new heading stops do not leak to other language preparation", () => {
  for (const language of ["auto", "", "en", "es", "fr", "de"]) {
    assert.equal(cleanForSpeech("## Título", language), cleanForSpeech("Título", language), language)
    assert.doesNotMatch(cleanForSpeech("2req/h e 2mensagens/s", language), /duas|requisições por|mensagens por/, language)
  }
})

test("whole-story and block preparation have the same final text, including heading punctuation", () => {
  const story = readFileSync(new URL("./fixtures/speech-validation-story.md", import.meta.url), "utf8")
  const compact = text => text.replace(/\s+/g, " ").trim()
  const expected = compact(cleanForSpeech(story))
  const output = speechBlocks(story, true).blocks.map(block => cleanForSpeech(block))
  assert.equal(compact(output.join(" ")), expected)
  assert.ok(expected.includes("duas requisições por hora"))
  assert.ok(expected.includes("duas mensagens por segundo"))
  assert.doesNotMatch(expected, /dois (?:requisições|mensagens)/)
  for (const size of [1, 17, 256]) {
    let pending = ""
    const streamed = []
    for (let offset = 0; offset < story.length; offset += size) {
      const { blocks, rest } = speechBlocks(pending + story.slice(offset, offset + size))
      streamed.push(...blocks)
      pending = rest
    }
    streamed.push(...speechBlocks(pending, true).blocks)
    assert.equal(compact(streamed.map(block => cleanForSpeech(block)).join(" ")), expected, `delta size ${size}`)
  }
})
