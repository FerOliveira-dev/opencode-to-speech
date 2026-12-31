import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild, importCode } from "../helpers/build-module.mjs"

const { speechBlocks } = await importBuild({ entryPoints: ["src/speech/blocks.ts"] })
// Bundle próprio: o pack selecionado chega às mesmas instâncias do splitter.
const { speechBlocks: selectedBlocks, registerSpeechPack } = await importCode(`
  export { speechBlocks } from "./src/speech/blocks"
  export { registerSpeechPack } from "./src/speech/pronunciations"
`)
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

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
  const source = readFileSync(new URL("../fixtures/speech-validation-story.md", import.meta.url), "utf8")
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

/**
 * SINTÉTICO (packs em memória; a tag arbitrária é inerte para as demais
 * línguas): as abreviações que guardam fronteiras de bloco vêm do pack
 * SELECIONADO — um pack de nome arbitrário com abreviação própria altera a
 * fronteira, e as abreviações do pack pt não contaminam outro pack. Sem
 * idioma passado, a seleção central padrão aplica-se.
 */
test("SINTÉTICO: the selected pack's abbreviations guard boundaries, and pt abbreviations do not contaminate another pack", () => {
  // Pack arbitrário sem as abreviações pt, com abreviação própria "qq.".
  const words = Object.fromEntries(Object.entries(pack.words).filter(([key]) => !key.endsWith(".")))
  const blq = { ...pack, words: { ...words, "qq.": "qualquer" } }
  registerSpeechPack("blq-test", blq)
  // A abreviação própria altera a fronteira: "qq." guarda o bloco.
  assert.deepEqual(selectedBlocks("Use qq. termo.\nSegunda frase.", true, 5, "blq-test").blocks, ["Use qq. termo.\n", "Segunda frase."])
  // As abreviações pt NÃO contaminam: "etc." quebra normalmente neste pack.
  assert.deepEqual(selectedBlocks("Veja etc. depois.\nSegunda frase.", true, 5, "blq-test").blocks, ["Veja etc. ", "depois.\n", "Segunda frase."])
  // Sem idioma: a seleção central padrão (pt) — "qq." não é abreviação ali.
  assert.deepEqual(selectedBlocks("Use qq. termo.\nSegunda frase.", true, 5).blocks, ["Use qq. ", "termo.\n", "Segunda frase."])
  // DADOS REAIS: "qq." quebra; "etc." guarda.
  assert.deepEqual(speechBlocks("Use qq. termo.\nSegunda frase.", true, 5).blocks, ["Use qq. ", "termo.\n", "Segunda frase."])
  assert.deepEqual(speechBlocks("Veja etc. depois.\nSegunda frase.", true, 5).blocks, ["Veja etc. depois.\n", "Segunda frase."])
})

/**
 * SINTÉTICO: idioma EXPLICITAMENTE sem pack não herda as abreviações do pack
 * pt — o conjunto de guarda fica vazio (o "etc." quebra, como no caminho nu
 * do classificador). O default central aplica-se somente com o idioma
 * OMITIDO; a tag arbitrária nunca é registrada, logo nunca há fallback.
 */
test("SINTÉTICO: an explicit language without a pack gets an empty abbreviation set; omission keeps the central default", () => {
  // Idioma explícito sem pack: sem guarda — "etc." quebra a fronteira.
  assert.deepEqual(selectedBlocks("Veja etc. depois.\nSegunda frase.", true, 5, "zz").blocks, ["Veja etc. ", "depois.\n", "Segunda frase."])
  // Idioma OMITIDO: a seleção central padrão (pt) guarda "etc.".
  assert.deepEqual(selectedBlocks("Veja etc. depois.\nSegunda frase.", true, 5).blocks, ["Veja etc. depois.\n", "Segunda frase."])
  // DADOS REAIS: o default central (pt) continua guardando "etc.".
  assert.deepEqual(speechBlocks("Veja etc. depois.\nSegunda frase.", true, 5).blocks, ["Veja etc. depois.\n", "Segunda frase."])
})

/**
 * SINTÉTICO (pack em memória): as MARCAS que definem abreviação vêm do pack
 * (`abbreviations.marks`) — sem a marca ponto, a chave pontuada deixa de ser
 * abreviação e não guarda fronteira; com as marcas do pack, o comportamento
 * permanece. O conjunto de marcas é dado, nunca código.
 */
test("SINTÉTICO: abbreviation marks are pack data — the dot guard reads them", () => {
  // Marca sem ponto: "etc." não é abreviação — não guarda a fronteira.
  const noDot = { ...pack, abbreviations: { marks: ["º"] } }
  registerSpeechPack("mark-blq", noDot)
  try {
    assert.deepEqual(selectedBlocks("Veja etc. depois.\nSegunda frase.", true, 5, "mark-blq").blocks, ["Veja etc. ", "depois.\n", "Segunda frase."])
  } finally {
    registerSpeechPack("pt-BR", pack)
  }
  // Default central (pt): as marcas reais guardam "etc.".
  assert.deepEqual(selectedBlocks("Veja etc. depois.\nSegunda frase.", true, 5).blocks, ["Veja etc. depois.\n", "Segunda frase."])
  // DADOS REAIS: idem.
  assert.deepEqual(speechBlocks("Veja etc. depois.\nSegunda frase.", true, 5).blocks, ["Veja etc. depois.\n", "Segunda frase."])
})
