import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const story = readFileSync(new URL("../fixtures/speech-validation-story.md", import.meta.url), "utf8")
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const { cleanForSpeech, splitForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })

function escape(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

test("validation story coverage accounts for every top-level dictionary category", () => {
  // O pack tem as categorias estruturais além do dicionário: `agreement`
  // (vocabulário e regras morfológicas de concordância), `lexical` (política
  // lexical), `contextual` (leituras contextuais de dígitos), `clocks`
  // (leituras do relógio), `respelling` (notação fonética), `abbreviations`
  // (marcas de abreviação), `decades` (notação de décadas), `numbers`
  // (gramática numérica), `currencies` (símbolos de moeda) e
  // `currencyAliases` (grafias normalizadas antes do reconhecimento monetário)
  // — dados da língua, nunca código.
  assert.deepEqual(Object.keys(pack).sort(), ["agreement", "language", "letters", "digits", "units", "operators", "symbols", "currencies", "currencyAliases", "nomenclature", "words", "lexical", "contextual", "clocks", "respelling", "abbreviations", "decades", "numbers"].sort())
  assert.equal(pack.language, "pt-BR")
})

test("validation story exercises the pack's decade and numerical grammar data", () => {
  // A notação de década (século + dígito terminal + sufixo do pack) e o
  // agrupamento decimal com o separador alvo aparecem como fonte explícita.
  assert.ok(story.includes("1990s"), "a notação de década do pack deve aparecer na história")
  assert.ok(story.includes("1.234,56"), "o agrupamento e o separador decimal do pack devem aparecer na história")
})

test("validation story contains every dictionary word as a complete source entry", () => {
  const missing = Object.keys(pack.words).filter((word) => !new RegExp(`(?<![\\p{L}\\p{N}_])${escape(word)}(?![\\p{L}\\p{N}_])`, "u").test(story))
  assert.deepEqual(missing, [], "Inclua na história as entradas novas do dicionário; não remova a exigência de cobertura.")
})

test("validation story exercises the complete alphabet and every spoken digit", () => {
  const alphabet = Object.keys(pack.letters).join(", ")
  assert.ok(story.includes(`\`${alphabet}\``), "O alfabeto deve aparecer como lista inline explícita.")
  assert.ok(story.includes(`R${Object.keys(pack.digits).join("")}`), "Os dígitos devem aparecer dentro de um identificador misto.")
  const digits = Object.keys(pack.digits)
  assert.ok(story.includes(`${digits.slice(0, -1).join(", ")} e ${digits.at(-1)}`), "Inclua também os algarismos separados.")
})

test("validation story covers every unit spelling and rate category from the dictionary", () => {
  for (const category of ["storage", "rates", "durations", "speeds"]) {
    for (const unit of Object.keys(pack.units[category])) {
      // A unit followed by digits is a clock sequence (`10h30` exercises the
      // hour unit end to end), so the trailing guard stops at letters and
      // underscores only.
      assert.match(story, new RegExp(`(?<![\\p{L}\\p{N}_])\\d+\\s*${escape(unit)}(?![\\p{L}_])`, "u"), `${category}.${unit}`)
    }
  }
  for (const time of Object.keys(pack.units.rateTimes)) {
    assert.match(story, new RegExp(`2req/${escape(time)}(?![\\p{L}\\p{N}_])`, "u"), `rateTimes.${time}`)
  }
  for (const unit of [...Object.keys(pack.units.rateLeft), ...pack.units.rateCountable]) {
    assert.ok(story.includes(`2${unit}/s`), `taxa contável: ${unit}`)
  }
  // These entries are connective readings, not literal words to repeat in the
  // story. Keep explicit source examples for each grammar they configure.
  const examples = { per: "2GB/s", version: "v1.2.3", point: "v1.2.3", port: "10.0.0.1:3306", range: "10-20 GB", multiplier: "2x" }
  for (const key of Object.keys(pack.units).filter((key) => typeof pack.units[key] === "string")) {
    assert.ok(examples[key] && story.includes(examples[key]), `units.${key}`)
  }
})

test("validation story covers every operator and literal-symbol context without splitting compounds", () => {
  const examples = {
    "+": "5 + 2", "-": "5 - 2", "*": "5 * 2", "/": "6 / 2",
    "=": "x=2", "==": "x==2", "===": "x===2", "!=": "x!=3", "!==": "x!==3",
    "<": "a<2", ">": "a>2", "<=": "a<=2", ">=": "a>=2", "≤": "a≤2", "≥": "a≥2", "≠": "a≠2",
    "&&": "a && b", "||": "a || b",
  }
  for (const key of Object.keys(pack.operators)) {
    assert.ok(examples[key] && story.includes(`\`${examples[key]}\``), `operators.${key}`)
  }
  const symbols = { "-": "--dry-run", "|": "a|b" }
  for (const key of Object.keys(pack.symbols)) {
    assert.ok(symbols[key] && story.includes(`\`${symbols[key]}\``), `symbols.${key}`)
  }
})

test("validation story keeps the same speech content when split into playback chunks", () => {
  const speech = cleanForSpeech(story)
  assert.ok(speech.length > 0)
  assert.equal(splitForSpeech(story).join(" "), speech.replace(/\s+/g, " "))
  assert.match(speech, /guiti díf tchék/)
  assert.doesNotMatch(speech, /hífen hífen/)
  assert.match(speech, /dê érre ípsolôn run/)
  assert.match(speech, /barra vertical/)
  assert.match(speech, /menos dois/)
})
