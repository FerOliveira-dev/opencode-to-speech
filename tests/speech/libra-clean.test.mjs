import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { cleanForSpeech, normalizeForSpeech, stripMarkdown, splitForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })
const pronunciations = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8")).words

test("audibly approved stock reply keeps its full speech text in prose and inline code", () => {
  const input = readFileSync(new URL("../fixtures/approved-stock-reply.txt", import.meta.url), "utf8")
  const expected = readFileSync(new URL("../fixtures/approved-stock-reply.speech.txt", import.meta.url), "utf8").trimEnd()
  let inline = input
  // Keep C++ in prose, as approved; this variation covers selected inline expressions.
  for (const fragment of ["5 - 2", "6 / 2", "quantidade ≤ 10", "valor >= 100", "status != ativo", "10h30min15sec", "500ms", "src/reports/stock-summary.ts"]) {
    inline = inline.replace(fragment, `\`${fragment}\``)
  }
  for (const text of [input, inline]) {
    // Historical audio reference remains untouched. Whole-path reading is the
    // intentional migration delta; it requires a new listening validation.
    const migrated = expected.replace("em stock summary", "em sórs reports stock summary")
    assert.equal(cleanForSpeech(text), migrated)
    assert.equal(splitForSpeech(text).join(" "), migrated.replace(/\s+/g, " "))
  }
  assert.equal(cleanForSpeech(expected), expected)
})

test("tables are layout, never speech, with or without outer pipes", () => {
  const piped = "Resumo:\n\n| Arquivo | Status |\n|---|---|\n| src/a.ts | ok |\n| src/b.ts | falhou |\n\nFim."
  const bare = "Resumo:\n\nArquivo | Status\n--- | ---\na.ts | ok\nb.ts | falhou\n\nFim."
  for (const input of [piped, bare]) {
    assert.equal(cleanForSpeech(input), "Resumo.\n\nFim.")
    assert.deepEqual(splitForSpeech(input), ["Resumo.", "Fim."])
  }
})

test("fenced code blocks are layout, never speech", () => {
  assert.equal(cleanForSpeech("Antes.\n\n```js\nconsole.log(1)\n```\n\nDepois."), "Antes.\n\nDepois.")
  assert.deepEqual(splitForSpeech("Antes.\n\n```js\nconsole.log(1)\n```\n\nDepois."), ["Antes.", "Depois."])
})

test("Markdown structure becomes Portuguese prose, not English labels", () => {
  assert.equal(stripMarkdown("## Título\n\n**Negrito** e *itálico*."), "Título\n\nNegrito e itálico.")
  assert.equal(cleanForSpeech("## Título\n\n**Negrito** e *itálico*."), "Título.\n\nNegrito e itálico.")
  assert.equal(cleanForSpeech("Veja [docs](https://example.com)."), "Veja docs.")
  assert.equal(cleanForSpeech("1. Build\n2. Test"), `${pronunciations.build}.\n\nTest`)
  for (const output of [
    cleanForSpeech("## Título\n\n**Negrito** e *itálico*."),
    cleanForSpeech("1. Build\n2. Test"),
    cleanForSpeech("![diagrama](img.png) e texto."),
  ]) {
    assert.doesNotMatch(output, /\b(?:One|Two|Image|divided by|code block)\b/)
  }
})

test("selected visual symbols become spaces without joining words", () => {
  for (const symbol of "→←↔↑↓⇒⇐⇔•▪■□▲▼●○✓✔✗✘") {
    assert.equal(stripMarkdown(`antes${symbol}depois`), "antes depois", symbol)
    assert.equal(stripMarkdown(`\`antes${symbol}depois\``), "antes depois", symbol)
    assert.equal(cleanForSpeech(`Antes ${symbol} depois.`), cleanForSpeech("Antes depois."), symbol)
  }
  assert.equal(stripMarkdown("antes →⇒✓ depois"), "antes depois")
  assert.equal(stripMarkdown("→ ✓ ■"), "")
  assert.deepEqual(splitForSpeech("→ ✓ ■"), [])
  assert.equal(stripMarkdown("pt → PT, br → BR, fr → FR."), "pt PT, br BR, fr FR.")
  assert.equal(cleanForSpeech("pt → PT, br → BR, fr → FR."), cleanForSpeech("pt PT, br BR, fr FR."))
  assert.equal(cleanForSpeech("before → after", "en-US"), cleanForSpeech("before after", "en-US"))
})

test("visual symbol removal preserves accents, punctuation, operators and currency", () => {
  const text = "Ação, café! + = $ € % ± × ÷ ≤ ≥ © ™ 😀"
  assert.equal(stripMarkdown(text), text)
  assert.equal(stripMarkdown("valor + outro = total; R$ 15,50 e € 20,00."), "valor + outro = total; R$ 15,50 e € 20,00.")
})

test("tts-normalize writes dates, money and numbers in pt-BR", () => {
  assert.equal(
    cleanForSpeech("Em 10/12/2026: R$ 1.234,56."),
    "Em dez de dezembro de dois mil e vinte e seis: mil duzentos e trinta e quatro reais e cinquenta e seis centavos.",
  )
  assert.equal(
    cleanForSpeech("Paguei R$ 15,50 às 10h30. Deploy em 3 minutos."),
    "Paguei quinze reais e cinquenta centavos às dez horas e trinta minutos. diplói em três minutos.",
  )
  assert.equal(cleanForSpeech("US$ 5 e US$ 10,50."), "cinco dólares e dez dólares e cinquenta centavos.")
  assert.equal(cleanForSpeech("O valor é 100% e o ID é 42."), "O valor é cem por cento e o í dê é quarenta e dois.")
})

test("currency aliases require an amount and do not rewrite paths or identifiers", () => {
  for (const [input, expected] of [
    ["US$5", "cinco dólares"],
    ["US$ 1", "um dólar"],
    ["US$ 10,50", "dez dólares e cinquenta centavos"],
    ["US$ 1.234,56", "mil duzentos e trinta e quatro dólares e cinquenta e seis centavos"],
    ["US$ 5.", "cinco dólares."],
    ["+US$5", "mais cinco dólares"],
    ["-US$5", "menos cinco dólares"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, input)
    assert.equal(cleanForSpeech(expected), expected, `idempotent: ${input}`)
  }
  for (const input of ["US$", "US$ total", "US$5abc", "US$5.2.1", "foo/US$5.txt", "https://example.com/US$5"]) {
    assert.equal(normalizeForSpeech(input), input, input)
  }
  assert.equal(cleanForSpeech("US$ 5", "auto"), "US$ 5")
  assert.equal(cleanForSpeech("US$ 5", "en"), "US$ five")
})

test("normalization preserves original uppercase without forcing acronym spelling", () => {
  const institutions = "IBGE, BNDES, PETROBRAS, EMBRATEL, INMETRO e DETRAN."
  assert.equal(normalizeForSpeech(institutions), institutions)
  assert.equal(cleanForSpeech(institutions), institutions)
  assert.equal(cleanForSpeech("`BNDES`"), "BNDES")
  assert.deepEqual(splitForSpeech("O BNDES está aqui."), ["O BNDES está aqui."])
  for (const input of ["BNDES", "Bndes", "bndes", "BNDES e Bndes e bndes.", "Bndes e BNDES.", "DADOS", "AÇÃO", "EU SEI."]) {
    assert.equal(normalizeForSpeech(input), input, input)
  }
  assert.equal(normalizeForSpeech("BNDES tem 42 contratos."), "BNDES tem quarenta e dois contratos.")
  assert.equal(normalizeForSpeech("Paguei R$ 15,50 às 10h30 em 15/12/2026."), "Paguei quinze reais e cinquenta centavos às dez horas e trinta minutos em quinze de dezembro de dois mil e vinte e seis.")
  assert.equal(normalizeForSpeech("US$ 5"), "cinco dólares")
  assert.equal(normalizeForSpeech("Dr. Silva marcou para 12 JUNHO 2026."), "doutor Silva marcou para doze JUNHO dois mil e vinte e seis.")
  // Dates introduce `de`: generated words must not inherit a source capital.
  assert.equal(normalizeForSpeech("DE 15/12/2026"), "DE quinze de dezembro de dois mil e vinte e seis")
  // Case preservation is not a new pronunciation or spelling rule.
  assert.equal(cleanForSpeech("CPU e GMUD"), "cêpeú e gêmúdi")
  assert.equal(cleanForSpeech("fr e `fr`"), "éfe érre e éfe érre")
})

test("clock formats reach speech with explicit units in prose and inline code", () => {
  for (const [input, expected] of [
    ["10h30", "dez horas e trinta minutos"],
    ["10:30", "dez horas e trinta minutos"],
    ["10:50:15", "dez horas, cinquenta minutos e quinze segundos"],
    ["01:01:01", "uma hora, um minuto e um segundo"],
    ["10:00:15", "dez horas e quinze segundos"],
    ["00:00", "zero horas"],
    ["00:00:00", "zero horas"],
  ]) {
    assert.equal(cleanForSpeech(`Às ${input}.`), `Às ${expected}.`, input)
    assert.equal(cleanForSpeech(`Às \`${input}\`.`), `Às ${expected}.`, input)
    assert.deepEqual(splitForSpeech(`Às ${input}.`), [`Às ${expected}.`], input)
    assert.equal(cleanForSpeech(expected), expected, `repeat: ${input}`)
  }
  assert.equal(cleanForSpeech("Das 10h às 12h."), "Das dez horas às doze horas.")
  assert.equal(cleanForSpeech("Em 1 h e 2 h."), "Em uma hora e duas horas.")
})

test("suffixed clock formats survive prose, inline code and example lists", () => {
  for (const [input, expected] of [
    ["10h30min", "dez horas e trinta minutos"],
    ["10h30min15s", "dez horas, trinta minutos e quinze segundos"],
    ["10h30min15sec", "dez horas, trinta minutos e quinze segundos"],
    ["01h01min1sec", "uma hora, um minuto e um segundo"],
    ["00h00min00sec", "zero horas"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`Às ${input}.`), `Às ${expected}.`, input)
    assert.equal(cleanForSpeech(`Às \`${input}\`.`), `Às ${expected}.`, input)
    assert.equal(cleanForSpeech(`- \`${input}\`: “${expected}”.`), `${expected}: “${expected}”.`, input)
    assert.deepEqual(splitForSpeech(`Às \`${input}\`.`), [`Às ${expected}.`], input)
    assert.equal(cleanForSpeech(expected), expected, `repeat: ${input}`)
  }
  assert.equal(cleanForSpeech("Das 10h30min15sec às 11h00min01s."), "Das dez horas, trinta minutos e quinze segundos às onze horas e um segundo.")
})

test("clock suffix support keeps the existing duration-unit rules", () => {
  for (const [input, expected] of [
    ["1min", "um minuto"],
    ["30min", "trinta minutos"],
    ["1s", "um segundo"],
    ["15s", "quinze segundos"],
    ["500ms", "quinhentos milissegundos"],
    ["1,5 min", "um vírgula cinco minutos"],
    ["10–20 min", "dez a vinte minutos"],
    ["2 GB/min", "dois gigabytes por minuto"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
})

test("comparison operators use dictionary readings in prose and inline code", () => {
  for (const [operator, spoken] of [
    ["<", "menor que"], [">", "maior que"],
    ["<=", "menor ou igual a"], [">=", "maior ou igual a"],
    ["≤", "menor ou igual a"], ["≥", "maior ou igual a"], ["≠", "diferente de"],
    ["==", "igual a"], ["===", "estritamente igual a"],
    ["!=", "diferente de"], ["!==", "estritamente diferente de"],
  ]) {
    const expected = `a ${spoken} dois`
    assert.equal(cleanForSpeech(`a${operator}2`), expected, operator)
    assert.equal(cleanForSpeech(`\`a${operator}2\``), expected, `inline: ${operator}`)
  }
  assert.equal(cleanForSpeech("x = 1"), "chiz igual um")
  assert.equal(cleanForSpeech("`x = 1`"), "chiz igual um")
  assert.equal(cleanForSpeech("`a=>2`"), "a=>2")
  assert.equal(cleanForSpeech("C++"), "cê mais mais")
})

test("arithmetic is read before numeric ranges and inline separator pauses", () => {
  for (const [input, expected] of [
    ["5 - 2", "cinco menos dois"],
    ["2 - 5", "dois menos cinco"],
    ["5 - 2 = 3", "cinco menos dois igual três"],
    ["6 / 2", "seis dividido por dois"],
    ["2 + 3", "dois mais três"],
    // The operator reading now produces clean spacing, so the normalizer's
    // gender agreement reaches `vezes`: `2 * 3` reads "duas vezes três".
    ["2 * 3", "duas vezes três"],
    ["-2", "menos dois"],
    ["10-20", "dez a vinte"],
    ["10-20 GB", "dez a vinte gigabytes"],
    ["10 – 20 GB", "dez a vinte gigabytes"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
    assert.equal(cleanForSpeech(`O cálculo foi \`${input}\`.`), `O cálculo foi ${expected}.`, input)
  }
  assert.equal(cleanForSpeech("Os cálculos foram `2 + 3`, `5 - 2`, `2 * 3` e `6 / 2`."), "Os cálculos foram dois mais três, cinco menos dois, duas vezes três e seis dividido por dois.")
})

test("repeated ASCII and Unicode comparisons all reach speech in the inline example list", () => {
  const expected = "Os limites aceitam a maior ou igual a dois, a menor ou igual a dez, a maior ou igual a dois e a menor ou igual a dez."
  assert.equal(cleanForSpeech("Os limites aceitam `a >= 2`, `a <= 10`, `a ≥ 2` e `a ≤ 10`."), expected)
  assert.equal(cleanForSpeech("Os limites aceitam a >= 2, a <= 10, a ≥ 2 e a ≤ 10."), expected)
})

test("paths are spoken as words, English terms keep their hint", () => {
  assert.equal(
    cleanForSpeech("Arquivos `src/tts.ts`, `src/libra.ts` e `src/voice.ts` revisados."),
    "Arquivos sórs tê tê ésse, sórs libra e sórs voice revisados.",
  )
  assert.equal(cleanForSpeech("Salvei em ~/Downloads/sample.wav. Pode ouvir."), "Salvei em diretório pessoal Downloads sample. Pode ouvir.")
  assert.equal(cleanForSpeech("Está na branch fix/manual-sync, sem deploy."), "Está na bréntch fix manual sínc, sem diplói.")
  assert.equal(cleanForSpeech("O arquivo tests/speech-rules.test.mjs foi alterado."), "O arquivo tests speech rules test foi alterado.")
  assert.equal(cleanForSpeech("Veja [docs](https://example.com/docs) e pronto."), "Veja docs e pronto.")
  assert.equal(cleanForSpeech("Use src/components na explicação."), "Use sórs components na explicação.")
  assert.equal(cleanForSpeech("a<=2 e a>=1. a!=b."), "a menor ou igual a dois e a maior ou igual a um. a diferente de bê.")
  assert.equal(cleanForSpeech("a / b e 1 / 2"), "a dividido por bê e um dividido por dois")
  assert.equal(cleanForSpeech("Pronto ✅ feito 🚀 agá_emoji."), "Pronto ✅ feito 🚀 agá emoji.")
})

test("dotfiles retain the whole path while the leading dot is silent", () => {
  assert.equal(cleanForSpeech("/var/www/html/.htaccess"), "var dáblio dáblio dáblio agá tê ême éle agá tê áquices")
  assert.equal(cleanForSpeech("o /var/www/html/.htaccess novo"), "o var dáblio dáblio dáblio agá tê ême éle agá tê áquices novo")
  assert.equal(cleanForSpeech("o `/var/www/html/.htaccess` novo"), "o var dáblio dáblio dáblio agá tê ême éle agá tê áquices novo")
  assert.equal(cleanForSpeech("o .gitignore novo"), "o guiti ignór novo")
  assert.equal(cleanForSpeech("o `.env` novo"), "o envi novo")
})

test("directories and files retain every path segment", () => {
  assert.equal(cleanForSpeech("/var/www/html"), "var dáblio dáblio dáblio agá tê ême éle")
  assert.equal(cleanForSpeech("/usr/local/bin/node"), "usr local bin nôde")
  assert.equal(cleanForSpeech("/home/user/projects/voice-app"), "home user projects voice app")
  assert.equal(cleanForSpeech("/var/www/html/index.html"), "var dáblio dáblio dáblio agá tê ême éle index")
  assert.equal(cleanForSpeech("src/userProfile.tsx"), "sórs user Profile")
  assert.equal(cleanForSpeech("~/.config/opencode/opencode.json"), "diretório pessoal config óupenkode óupenkode")
})

test("routes read every segment, parameters included", () => {
  assert.equal(cleanForSpeech("/api/users/:id"), "api users variável í dê")
  assert.equal(cleanForSpeech("/api/users/{userId}"), "api users variável user í dê")
  assert.equal(cleanForSpeech("/api/users/[id]"), "api users variável í dê")
  assert.equal(cleanForSpeech("GET /v1/users/{userId}"), "guét versão um users variável user í dê")
  assert.equal(cleanForSpeech("users/:id"), "users variável í dê")
  assert.equal(cleanForSpeech("/api/users.json"), "api users")
})

test("www inside a spoken segment is spelled out", () => {
  assert.equal(cleanForSpeech("/var/www"), "var dáblio dáblio dáblio")
  assert.equal(cleanForSpeech("GET /www/dashboard"), "guét dáblio dáblio dáblio dashboard")
})

test("URLs retain the host and whole path, without queries or fragments", () => {
  assert.equal(cleanForSpeech("https://example.com/docs"), `${pronunciations.example} ponto com docs`)
  assert.equal(cleanForSpeech("https://example.com/docs/index.html?x=1#top"), `${pronunciations.example} ponto com docs index`)
  assert.equal(cleanForSpeech("www.example.com/docs"), `dáblio dáblio dáblio ponto ${pronunciations.example} ponto com docs`)
  assert.equal(cleanForSpeech("https://example.com"), `${pronunciations.example} ponto com`)
})

test("dates, versions, fractions, rates and slash words are never paths", () => {
  assert.equal(cleanForSpeech("10/12/2026"), "dez de dezembro de dois mil e vinte e seis")
  assert.equal(cleanForSpeech("v1.2.3"), "versão um ponto dois ponto três")
  assert.equal(cleanForSpeech("3/4"), "três quartos")
  assert.equal(cleanForSpeech("100 km/h"), "cem quilômetros por hora")
  assert.equal(cleanForSpeech("MB/s"), "megabytes por segundo")
  assert.equal(cleanForSpeech("dia/mês"), "dia mês")
  assert.equal(cleanForSpeech("dez/2026"), "dez dois mil e vinte e seis")
  assert.equal(cleanForSpeech("e/ou"), "e ou")
  assert.equal(cleanForSpeech("and/or"), "and or")
})

test("splitForSpeech keeps paragraphs separate and drops table/code", () => {
  assert.deepEqual(
    splitForSpeech("Primeiro parágrafo com uma frase.\n\nSegundo parágrafo com outra frase."),
    ["Primeiro parágrafo com uma frase.", "Segundo parágrafo com outra frase."],
  )
})

test("line breaks become full stops without duplicating punctuation", () => {
  assert.equal(cleanForSpeech("Primeira linha\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Primeira frase.\nSegunda frase."), "Primeira frase.\nSegunda frase.")
  assert.equal(cleanForSpeech("Primeira linha,\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Primeira linha;\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Resumo:\nFim."), "Resumo.\nFim.")
  assert.equal(cleanForSpeech("Primeira linha\n\nsegunda linha."), "Primeira linha.\n\nsegunda linha.")
  assert.deepEqual(splitForSpeech("Primeira linha\nsegunda linha."), ["Primeira linha.", "segunda linha."])
})

test("inline file names follow the path rule, extensions are never spoken", () => {
  assert.equal(cleanForSpeech("o `speech-rules.ts` novo"), "o speech rules novo")
  assert.equal(cleanForSpeech("o `tts.ts` novo"), "o tê tê ésse novo")
  assert.equal(cleanForSpeech("o `src/tts.ts` final"), "o sórs tê tê ésse final")
})

test("file locations speak the name, then the line and column", () => {
  assert.equal(cleanForSpeech("tests/libra-clean.test.mjs:165"), "tests libra clean test, cento e sessenta e cinco")
  assert.equal(cleanForSpeech("`tests/libra-clean.test.mjs:165`"), "tests libra clean test, cento e sessenta e cinco")
  assert.equal(cleanForSpeech("src/tts.ts:42"), "sórs tê tê ésse, quarenta e dois")
  assert.equal(cleanForSpeech("`src/tts.ts:42:7`"), "sórs tê tê ésse, quarenta e dois, sete")
})

test("inline code shares source classification instead of turning separators into pauses", () => {
  assert.equal(cleanForSpeech("`~/.env`"), "diretório pessoal envi")
  assert.equal(cleanForSpeech("o `a-b_c.d` final"), "o a bê cê ponto dê final")
  assert.equal(cleanForSpeech("o `a-b_c.d` final"), cleanForSpeech("o a-b_c.d final"))
  assert.equal(cleanForSpeech("`abc12 extra`"), cleanForSpeech("abc12 extra"))
  assert.equal(stripMarkdown("`Olá Mundo XYZ`"), "Olá Mundo XYZ")
  assert.equal(cleanForSpeech("`Olá Mundo`"), "Olá Mundo")
  assert.equal(cleanForSpeech("`XYZ`"), "chiz ípsolôn zê")
  assert.equal(cleanForSpeech("`Olá Mundo XYZ`", "auto"), "Olá Mundo XYZ")
})

test("units and versions inside inline code keep their spoken form", () => {
  assert.equal(cleanForSpeech("A taxa é `Kb/s`."), "A taxa é kilobits por segundo.")
  assert.equal(cleanForSpeech("`Kb`"), "kilobit")
  assert.equal(cleanForSpeech("`64 Kb/s`"), "sessenta e quatro kilobits por segundo")
  assert.equal(cleanForSpeech("`100 Mbps` e `v2.1`"), "cem megabits por segundo e versão dois ponto um")
  assert.equal(cleanForSpeech("`Mbps`"), "megabits por segundo")
})

test("units take priority over acronym spelling in plain text and inline code", () => {
  const cases = [
    ["O computador tem 32 GB de memória", "O computador tem trinta e dois gigabytes de memória"],
    ["1 GB", "um gigabyte"],
    ["32 GB", "trinta e dois gigabytes"],
    ["GB", "gigabyte"],
    ["8 Gb", "oito gigabits"],
    ["10 MB", "dez megabytes"],
    ["10 Mb", "dez megabits"],
    ["2 TB", "dois terabytes"],
    ["2 GiB", "dois gibibytes"],
    ["GB/s", "gigabytes por segundo"],
    ["1 GB/s", "um gigabyte por segundo"],
    ["2 GB/s", "dois gigabytes por segundo"],
    ["8 MBps", "oito megabytes por segundo"],
    ["100 Mbps", "cem megabits por segundo"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
  assert.equal(cleanForSpeech("O computador tem 32 GB de memória."), "O computador tem trinta e dois gigabytes de memória.")
  assert.equal(cleanForSpeech("32 GB com ID"), "trinta e dois gigabytes com í dê")
})

test("every configured unit survives camel splitting and acronym spelling", () => {
  const { units } = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
  const cases = []
  for (const [unit, [singular, plural]] of Object.entries(units.storage)) {
    cases.push([`1 ${unit}`, `um ${singular}`], [`2 ${unit}`, `dois ${plural}`])
    if (unit.length > 1) cases.push([unit, singular])
    cases.push([`2 ${unit}/s`, `dois ${plural} por segundo`])
  }
  for (const [unit, [singular, plural]] of Object.entries(units.rates)) {
    cases.push([`1 ${unit}`, `um ${singular}`], [`2 ${unit}`, `dois ${plural}`], [unit, plural])
  }
  for (const [unit, [singular, plural]] of Object.entries(units.durations)) {
    // `hora` is feminine: the normalizer agrees `uma hora`/`duas horas`. The
    // head noun decides the numeral (a speed like `quilômetro por hora`
    // stays masculine); every other configured duration takes `um`/`dois`.
    const feminine = singular.split(" ")[0].endsWith("a")
    const [one, two] = feminine ? ["uma", "duas"] : ["um", "dois"]
    cases.push([`1 ${unit}`, `${one} ${singular}`], [`2 ${unit}`, `${two} ${plural}`])
  }
  for (const [unit, [singular, plural, time]] of Object.entries(units.speeds)) {
    cases.push([`1 ${unit}`, `um ${singular} por ${time}`], [`2 ${unit}`, `dois ${plural} por ${time}`])
  }
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
})

test("unit punctuation and mixed-case symbols do not fall back to letter spelling", () => {
  const cases = [
    ["32 kB", "trinta e dois kilobytes"],
    ["1 bE", "um bit por segundo"],
    ["2 kFlops", "dois kiloflops"],
    ["GB,MB", "gigabyte, megabyte"],
    ["32 GB,16 MB", "trinta e dois gigabytes, dezesseis megabytes"],
    ["1,5 GB,2,5 MB", "um vírgula cinco gigabytes, dois vírgula cinco megabytes"],
    ["100 Mbps,8 MBps", "cem megabits por segundo, oito megabytes por segundo"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
})

test("slash rate lists keep every quantity and denominator", () => {
  const cases = [
    ["2 MB/s,3 GB/s", "dois megabytes por segundo, três gigabytes por segundo"],
    ["2MB/s,3GB/s", "dois megabytes por segundo, três gigabytes por segundo"],
    ["req/s,req/s", "requisições por segundo, requisições por segundo"],
    ["100 MB/min,2 GB/h", "cem megabytes por minuto, dois gigabytes por hora"],
    ["1,5 MB/s,2,5 GB/s", "um vírgula cinco megabytes por segundo, dois vírgula cinco gigabytes por segundo"],
    ["(MB/s,GB/s)", "(megabytes por segundo, gigabytes por segundo)"],
    ["MB/s;GB/s", "megabytes por segundo;gigabytes por segundo"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
})

test("storage quantities support every configured rate denominator", () => {
  const { units } = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
  for (const [unit, [singular, plural]] of Object.entries(units.storage)) {
    for (const [time, spokenTime] of Object.entries(units.rateTimes)) {
      for (const [number, count, spokenUnit] of [["1", "um", singular], ["2", "dois", plural], ["-2", "menos dois", plural]]) {
        const input = `${number} ${unit}/${time}`
        const expected = `${count} ${spokenUnit} por ${spokenTime}`
        assert.equal(cleanForSpeech(input), expected, input)
        assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
      }
    }
  }
})

test("signed quantities and grouped numbers retain their value and unit agreement", () => {
  const cases = [
    ["-2 kB", "menos dois kilobytes"],
    ["-1 GB", "menos um gigabyte"],
    ["1.000 GB", "mil gigabytes"],
    ["-1.000 GB", "menos mil gigabytes"],
    ["1.234,5 MB", "mil duzentos e trinta e quatro vírgula cinco megabytes"],
    ["1.5 GB", "um vírgula cinco gigabytes"],
    ["1.0 GB", "um vírgula zero gigabyte"],
    ["1,0 GB", "um vírgula zero gigabyte"],
    ["1.000 Mbps", "mil megabits por segundo"],
    ["1.234,5 Mbps", "mil duzentos e trinta e quatro vírgula cinco megabits por segundo"],
    ["1.000 ms", "mil milissegundos"],
    ["1.000 km/h", "mil quilômetros por hora"],
    ["-1.234,5 MB/min", "menos mil duzentos e trinta e quatro vírgula cinco megabytes por minuto"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
  for (const number of ["-2", "-1,5", "1.000", "1.234,5", "1.5"]) {
    assert.equal(cleanForSpeech(`\`${number}\``), cleanForSpeech(number), number)
  }
})

test("a positive quantity sign is spoken with the pack operator reading", () => {
  // The native normalizer reads a leading minus but keeps a leading plus
  // intact, so the layer speaks the sign with the pack's "+" reading before
  // the normalizer boundary — the positive twin of the signed quantities.
  const cases = [
    ["+1 teste", "mais um teste"],
    ["(+1 teste)", "(mais um teste)"],
    ["ganhou +1", "ganhou mais um"],
    ["+2 kB", "mais dois kilobytes"],
    ["+1 GB", "mais um gigabyte"],
    ["+10%", "mais dez por cento"],
    ["+1,5 h", "mais um vírgula cinco horas"],
    ["+1.500", "mais mil e quinhentos"],
    ["em +1 dia", "em mais um dia"],
    // A glued or currency-adjacent plus is spoken too: the raw symbol would
    // reach the synthesizer as "plus". `+` is never a compound joiner.
    ["C+1", "cê mais um"],
    ["2+3", "dois mais três"],
    ["a+1", "a mais um"],
    ["a+b", "a mais bê"],
    ["foo+bar", "foo mais bar"],
    ["+R$ 10", "mais dez reais"],
    // A minus is spoken before a currency — the normalizer's money pattern
    // breaks with a raw sign glued to the symbol.
    ["-R$ 5", "menos cinco reais"],
    ["+$ 10", "mais dez dólares"],
    ["-$ 5", "menos cinco dólares"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
    assert.equal(cleanForSpeech(`O cálculo foi \`${input}\`.`), `O cálculo foi ${expected}.`, input)
    assert.equal(cleanForSpeech(cleanForSpeech(input)), cleanForSpeech(input), `idempotent: ${input}`)
  }
  // The reading is the pack's, and a repeated plus keeps its addition shape.
  assert.equal(cleanForSpeech("++1 teste"), "mais mais um teste")
  assert.equal(cleanForSpeech("C++"), "cê mais mais")
  // The minus only reaches speech before a currency: hyphen compounds,
  // negative numbers and ranges keep their own rules.
  assert.equal(cleanForSpeech("pré-processamento"), "pré-processamento")
  assert.equal(cleanForSpeech("foo-bar"), "foo-bar")
  assert.equal(cleanForSpeech("-5"), "menos cinco")
  assert.equal(cleanForSpeech("2-3"), "dois a três")
  assert.equal(cleanForSpeech("-US$ 5"), "menos cinco dólares")
  assert.equal(cleanForSpeech("+US$ 5"), "mais cinco dólares")
})

test("numeric ranges keep their meaning in prose and inline code", () => {
  const cases = [
    ["10-20 GB", "dez a vinte gigabytes"],
    ["10-20GB", "dez a vinte gigabytes"],
    ["10–20 GB", "dez a vinte gigabytes"],
    ["10—20 GB", "dez a vinte gigabytes"],
    ["-2--1 GB", "menos dois a menos um gigabyte"],
    ["1.5-2.5 GB", "um vírgula cinco a dois vírgula cinco gigabytes"],
    ["1.000-2.000 GB", "mil a dois mil gigabytes"],
    ["10-20", "dez a vinte"],
    ["1-2 min", "um a dois minutos"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
})

test("curated inline phrases survive underscore separators in any case", () => {
  for (const [input, expected] of [
    ["APPLE_SILICON", "épou sílicom"],
    ["apple_silicon", "épou sílicom"],
    ["Apple_Silicon", "épou sílicom"],
    ["APPLE__SILICON", "épou sílicom"],
    ["APP_STORE", "ép stór"],
    ["HUGGING_FACE", "râguim feice"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
    assert.equal(cleanForSpeech(`O \`${input}\` funciona.`), `O ${expected} funciona.`)
  }
  assert.equal(cleanForSpeech("`NSU_ID`"), "êne ésse ú í dê")
  assert.equal(cleanForSpeech("`APPLE_SILICON`", "auto"), "APPLE_SILICON")
})

test("rate identifiers retain both the unit and the suffix", () => {
  for (const [input, expected] of [
    ["2 km/h_abc", "dois quilômetros por hora abc"],
    ["2 m/s_abc", "dois metros por segundo abc"],
    ["2 GB/min_abc", "dois gigabytes por minuto abc"],
    ["2 km/h_foo_bar", "dois quilômetros por hora foo bar"],
    ["2 req/s_abc", "duas requisições por segundo abc"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
  assert.equal(cleanForSpeech("src/km/h_abc"), "sórs cá ême agá abc")
  assert.equal(cleanForSpeech("`src/km/h_abc`"), "sórs cá ême agá abc")
})

test("standalone dot decimals are spoken without rewriting versions or addresses", () => {
  for (const [input, expected] of [
    ["1.5", "um vírgula cinco"],
    ["-1.5", "menos um vírgula cinco"],
    ["3.14", "três vírgula quatorze"],
    ["1.000", "mil"],
    ["1.234,5", "mil duzentos e trinta e quatro vírgula cinco"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
  assert.equal(cleanForSpeech("A média é 1.5."), "A média é um vírgula cinco.")
  for (const input of ["1.2.3"]) {
    assert.equal(cleanForSpeech(input), normalizeForSpeech(input))
    assert.equal(cleanForSpeech(`\`${input}\``), normalizeForSpeech(input))
  }
  for (const input of ["192.168.0.1", "192.168.100.100"]) {
    const expected = input.split(".").map((part) => normalizeForSpeech(part)).join(" ponto ")
    assert.equal(cleanForSpeech(input), expected)
    assert.equal(cleanForSpeech(`\`${input}\``), expected)
  }
  assert.equal(cleanForSpeech("`v1.2.3`"), "versão um ponto dois ponto três")
  assert.equal(cleanForSpeech("10.12.2026"), "dez de dezembro de dois mil e vinte e seis")
  assert.equal(cleanForSpeech("1.5", "auto"), "1.5")
  assert.equal(cleanForSpeech("1.5", "en-US"), normalizeForSpeech("1.5", "en-US"))
})

test("hyphenated accented words in plain text are not touched by camel splitting", () => {
  assert.equal(cleanForSpeech("o pré-processamento é bom"), "o pré-processamento é bom")
  assert.equal(cleanForSpeech("pré-processamento de dados"), "pré-processamento de dados")
  assert.equal(cleanForSpeech("o pré-aquecimento funciona"), "o pré-aquecimento funciona")
  assert.equal(cleanForSpeech("o auto-atendimento abriu"), "o auto-atendimento abriu")
  assert.equal(cleanForSpeech("o anti-vírus atualizou"), "o anti-vírus atualizou")
})

test("camelCase identifiers are spoken as words, inline and in plain text", () => {
  assert.equal(cleanForSpeech("o `cleanForSpeech` novo"), "o clean For Speech novo")
  assert.equal(cleanForSpeech("o cleanForSpeech novo"), "o clean For Speech novo")
  assert.equal(cleanForSpeech("o `applySpeechRules` novo"), "o apply Speech Rules novo")
  assert.equal(stripMarkdown("`getXYZ` e cleanForSpeech"), "get XYZ e clean For Speech")
  assert.equal(cleanForSpeech("`getXYZ`"), "guét chiz ípsolôn zê")
  assert.equal(cleanForSpeech("o `getCPU` novo"), "o guét cêpeú novo")
  assert.equal(cleanForSpeech("o getCPU novo"), "o guét cêpeú novo")
  assert.equal(cleanForSpeech("o `parse2JSON` novo"), "o parse dois djêisôn novo")
  assert.equal(cleanForSpeech("o `iPhone` novo"), "o aifône novo")
  assert.equal(cleanForSpeech("o `MacBook` novo"), "o méqui búqui novo")
})

test("inline pronunciation entries match regardless of letter case", () => {
  for (const [variants, spoken] of [
    [["CPU", "cpu", "Cpu", "cPu"], "cêpeú"],
    [["Mac", "mac", "MAC", "mAc"], "méqui"],
    [["PHPStan", "phpstan", "PHPSTAN"], "pê agá pê stén"],
    [["CANCELLED", "cancelled", "Cancelled"], "cânsseld"],
  ]) {
    for (const word of variants) {
      assert.equal(cleanForSpeech(word), spoken)
      assert.equal(cleanForSpeech(`\`${word}\``), spoken)
    }
  }
  assert.equal(cleanForSpeech("O `CPU` responde."), "O cêpeú responde.")
  assert.equal(cleanForSpeech("o `id` é 42."), "o í dê é quarenta e dois.")
  assert.equal(cleanForSpeech("a `mac` está pronta"), "a méqui está pronta")
  assert.equal(cleanForSpeech("o `PR` foi aberto"), "o pê érre foi aberto")
  assert.equal(cleanForSpeech("o `gpu` é bom"), "o gêpeú é bom")
  assert.equal(cleanForSpeech("a `ong` local"), "a ôngui local")
  assert.equal(cleanForSpeech("o `E2E` passou"), "o é dois é passou")
  assert.equal(cleanForSpeech("o `wav` toca"), "o uêiv toca")
  assert.equal(cleanForSpeech("o `CPU-ID` final"), "o cêpeú í dê final")
})

test("isolated E and conjunctions are not forced to use the letter spelling", () => {
  for (const input of ["E", "**E**"]) {
    assert.equal(cleanForSpeech(input), normalizeForSpeech("E"), input)
  }
  assert.equal(cleanForSpeech("## E"), "E.")
  assert.equal(cleanForSpeech("`E`"), "E")
  assert.equal(cleanForSpeech("A letra E ficou fechada."), "A letra E ficou fechada.")
  assert.equal(cleanForSpeech("A letra `E` e a letra B."), "A letra E e a letra bê.")
  assert.equal(cleanForSpeech("e ele escreve teste e exemplo."), "e ele escreve teste e exemplo.")
  assert.equal(cleanForSpeech("Então e isso mais aquilo."), "Então e isso mais aquilo.")
  assert.equal(cleanForSpeech("E isso mais aquilo."), "E isso mais aquilo.")
  assert.equal(cleanForSpeech("E", "auto"), "E")
  assert.equal(cleanForSpeech("E", "en-US"), normalizeForSpeech("E", "en-US"))
})

test("the existing spelling module handles removed dictionary entries before normalization", () => {
  const cases = [
    ["PR NSU ID IDs IA TTS SSL", "pê érre êne ésse ú í dê í dês í á tê tê ésse ésse ésse éle"],
    ["HTTP HTTPS FTP SMTP HTML CSS GGML CPP", "agá tê tê pê agá tê tê pê ésse éfe tê pê ésse ême tê pê agá tê ême éle cê ésse ésse gê gê ême éle cê pê pê"],
    ["E2E M1 M2 M3 M4 R2 Q5", "é dois é ême um ême dois ême três ême quatro érre dois quê cinco"],
    ["M10 2FA GPT4 HTTP2", "ême dez dois éfe á gê pê tê quatro agá tê tê pê dois"],
    ["APPLE SILICON, APP STORE, HUGGING FACE", "épou sílicom, ép stór, râguim feice"],
    ["src/NSU.ts", "sórs êne ésse ú"],
    ["getNSU", "guét êne ésse ú"],
  ]
  for (const [input, expected] of cases) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
  }
  assert.equal(cleanForSpeech("id pr http cpp q5"), "í dê pê érre agá tê tê pê cê pê pê quê cinco")
})

test("uppercase words in prose are read as words instead of spelled letters", () => {
  assert.equal(cleanForSpeech("Isso deu FAIL no teste."), "Isso deu FAIL no teste.")
  assert.equal(cleanForSpeech("Isso deu `FAIL` no teste."), "Isso deu FAIL no teste.")
  assert.equal(cleanForSpeech("O STATUS é OK."), "O STATUS é ó quêi.")
  assert.equal(cleanForSpeech("`PS-READ-ONLY-DADOS`"), "pê ésse READ ONLY DADOS")
  // Short tokens, digits and vowel-less letter groups keep the letter spelling.
  assert.equal(cleanForSpeech("O CSS e o TTS."), "O cê ésse ésse e o tê tê ésse.")
})

test("lowercase tokens are not automatically spelled, uppercase acronyms and curated readings still apply", () => {
  // PT and BR are explicit user dictionary entries, not automatic spelling.
  assert.equal(cleanForSpeech("pt e pt-BR"), "pê tê e pê tê bê érre")
  assert.equal(cleanForSpeech("`pt` e `pt-BR`"), "pê tê e pê tê bê érre")
  for (const text of ["en, es", "tb e api"]) {
    assert.equal(cleanForSpeech(text), text)
    assert.equal(cleanForSpeech(`\`${text}\``), text)
  }
  assert.equal(cleanForSpeech("fr, html, sql e cpp"), "éfe érre, agá tê ême éle, ésse quê éle e cê pê pê")
  assert.equal(cleanForSpeech("PT, BR, FR"), "pê tê, bê érre, éfe érre")
  assert.equal(cleanForSpeech("cpu, gpu e json"), "cêpeú, gêpeú e djêisôn")
  // Ordinary words and technical identifiers also remain outside automatic spelling.
  for (const word of ["en", "es", "de", "no", "em", "as", "os", "api", "10h30", "tb"]) {
    assert.equal(cleanForSpeech(word), normalizeForSpeech(word), word)
  }
  assert.equal(cleanForSpeech("Sr. e Dra. Silva"), "senhor e doutora Silva")
  assert.equal(cleanForSpeech("iPhone"), "aifône")
  assert.equal(cleanForSpeech("As regras e Os testes."), "As regras e Os testes.")
  assert.equal(cleanForSpeech("Um dia Eu vou."), "Um dia Eu vou.")
})

test("acronym spelling adds no pauses between repeated letters or before prose", () => {
  for (const input of ["CSS", "`CSS`", "**CSS**"]) {
    assert.equal(cleanForSpeech(input), "cê ésse ésse", input)
    assert.deepEqual(splitForSpeech(input), ["cê ésse ésse"], input)
  }
  assert.equal(cleanForSpeech("O CSS está pronto."), "O cê ésse ésse está pronto.")
  assert.equal(cleanForSpeech("O `CSS` está pronto."), "O cê ésse ésse está pronto.")
  assert.equal(cleanForSpeech("CSS."), "cê ésse ésse.")
  assert.equal(cleanForSpeech("CSS, depois HTML."), "cê ésse ésse, depois agá tê ême éle.")
  assert.equal(cleanForSpeech("CSS; depois HTML."), "cê ésse ésse; depois agá tê ême éle.")
  assert.equal(cleanForSpeech("CSS!"), "cê ésse ésse!")
  assert.equal(cleanForSpeech("(CSS) está pronto."), "(cê ésse ésse) está pronto.")
  assert.equal(cleanForSpeech("CSSs"), "cê ésse ésses")
  assert.equal(cleanForSpeech("TTS SSL GGML CPP HTTP"), "tê tê ésse ésse ésse éle gê gê ême éle cê pê pê agá tê tê pê")
  assert.equal(cleanForSpeech("SSS"), "ésse ésse ésse")
  assert.equal(cleanForSpeech("cê ésse, ésse"), "cê ésse, ésse")
  assert.equal(cleanForSpeech("muito muito bom"), "muito muito bom")
  assert.equal(cleanForSpeech("ésse ésse"), "ésse ésse")
  assert.equal(cleanForSpeech("CSS", "auto"), "CSS")
})

test("hyphenated acronyms retain every spoken letter in prose and inline code", () => {
  const cases = [
    ["NSU-ID", "êne ésse ú í dê", "êne ésse ú í dê"],
    ["HTTP-XYZ", "agá tê tê pê chiz ípsolôn zê", "agá tê tê pê chiz ípsolôn zê"],
    ["E2E-ID", "é dois é í dê", "é dois é í dê"],
    ["CPU-ID", "cêpeú í dê", "cêpeú í dê"],
  ]
  for (const [input, prose, inline] of cases) {
    assert.equal(cleanForSpeech(input), prose, input)
    assert.equal(cleanForSpeech(`\`${input}\``), inline, `inline: ${input}`)
    assert.equal(cleanForSpeech(prose), prose, `repeat: ${input}`)
  }
  assert.equal(cleanForSpeech("src/NSU-ID.ts"), "sórs êne ésse ú í dê")
})

test("inline and prose share hash recognition, without dropping ordinary numbers or words", () => {
  assert.equal(cleanForSpeech("Integrado e publicado, no commit `9a29792`."), "Integrado e publicado, no co mit.")
  assert.equal(cleanForSpeech("Publicado: `9A29792`."), "Publicado.")
  assert.equal(cleanForSpeech("`1234567`"), normalizeForSpeech("1234567"))
  assert.equal(cleanForSpeech("`abcdefa`"), "abcdefa")
  assert.equal(cleanForSpeech("``9a29792``"), "")
  for (const length of [40, 64]) {
    const hash = "0".repeat(length)
    assert.equal(cleanForSpeech(`\`${hash}\``), cleanForSpeech(hash))
  }
  assert.deepEqual(splitForSpeech("Publicado: `9a29792`."), ["Publicado."])
})

test("plain commit hashes are dropped like inline ones and numbers keep their reading", () => {
  assert.equal(stripMarkdown("Publicado: `9a29792`."), "Publicado:.")
  assert.equal(cleanForSpeech("O HEAD continua em e36917b."), "O réd continua em.")
  assert.equal(cleanForSpeech("Publicado no commit 9a29792, tudo certo."), "Publicado no co mit, tudo certo.")
  assert.equal(cleanForSpeech("9a29792"), "")
  assert.equal(cleanForSpeech("`9a29792`"), "")
  assert.deepEqual(splitForSpeech("O HEAD em e36917b. Depois seguimos."), ["O réd em. Depois seguimos."])
  // Only a mix of hexadecimal letters and digits is a hash: numbers, words and
  // all-letter spans keep their reading.
  for (const text of ["1234567", "abcdefa", "deadbeef", "defaced"]) {
    assert.equal(cleanForSpeech(text), normalizeForSpeech(text))
  }
  for (const text of ["g123456", "abc12 extra", "abc12", "hello world", "Olá Mundo", "XYZ"]) {
    assert.equal(stripMarkdown(`\`${text}\``), text)
    assert.equal(cleanForSpeech(`\`${text}\``), cleanForSpeech(text))
  }
  assert.equal(cleanForSpeech("\\`texto\\`"), "`texto`")
  assert.equal(cleanForSpeech("`9a29792`", "en-US"), "")
  assert.equal(cleanForSpeech("**Publicado: `9a29792`.**"), "Publicado.")
})

test("technical terms use their curated spoken forms after normalization", () => {
  const github = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8")).words.GitHub
  assert.equal(cleanForSpeech("Node e Node.js."), "nôde e nôde.")
  assert.equal(cleanForSpeech("GitHub"), github)
  assert.equal(cleanForSpeech("git e Git."), "guiti e guiti.")
  assert.equal(cleanForSpeech("Git e GitHub."), `guiti e ${github}.`)
  assert.equal(cleanForSpeech("Hugging Face"), "râguim feice")
  assert.equal(cleanForSpeech("Python"), "páitom")
  assert.equal(cleanForSpeech("PyTorch"), "paitórti")
  assert.equal(cleanForSpeech("model"), "mó dêl")
  assert.equal(cleanForSpeech("venv, whisper.cpp ou llama.cpp."), "venvi, whisper cê pê pê ou llama cê pê pê.")
  assert.equal(cleanForSpeech("arquivo.cpp"), "arquivo cê pê pê")
  assert.equal(cleanForSpeech("CPP e C++."), "cê pê pê e cê mais mais.")
  assert.equal(cleanForSpeech("tokenizer"), "toquenáizer")
  assert.equal(cleanForSpeech("toolkit"), "tôlquite")
  assert.equal(cleanForSpeech("typecheck e Typecheck."), "táipe tchék e táipe tchék.")
  assert.equal(cleanForSpeech("setup e Setup."), "sé tâp e sé tâp.")
  assert.equal(cleanForSpeech("commit e Commit."), "co mit e co mit.")
  assert.equal(cleanForSpeech("SHA e sha."), "chá e chá.")
  assert.equal(cleanForSpeech("SHA-256"), "chá duzentos e cinquenta e seis")
  assert.equal(cleanForSpeech("`SHA-256`"), "chá duzentos e cinquenta e seis")
  assert.equal(cleanForSpeech("sha-512"), "chá quinhentos e doze")
  assert.equal(
    cleanForSpeech("Node.js com .venv, PyTorch, model, codec, tokenizer e CMake + C++ compiler."),
    "nôde com venvi, paitórti, mó dêl, códec, toquenáizer e cê mêique mais cê mais mais compiler.",
  )
  assert.equal(cleanForSpeech("PyTorch/MLX."), "paitórti ême éle chiz.")
})

test("full slash dates keep contextual readings inside inline code", () => {
  for (const [input, expected] of [
    ["10/12/2026", "dez de dezembro de dois mil e vinte e seis"],
    ["1/2/2026", "primeiro de fevereiro de dois mil e vinte e seis"],
    ["31/01/2027", "trinta e um de janeiro de dois mil e vinte e sete"],
  ]) {
    assert.equal(stripMarkdown(`\`${input}\``), input)
    assert.equal(cleanForSpeech(input), expected)
    assert.equal(cleanForSpeech(`\`${input}\``), expected)
    assert.equal(cleanForSpeech(`Em \`${input}\`, está pronto.`), `Em ${expected}, está pronto.`)
    assert.equal(cleanForSpeech(`\`Em ${input}\` está pronto.`), `Em ${expected} está pronto.`)
  }
  // Non-date slashes still use path extraction, rather than date protection.
  assert.equal(stripMarkdown("`abc/def`"), "abc/def")
  assert.equal(stripMarkdown("`10/12/2026extra`"), "10/12/2026extra")
  assert.equal(cleanForSpeech("`abc/def`"), "abc def")
})

test("SHA numeric patterns have no extra inline separator pause", () => {
  for (const [input, expected] of [
    ["SHA-256", "chá duzentos e cinquenta e seis"],
    ["sha-512", "chá quinhentos e doze"],
    ["Sha-256", "chá duzentos e cinquenta e seis"],
  ]) {
    assert.equal(cleanForSpeech(input), expected)
    assert.equal(cleanForSpeech(`\`${input}\``), expected)
    assert.equal(cleanForSpeech(`\`${input}\` está pronto.`), `${expected} está pronto.`)
  }
  assert.equal(stripMarkdown("`SHA-abc`"), "SHA-abc")
  assert.equal(stripMarkdown("`SHA-256extra`"), "SHA-256extra")
})

test("cpp extensions use Portuguese spelling without artificial pauses", () => {
  for (const input of ["arquivo.cpp", "arquivo.CPP", "arquivo.CpP"]) {
    const expected = "arquivo cê pê pê"
    assert.equal(cleanForSpeech(input), expected)
    assert.equal(cleanForSpeech(`\`${input}\``), expected)
    assert.equal(cleanForSpeech(`${input} está pronto.`), `${expected} está pronto.`)
    assert.equal(cleanForSpeech(`\`${input}\` está pronto.`), `${expected} está pronto.`)
    assert.equal(cleanForSpeech(`\`${input} está pronto\`.`), `${expected} está pronto.`)
    assert.equal(cleanForSpeech(`\`${input}\`, depois.`), `${expected}, depois.`)
    assert.equal(cleanForSpeech(`\`${input}\`.`), `${expected}.`)
  }
  assert.equal(cleanForSpeech("`arquivo.cpp` **está pronto**."), "arquivo cê pê pê está pronto.")
  assert.equal(stripMarkdown("`arquivo.cppx`"), "arquivo.cppx")
})

test("marked spellings survive standalone extensions and path extraction", () => {
  for (const [input, expected] of [
    [".cpp", "cê pê pê"],
    [".CPP", "cê pê pê"],
    ["src/arquivo.cpp", "sórs arquivo cê pê pê"],
    ["src/arquivo.CPP", "sórs arquivo cê pê pê"],
    ["src\\arquivo.cpp", "sórs arquivo cê pê pê"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
    assert.equal(cleanForSpeech(`A extensão \`${input}\` está pronta.`), `A extensão ${expected} está pronta.`)
    assert.equal(cleanForSpeech(expected), expected)
  }
  for (const input of ["meucpp", "çcpp", "cppé"]) {
    assert.doesNotMatch(cleanForSpeech(input), /cê pê/)
  }
  assert.equal(cleanForSpeech("cppx"), "cê pê pê chiz")
  assert.equal(cleanForSpeech("cpp"), "cê pê pê")
  assert.equal(cleanForSpeech("`.cpp`", "auto"), ".cpp")
})

test("abbreviations are spoken as words, inline and in plain text", () => {
  assert.equal(cleanForSpeech("ex. de uso"), "exemplo de uso")
  assert.equal(cleanForSpeech("Obs.: veja o ex. 2"), "observação: veja o exemplo dois")
  assert.equal(cleanForSpeech("p.ex. isso"), "por exemplo isso")
  assert.equal(cleanForSpeech("aprox. 10 itens"), "aproximadamente dez itens")
  assert.equal(cleanForSpeech("pág. 3 e págs. 10–12"), "página três e páginas dez a doze")
  assert.equal(cleanForSpeech("Dr. Silva e Dra. Ana"), "doutor Silva e doutora Ana")
  assert.equal(cleanForSpeech("nº 5"), "número cinco")
  assert.equal(cleanForSpeech("fig. 2 e tab. 1"), "figura dois e tabela um")
  assert.equal(cleanForSpeech("qtd. 10 e vlr. 20"), "quantidade dez e valor vinte")
  assert.equal(cleanForSpeech("`ex.`"), "exemplo")
  assert.equal(cleanForSpeech("`obs.`"), "observação")
  assert.equal(cleanForSpeech("`p.ex.`"), "por exemplo")
  assert.equal(cleanForSpeech("`etc.`"), "etcétera")
  assert.equal(cleanForSpeech("`Av.`"), "avenida")
})

test("published setup reply drops the commit hash without changing existing pronunciations", () => {
  const text = "**Integrado e publicado**, no commit `9a29792`.\n\nAgora o setup baixa o Whisper pronto, verifica o SHA-256 e testa a GPU antes de ativá-lo. **Não compila nem exige CUDA Toolkit.** Também mostra porcentagem, tamanho e velocidade dos downloads."
  assert.equal(
    cleanForSpeech(text),
    "Integrado e publicado, no co mit.\n\nAgora o sé tâp baixa o Whisper pronto, verifica o chá duzentos e cinquenta e seis e testa a gêpeú antes de ativá-lo. Não compila nem exige CUDA tôlquite. Também mostra porcentagem, tamanho e velocidade dos downloads.",
  )
  const chunks = splitForSpeech(text)
  for (const chunk of chunks) assert.equal(cleanForSpeech(chunk), chunk)
})

test("Portuguese corrections require an explicitly Portuguese language", () => {
  const text = "Node e Node.js, setup, commit, SHA-256 e o hash `9a29792`."
  const expected = "nôde e nôde, sé tâp, co mit, chá duzentos e cinquenta e seis e o hash."
  for (const language of ["pt", "pt-BR", "pt-PT", "PT", "PT-br", "pt_BR", " pt "]) {
    assert.equal(cleanForSpeech(text, language), expected, language)
    assert.deepEqual(splitForSpeech(text, 320, language), [expected], language)
  }
})

test("Apple nomenclature reaches the speech pipeline without undefined", () => {
  assert.equal(cleanForSpeech("Rosetta 2 no M1"), "rozêta dois no ême um")
  assert.equal(cleanForSpeech("O MacBook usa Apple Silicon, macOS e SwiftUI."), "O méqui búqui usa épou sílicom, méqui ôés e suífti iu ái.")
  assert.equal(cleanForSpeech("A IA respondeu."), "A í á respondeu.")
  assert.doesNotMatch(cleanForSpeech("IA, ID e iOS"), /undefined/)
})

test("other languages never receive manual Portuguese pronunciation or preprocessing", () => {
  const samples = [
    "Node Node.js setup commit typecheck git GitHub Python PyTorch Hugging Face model tokenizer toolkit CUDA C++ venv cpp",
    "SHA-256 ARM64 AArch64 RISC-V x86_64 `9a29792`",
    "`1234567` and `abcdefa`",
    "3 GB, 2 min, v1.2.3, src/tts.ts, a!=b, CPU GPU MLX",
  ]
  for (const language of ["en", "en-US", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur", "auto", "", "AUTO"]) {
    for (const text of samples) {
      const expected = normalizeForSpeech(stripMarkdown(text), language).trim()
      assert.equal(cleanForSpeech(text, language), expected, `${language}: ${text}`)
      assert.deepEqual(splitForSpeech(text, 1000, language), [expected], `${language}: plan ${text}`)
    }
  }
})

test("auto preserves numbers and identifiers for language detection without Portuguese fallback", () => {
  const text = "**Node.js** and 256 and 3 GB."
  const expected = "Node.js and 256 and 3 GB."
  for (const language of ["auto", "", "AUTO"]) {
    assert.equal(cleanForSpeech(text, language), expected)
    assert.equal(normalizeForSpeech("Node.js SHA-256 ARM64 256", language), "Node.js SHA-256 ARM64 256")
  }
  assert.equal(cleanForSpeech("Before.\n\n```sh\necho hello\n```\n\nAfter.", "auto"), "Before.\n\nAfter.")
})
