import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const bundle = await build({ entryPoints: ["src/speech/blocks.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { speechBlocks } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)

test("finished text is split into raw ordered blocks without losing a character", () => {
  const source = "# Título\n\nPrimeira frase completa.\n\nSegunda frase. Última frase sem ponto"
  const { blocks, rest } = speechBlocks(source, true, 12)
  assert.ok(blocks.length >= 3)
  assert.equal(blocks.join(""), source)
  assert.equal(rest, "")
})

test("a live response emits complete paragraphs before its final event", () => {
  assert.deepEqual(speechBlocks("Primeiro parágrafo.\n\nPróximo ainda"), { blocks: ["Primeiro parágrafo.\n\n"], rest: "Próximo ainda" })
  assert.deepEqual(speechBlocks("Uma frase incompleta"), { blocks: [], rest: "Uma frase incompleta" })
  assert.deepEqual(speechBlocks("Uma frase incompleta", true).blocks, ["Uma frase incompleta"])
})

test("abbreviations, decimals and inline structures are not mistaken for sentence ends", () => {
  for (const source of [
    "Consulte a Dra. Helena antes de continuar.",
    "Use por exemplo p. ex. este valor 1.234,56 e v1.2.3.",
    "Execute `uma frase.\n\noutra frase` antes de continuar.",
    "Leia [texto.\n\nmais texto](https://example.org/a.b) antes de continuar.",
    "Uma **frase longa. Outra frase ainda dentro do negrito** para testar.",
  ]) assert.equal(speechBlocks(source, false, 4).blocks.length, 0, source)
})

test("fences, tables and HTML are retained intact across arbitrary deltas", () => {
  for (const source of [
    "```ts\nlet a = 1\n\nlet b = 2\n```\n\nDepois.",
    "~~~\nbloco.\n\nbloco\n~~~\n\nDepois.",
    "| coluna | valor |\n| --- | --- |\n| a. | 2 |\n\nDepois.",
    "<div>\n\nconteúdo\n\n</div>\n\nDepois.",
    "[r]: https://example.org\n\nUm [atalho][r].\n\nDepois.",
  ]) {
    let pending = ""
    const blocks = []
    for (const character of source) {
      pending += character
      const result = speechBlocks(pending)
      blocks.push(...result.blocks)
      pending = result.rest
    }
    blocks.push(...speechBlocks(pending, true).blocks)
    assert.equal(blocks.join(""), source)
    if (source.startsWith("```")) assert.ok(blocks[0].includes("let b = 2\n```"))
    if (source.startsWith("<div>")) assert.ok(blocks[0].includes("</div>"))
    if (source.startsWith("[r]")) assert.equal(blocks.length, 1)
  }
})

test("the validation story has no missing raw content at different delta sizes", () => {
  const source = readFileSync(new URL("./fixtures/speech-validation-story.md", import.meta.url), "utf8")
  for (const size of [1, 17, 256, source.length]) {
    let pending = ""
    const blocks = []
    for (let index = 0; index < source.length; index += size) {
      const result = speechBlocks(pending + source.slice(index, index + size))
      blocks.push(...result.blocks)
      pending = result.rest
    }
    blocks.push(...speechBlocks(pending, true).blocks)
    assert.equal(blocks.join(""), source)
    assert.ok(blocks.length > 10)
    assert.ok(Math.max(...blocks.map((block) => block.length)) < 2500)
  }
})
