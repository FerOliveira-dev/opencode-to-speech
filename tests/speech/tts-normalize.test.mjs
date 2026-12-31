import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { initSync } from "../../tools/tts-normalize/tts_normalize.js"

const normalizer = initSync(readFileSync(new URL("../../tools/tts-normalize/tts_normalize.wasm", import.meta.url)))

test("vendored WASM preserves casing directly, without a JavaScript repair pass", () => {
  for (const text of ["IBGE, BNDES, PETROBRAS, EMBRATEL, INMETRO e DETRAN.", "BNDES e Bndes e bndes.", "ATENÇÃO AÇÃO DADOS", "pt PT, br BR, fr FR."]) {
    assert.equal(normalizer.normalize(text, "pt-BR"), text)
  }
  for (const [text, language] of [["HELLO WORLD.", "en"], ["BONJOUR LE MONDE.", "fr"], ["HOLA MUNDO.", "es"]]) {
    assert.equal(normalizer.normalize(text, language), text)
  }
})

test("vendored WASM expands numbers, dates, times, money and abbreviations while preserving surrounding case", () => {
  assert.equal(normalizer.normalize("BNDES tem 42 contratos.", "pt-BR"), "BNDES tem quarenta e dois contratos.")
  assert.equal(normalizer.normalize("DE de 15/12/2026", "pt-BR"), "DE de quinze de dezembro de dois mil e vinte e seis")
  assert.equal(normalizer.normalize("Dr. Silva marcou para 12 JUNHO 2026.", "pt-BR"), "doutor Silva marcou para doze JUNHO dois mil e vinte e seis.")
  assert.equal(normalizer.normalize("Paguei R$ 15,50 às 10h30 em 15/12/2026.", "pt-BR"), "Paguei quinze reais e cinquenta centavos às dez horas e trinta minutos em quinze de dezembro de dois mil e vinte e seis.")
})

test("Portuguese clock formats use explicit hours, minutes and seconds with agreement", () => {
  const cases = [
    ["10h30", "dez horas e trinta minutos"],
    ["10:30", "dez horas e trinta minutos"],
    ["10h", "dez horas"],
    ["10:00", "dez horas"],
    ["01:05", "uma hora e cinco minutos"],
    ["02:01", "duas horas e um minuto"],
    ["10:50:15", "dez horas, cinquenta minutos e quinze segundos"],
    ["01:01:01", "uma hora, um minuto e um segundo"],
    ["02:02:02", "duas horas, dois minutos e dois segundos"],
    ["10:00:15", "dez horas e quinze segundos"],
    ["10:50:00", "dez horas e cinquenta minutos"],
    ["10:00:00", "dez horas"],
    ["00:00", "meia-noite"],
    ["00h", "meia-noite"],
    ["00:00:00", "meia-noite"],
    ["00:00:15", "meia-noite e quinze segundos"],
    ["00:05:01", "zero horas, cinco minutos e um segundo"],
    ["12:00", "doze horas"],
    ["23:59:59", "vinte e três horas, cinquenta e nove minutos e cinquenta e nove segundos"],
    ["24:00", "vinte e quatro horas"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(normalizer.normalize(input, "pt-BR"), expected, input)
    assert.equal(normalizer.normalize(`Às ${input}.`, "pt-BR"), `Às ${expected}.`, input)
  }
  assert.equal(normalizer.normalize("Das 10:50:15 às 11:00:01.", "pt-BR"), "Das dez horas, cinquenta minutos e quinze segundos às onze horas e um segundo.")
  assert.equal(normalizer.normalize("10:50:15-11:00:01", "pt-BR"), "dez horas, cinquenta minutos e quinze segundos a onze horas e um segundo")
})

test("invalid or extended clock tokens are not partially expanded", () => {
  for (const text of ["25:50:15", "24:00:01", "24:01", "10:60:15", "10:50:60", "10:50:1", "10:50:015", "10:50:15.250", "10:50:15Z", "10:50:15:20"]) {
    assert.equal(normalizer.normalize(text, "pt-BR"), text, text)
  }
})

test("Portuguese clock suffixes min, s and sec use the existing time formatting", () => {
  const cases = [
    ["10h30min", "10:30"],
    ["10h30min15s", "10:30:15"],
    ["10h30min15sec", "10:30:15"],
    ["01h01min01s", "01:01:01"],
    ["01h01min1sec", "01:01:01"],
    ["02h02min02sec", "02:02:02"],
    ["10h00min", "10:00"],
    ["10h00min15sec", "10:00:15"],
    ["10h30min00s", "10:30:00"],
    ["00h00min", "00:00"],
    ["00h00min00sec", "00:00:00"],
    ["23h59min59sec", "23:59:59"],
    ["24h00min00s", "24:00:00"],
  ]
  for (const [input, clock] of cases) {
    const expected = normalizer.normalize(clock, "pt-BR")
    assert.equal(normalizer.normalize(input, "pt-BR"), expected, input)
    assert.equal(normalizer.normalize(`Às ${input}.`, "pt-BR"), `Às ${expected}.`, input)
    assert.equal(normalizer.normalize(`(${input})`, "pt-BR"), `(${expected})`, input)
  }
  assert.equal(normalizer.normalize("10h30min15sec-11h00min01s", "pt-BR"), "dez horas, trinta minutos e quinze segundos a onze horas e um segundo")
})

test("clock suffixes preserve invalid values, token boundaries, durations and other languages", () => {
  const untouched = [
    "25h30min", "24h01min", "24h00min01sec", "10h60min", "10h30min60s",
    "10h30min015sec", "10h3min", "10h30min15", "10h30min15secs",
    "10h30minute", "10h30min15section", "10h30min15sExtra", "code10h30min",
    "10h30min15sec.json", "10h30min15sec/next", "30min", "30min15s", "500ms",
  ]
  for (const text of untouched) assert.equal(normalizer.normalize(text, "pt-BR"), text, text)
  for (const language of ["en", "fr", "es", "de"]) {
    for (const text of ["10h30min", "10h30min15s", "10h30min15sec"]) {
      assert.equal(normalizer.normalize(text, language), text, `${language}: ${text}`)
    }
  }
})

test("clock formatting does not rewrite durations, Bible references or other languages", () => {
  assert.equal(normalizer.normalize("Em 1 h e 2 h.", "pt-BR"), "Em uma hora e duas horas.")
  assert.equal(normalizer.normalize("João 3:16.", "pt-BR"), "João três, dezesseis.")
  assert.equal(normalizer.normalize("At 10:30.", "en"), "At ten thirty.")
  assert.equal(normalizer.normalize("10:50:15", "en"), "10:50:15")
})
