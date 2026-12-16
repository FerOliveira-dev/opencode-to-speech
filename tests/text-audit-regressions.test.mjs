import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const bundled = await build({ entryPoints: ["src/tts.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { cleanForSpeech, splitForSpeech } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`)
const pack = JSON.parse(readFileSync(new URL("../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

function both(input, expected) {
  for (const text of [input, `\`${input}\``]) {
    assert.equal(cleanForSpeech(text), expected, text)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "), text)
  }
}

test("dotfiles retain the punctuation separating them from prose and other files", () => {
  both("main.py, .env", "mêin, env")
  assert.equal(cleanForSpeech("`main.py`, `.env`"), "mêin, env")
  assert.equal(cleanForSpeech("`C:\\Projetos\\voz\\main.py`, `.env` e `.venv`."), "mêin, env e venvi.")
  for (const separator of [":", ";", ","]) both(`Use${separator} .env.`, `Use${separator} env.`)
  assert.equal(cleanForSpeech("Use:\n.env"), "Use.\nenv")
})

test("all dictionary entries retain their configured isolated readings", () => {
  for (const [word, spoken] of Object.entries(pack.words)) both(word, spoken)
  both("p.s.: POST; p.s.", "post scriptum: póust; post scriptum")
})

test("compact count rates use the same expansion as spaced quantities", () => {
  for (const time of Object.keys(pack.units.rateTimes)) {
    for (const noun of [...Object.keys(pack.units.rateLeft), ...pack.units.rateCountable]) {
      for (const quantity of ["2", "1,5", "1.000", "-2"]) {
        const spaced = cleanForSpeech(`${quantity} ${noun}/${time}`)
        both(`${quantity}${noun}/${time}`, spaced)
        assert.doesNotMatch(spaced, /\d/)
      }
    }
  }
  both("2req/h", "duas requisições por hora")
  both("2tokens/s", "dois tokens por segundo")
  both("2linhas/s", "duas linhas por segundo")
})

test("multipliers are recognized before mixed identifiers without consuming their suffixes", () => {
  for (const suffix of ["x", "×"]) {
    both(`2${suffix}`, "duas vezes")
    both(`1,5${suffix}`, "um vírgula cinco vezes")
  }
  both("job2x", "jota ó bê dois chiz")
  both("2xx", "dois chiz chiz")
  both("eth0", "é tê agá zero")
  both("2x3", "dois chiz três")
})

test("contextual word replacements separate a preceding compact quantity", () => {
  both("2cores", "dois córs")
  both("8 cores", "oito córs")
  both("12cores", "doze córs")
})

test("CEP context reads every digit without interpreting a range", () => {
  for (const source of ["CEP 01310-100", "CEP: 01310-100", "CEP 01310100"]) {
    both(source, `cépe${source.includes(":") ? ":" : ""} zero um três um zero um zero zero`)
  }
  both("10-20", "dez a vinte")
  both("01310-100", "zero um três um zero a cem")
})

test("canonical uppercase roman numerals are numbers only after explicit contexts", () => {
  for (const [source, expected] of [
    ["inciso II", "inciso dois"], ["século XXI", "século vinte e um"],
    ["inc. II", "inciso dois"], ["séc. XXI", "século vinte e um"],
    ["Século XIX", "Século dezenove"], ["capítulo IV", "capítulo quatro"],
    ["artigo IX", "artigo nove"], ["título XL", "título quarenta"],
    ["inciso MMMCMXCIX", "inciso três mil novecentos e noventa e nove"],
  ]) both(source, expected)
  both("II", "í í")
  both("século ii", "século ii")
  both("inciso IIII", "inciso IIII")
  both("inciso MIXED", "inciso MIXED")
})

test("new numeric contexts do not rewrite paths, URLs or foreign languages", () => {
  both("src/2x.ts", "duas vezes")
  both("https://example.org/2x", "duas vezes")
  both("https://example.org/2x/main.py?CEP=01310-100", "mêin")
  for (const language of ["auto", "", "en-US"]) {
    assert.equal(cleanForSpeech("CEP 01310-100, século XXI, 2cores, 2x", language).includes("cépe"), false)
  }
})

test("the full story retains configured readings and never sends temporary markers to Libra", () => {
  const story = readFileSync(new URL("./fixtures/speech-validation-story.md", import.meta.url), "utf8")
  const speech = cleanForSpeech(story)
  assert.doesNotMatch(speech, /[\uE000-\uF8FF]/u)
  for (const [source, spoken] of Object.entries(pack.words)) {
    assert.ok(speech.includes(spoken), `missing reading for ${source}: ${spoken}`)
  }
  for (const reading of [
    "mêin, env e venvi", "post scriptum", "duas requisições por hora",
    "dois tokens por segundo", "duas vezes", "dois córs",
    "cépe zero um três um zero um zero zero", "inciso dois", "século vinte e um",
  ]) assert.ok(speech.includes(reading), reading)
  assert.equal(splitForSpeech(story).join(" "), speech.replace(/\s+/g, " "))
})
