import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const story = readFileSync(new URL("./fixtures/speech-validation-story.md", import.meta.url), "utf8")
const pack = JSON.parse(readFileSync(new URL("../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const bundled = await build({ entryPoints: ["src/tts.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { cleanForSpeech, splitForSpeech } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`)

function escape(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

test("validation story coverage accounts for every top-level dictionary category", () => {
  assert.deepEqual(Object.keys(pack).sort(), ["language", "letters", "digits", "units", "operators", "symbols", "words", "patterns"].sort())
  assert.equal(pack.language, "pt-BR")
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
      assert.match(story, new RegExp(`(?<![\\p{L}\\p{N}_])\\d+\\s*${escape(unit)}(?![\\p{L}\\p{N}_])`, "u"), `${category}.${unit}`)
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
  const examples = { per: "2GB/s", version: "v1.2.3", point: "v1.2.3", range: "10-20 GB", multiplier: "2x" }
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

test("validation story provides a source match for every contextual pronunciation pattern", () => {
  for (const pattern of pack.patterns) {
    assert.match(story, new RegExp(pattern.source, "iu"), pattern.source)
  }
})

test("validation story keeps the same speech content when split into playback chunks", () => {
  const speech = cleanForSpeech(story)
  assert.ok(speech.length > 0)
  assert.equal(splitForSpeech(story).join(" "), speech.replace(/\s+/g, " "))
  assert.match(speech, /guiti díf tchék/)
  assert.doesNotMatch(speech, /hífen hífen/)
  assert.match(speech, /dry run/)
  assert.match(speech, /barra vertical/)
  assert.match(speech, /menos dois/)
})
