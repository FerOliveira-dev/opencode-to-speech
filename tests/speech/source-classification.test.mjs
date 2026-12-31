import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const [tts, pronunciations, source] = await Promise.all(["src/reading/synthesis.ts", "src/speech/pronunciations.ts", "src/speech/source.ts"].map((entry) => importBuild({ entryPoints: [entry] })))
const { cleanForSpeech, splitForSpeech, stripMarkdown, normalizeForSpeech } = tts
const { buildSpeechEngine, rewriteUncuratedSource } = pronunciations
const { classifySpeechSource } = source
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

function both(input, expected) {
  for (const text of [input, `\`${input}\``]) {
    assert.equal(cleanForSpeech(text), expected, text)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "), text)
  }
}

test("full network reply shares prose and inline rules and preserves speech when chunked", () => {
  const input = readFileSync(new URL("../fixtures/network-commands-reply.md", import.meta.url), "utf8")
  const expected = readFileSync(new URL("../fixtures/network-commands-reply.speech.txt", import.meta.url), "utf8").trimEnd()
  for (const text of [input, input.replace(/`/g, "")]) {
    assert.equal(cleanForSpeech(text), expected)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "))
  }
  assert.equal(cleanForSpeech(expected), expected)
})

test("isolated delimited identifiers lose delimiters rather than becoming comparisons", () => {
  for (const [input, expected] of [
    ["<interface>", "interface"], ["<resource>", "resource"],
    ["<user_id>", "user í dê"], ["<device2>", `${pack.words.device} dois`],
    ["Use <resource>, depois <interface>.", "Use resource, depois interface."],
  ]) both(input, expected)
})

test("comparison source survives Markdown extraction without swallowing adjacent operands", () => {
  for (const [input, expected] of [
    ["a<b>c", "a menor que bê maior que cê"],
    ["a<foo>b", "a menor que foo maior que bê"],
    ["a < b > c", "a menor que bê maior que cê"],
    ["a<2", "a menor que dois"], ["a>=2", "a maior ou igual a dois"],
    ["a=>2", "a=>2"], ["<<", "<<"], ["a >> z", "a >> zê"],
  ]) both(input, expected)
})

test("real HTML stays markup, including custom paired tags, attributes and void elements", () => {
  for (const [input, expected] of [
    ["Use <strong>texto</strong>.", "Use texto."],
    ["Use <widget>texto</widget>.", "Use texto."],
    ["Use <widget role=\"note\">texto</widget>.", "Use texto."],
    ["a<br>b", "á bê"], ["Use <input>.", "Use."],
    ["<div>\ntexto\n</div>", ""], ["<!-- comentário -->", ""],
    ["<widget />", ""],
  ]) assert.equal(cleanForSpeech(input), expected, input)
})

test("option hyphens stay silent in every context without rewriting numeric signs", () => {
  for (const [input, expected] of [
    ["-br", "bê érre"], ["-s", "ésse"], ["-x", "chiz"],
    ["-q", "quê"], ["-Z", "zê"],
    ["--help", "help"],
    ["--dry-run", "dê érre ípsolôn run"],
    ["Use -br.", "Use bê érre."],
    ["-2", "menos dois"], ["-1.5", "menos um vírgula cinco"],
    ["5 - 2", "cinco menos dois"], ["10-20", "dez a vinte"],
    ["-2--1 GB", "menos dois a menos um gigabyte"],
  ]) both(input, expected)
})

test("hyphen prefixes leave known and unknown words to the normal pronunciation rules", () => {
  for (const [input, expected] of [
    ["check", "tchék"], ["-check", "tchék"],
    ["--check", "tchék"], ["--CHECK", "tchék"],
    ["git diff --check", "guiti díf tchék"],
    ["--typecheck", "táipe tchék"],
    ["--check-xyz", "tchék chiz ípsolôn zê"],
    ["--xyz_check", "chiz ípsolôn zê tchék"],
  ]) both(input, expected)
  for (const token of ["help", "dry", "xyz", "fr", "html", "sql", "cpp", "rsrs", "check", "CHECK", "BR", "br", "GPU", "eth0", "job42", "m2", "parse2JSON"]) {
    both(`-${token}`, cleanForSpeech(token))
    both(`--${token}`, cleanForSpeech(token))
  }
})

test("option classification decides the body's lexical reading in the classifier", () => {
  const identity = (token) => token
  // The prefix rule removes separators; the body takes the one letter/acronym
  // decision, so the reading is canonical here and no later pass re-spells
  // it. Configured readings (check) and word-shaped runs (help, run) stay;
  // short or vowel-less nonwords (BR, br) take their letter names, exactly
  // as the same bare token reads on its own.
  const spoken = (word) => word === "BR" || word === "br" ? "bê érre" : word
  for (const word of ["check", "CHECK", "Check", "help", "HELP", "run", "BR", "br", "parseJSON"]) {
    for (const prefix of ["-", "--"]) {
      for (const [body, expectedBody] of [[word, spoken(word)], [`${word}-help`, `${spoken(word)} help`], [`${word}_help`, `${spoken(word)} help`]]) {
        const canonical = expectedBody.replace("parseJSON", "parse JSON")
        assert.equal(classifySpeechSource(`Use ${prefix}${body}.`, identity), `Use ${canonical}.`, `${prefix}${body}`)
      }
    }
  }
})

test("lowercase words follow the shape rule, not a hyphen exception", () => {
  // Words with Portuguese shape stay words; short or vowel-less fragments are
  // read by letters, with or without a hyphen prefix.
  for (const word of ["help", "run"]) {
    both(word, word)
    both(`-${word}`, word)
    both(`--${word}`, word)
    both(`--${word}-check`, `${word} tchék`)
  }
  for (const [word, spoken] of [["dry", "dê érre ípsolôn"], ["xyz", "chiz ípsolôn zê"], ["rsrs", "érre ésse érre ésse"]]) {
    both(word, spoken)
    both(`-${word}`, spoken)
    both(`--${word}`, spoken)
    both(`--${word}-check`, `${spoken} tchék`)
  }
})

test("hyphen normalization preserves normal acronym, identifier and dictionary rules together", () => {
  for (const [input, expected] of [
    ["--GPU", pack.words.GPU],
    ["--eth0", "é tê agá zero"],
    ["--job42", "jota ó bê quarenta e dois"],
    ["--check-help", "tchék help"],
    ["--help_check", "help tchék"],
    ["--BR-br", "bê érre bê érre"],
    ["Use --check, depois --help.", "Use tchék, depois help."],
  ]) both(input, expected)
  const input = "Use `git diff --check`, depois `--help`. Preserve `html`, `--html` e `--dry-run`."
  const expected = "Use guiti díf tchék, depois help. Preserve agá tê ême éle, agá tê ême éle e dê érre ípsolôn run."
  assert.equal(cleanForSpeech(input), expected)
  assert.equal(splitForSpeech(input).join(" "), expected)
  assert.equal(cleanForSpeech(input.replace(/`/g, "")), expected)
})

test("the central classifier reads operators and hyphens but renders paths", () => {
  const identity = (token) => token
  // Numbers, ranges and ordinary hyphens of compounds stay intact.
  for (const input of ["-2", "-1.5", "10-20", "-2--1 GB", "foo-bar", "pré-processamento", "|||", "|&"]) {
    assert.equal(classifySpeechSource(input, identity), input, input)
  }
  // Spaced operators are read with the pack tables, and a lone letter takes
  // its letter name: the classifier produces the canonical reading, and no
  // later pass re-identifies it.
  assert.equal(classifySpeechSource("5 - 2", identity), "5 menos 2")
  assert.equal(classifySpeechSource("a - b", identity), "a menos bê")
  assert.equal(classifySpeechSource("a--b", identity), "a--bê")
  for (const [input, expected] of [
    ["src/--check.ts", "sórs tchék"], ["/var/--help", "var help"],
    ["https://example.org/--check", `${pack.words.example} ponto org tchék`],
    ["a - b", "a menos bê"],
  ]) both(input, expected)
})

test("word and identifier hyphens remain intact rather than becoming inline pauses", () => {
  for (const [input, expected] of [
    ["pré-processamento", "pré-processamento"], ["speedtest-cli", "speedtest-cli"],
    ["foo-bar", "foo-bar"], ["CPU-ID", "cêpeú í dê"],
    ["SHA-256", "chá duzentos e cinquenta e seis"], ["C++", "cê mais mais"],
  ]) both(input, expected)
  assert.equal(stripMarkdown("`speedtest-cli` e `src/eth0.ts`"), "speedtest-cli e src/eth0.ts")
})

test("mixed identifiers spell non-words but normalize each complete numeric run", () => {
  for (const [input, expected] of [
    ["eth0", "é tê agá zero"], ["enp3s0", "é êne pê três ésse zero"],
    ["r2d2", "érre dois dê dois"], ["job42", "jota ó bê quarenta e dois"],
    ["abc12", "á bê cê doze"], ["1080p", "mil e oitenta pê"],
    ["2fa", "dois fa"], ["x86_64", "chiz oitenta e seis sessenta e quatro"],
    ["parse2JSON", "parse dois djêisôn"],
    ["enp3s0.", "é êne pê três ésse zero."],
  ]) both(input, expected)
})

test("Portuguese word shapes prevent generic mixed-identifier spelling without a vocabulary", () => {
  for (const [input, expected] of [
    ["device2", `${pack.words.device} dois`], ["device42", `${pack.words.device} quarenta e dois`],
    ["casa2", "casa dois"], ["porta3", "porta três"],
    ["ação2", "ação dois"], ["português2", "português dois"],
    ["--device2", `${pack.words.device} dois`], ["<device2>", `${pack.words.device} dois`],
  ]) both(input, expected)
})

test("native numeric structures and existing unit and path rules take precedence over identifiers", () => {
  for (const [input, expected] of [
    ["10h30min15sec", "dez horas, trinta minutos e quinze segundos"],
    ["10h", "dez horas"], ["500ms", "quinhentos milissegundos"],
    ["5kg", "cinco quilogramas"], ["v1.2.3", "versão um ponto dois ponto três"],
    ["1990s", "mil novecentos e noventa"], ["192.168.0.1", "cento e noventa e dois ponto cento e sessenta e oito ponto zero ponto um"],
    ["10/12/2026", "dez de dezembro de dois mil e vinte e seis"],
    ["3/4", "três quartos"], ["2GB/min", "dois gigabytes por minuto"],
    ["src/eth0.ts", "sórs é tê agá zero"], ["https://example.org/enp3s0", `${pack.words.example} ponto org é êne pê três ésse zero`],
    ["/v1/users", "versão um users"], ["/var/2GB", "var dois gigabytes"],
  ]) both(input, expected)
  assert.equal(cleanForSpeech("Publicado: 9a29792."), "Publicado.")
  assert.equal(cleanForSpeech("`9a29792`"), "")
})

test("IPv4 endpoints announce every octet and the configured port label", () => {
  const endpoint = (address, port) => `${address.split(".").map((part) => normalizeForSpeech(part)).join(" ponto ")} porta ${normalizeForSpeech(port)}`
  for (const [input, address, port] of [
    ["100.127.226.127:3306", "100.127.226.127", "3306"],
    ["192.168.0.1:80", "192.168.0.1", "80"],
    ["10.0.0.1:22", "10.0.0.1", "22"],
  ]) {
    both(input, endpoint(address, port))
    assert.equal(cleanForSpeech(`Conecte em ${input} agora.`), `Conecte em ${endpoint(address, port)} agora.`, input)
  }
  both("http://100.127.226.127:3306/banco", `${endpoint("100.127.226.127", "3306")} banco`)
  both("https://example.com:8080/api", `${pack.words.example} ponto com porta ${normalizeForSpeech("8080")} api`)
})

test("literal identifier rules do not restore automatic lowercase word spelling", () => {
  both("fr html sql cpp rsrs", "éfe érre agá tê ême éle ésse quê éle cê pê pê érre ésse érre ésse")
  both("PT pt BR br", "pê tê pê tê bê érre bê érre")
  assert.equal(cleanForSpeech("`A, E, B, C`"), "á, é, bê, cê")
  both("a < b", "a menor que bê")
})

test("single vertical bars use the dictionary while operator runs stay whole", () => {
  assert.equal(pack.operators["|"], undefined)
  assert.equal(pack.symbols["|"], "barra vertical")
  assert.equal(pack.symbols["-"], "hífen")
  for (const [input, expected] of [
    ["a | b", "a barra vertical bê"], ["a|b", "a barra vertical bê"],
    ["a || b", "a ou bê"], ["a|||b", "a|||bê"],
  ]) both(input, expected)
})

test("explicit whole-source pronunciations win over structural matches, not inner letter entries", () => {
  const engine = buildSpeechEngine({ ...pack, words: { gpu9: "especial", BR: "bê érre", "-xy": "opção especial" } })
  assert.equal(rewriteUncuratedSource("gpu9 gpu8", engine, /[A-Za-z]+\d+/g, () => "literal"), "gpu9 literal")
  assert.equal(rewriteUncuratedSource("-xy -BR", engine, /-[A-Za-z]+/g, () => "literal"), "-xy literal")
})

test("shared source classification does not inject Portuguese into other locales or auto", () => {
  const input = "Use `eth0`, `-br`, `speedtest-cli`, `device2`, `ação2` e `<interface> | grep Speed`."
  for (const language of ["auto", "", "en-US", "en", "es", "fr", "de", "it"]) {
    assert.equal(cleanForSpeech(input, language), normalizeForSpeech(stripMarkdown(input, language), language).trim(), language)
    assert.equal(classifySpeechSource("device2 ação2 eth0", (token) => token, language), "device2 ação2 eth0", language)
    assert.doesNotMatch(cleanForSpeech(input, language), /hífen|barra vertical|menor que|é tê agá zero/)
  }
})

test("Portuguese locales use their registered word-shape module", () => {
  for (const language of ["pt", "pt-BR", "pt-PT", "pt_BR", "PT-br", " pt-BR "]) {
    assert.equal(cleanForSpeech("device2 ação2", language), `${pack.words.device} dois ação dois`, language)
  }
})
