import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const [tts, pronunciations, source] = await Promise.all(["src/tts.ts", "src/speech/pronunciations.ts", "src/speech/source.ts"].map(async (entry) => {
  const bundled = await build({ entryPoints: [entry], bundle: true, platform: "node", format: "esm", write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`)
}))
const { cleanForSpeech, splitForSpeech, stripMarkdown, normalizeForSpeech } = tts
const { buildSpeechEngine, rewriteUncuratedSource } = pronunciations
const { classifySpeechSource } = source
const pack = JSON.parse(readFileSync(new URL("../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

function both(input, expected) {
  for (const text of [input, `\`${input}\``]) {
    assert.equal(cleanForSpeech(text), expected, text)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "), text)
  }
}

test("full network reply shares prose and inline rules and preserves speech when chunked", () => {
  const input = readFileSync(new URL("./fixtures/network-commands-reply.md", import.meta.url), "utf8")
  const expected = readFileSync(new URL("./fixtures/network-commands-reply.speech.txt", import.meta.url), "utf8").trimEnd()
  for (const text of [input, input.replace(/`/g, "")]) {
    assert.equal(cleanForSpeech(text), expected)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "))
  }
  assert.equal(cleanForSpeech(expected), expected)
})

test("isolated delimited identifiers lose delimiters rather than becoming comparisons", () => {
  for (const [input, expected] of [
    ["<interface>", "interface"], ["<resource>", "resource"],
    ["<user_id>", "user id"], ["<device2>", "device dois"],
    ["Use <resource>, depois <interface>.", "Use resource, depois interface."],
  ]) both(input, expected)
})

test("comparison source survives Markdown extraction without swallowing adjacent operands", () => {
  for (const [input, expected] of [
    ["a<b>c", "a menor que bê maior que cê"],
    ["a<foo>b", "a menor que foo maior que bê"],
    ["a < b > c", "a menor que bê maior que cê"],
    ["a<2", "a menor que 2"], ["a>=2", "a maior ou igual a 2"],
    ["a=>2", "a=>2"], ["<<", "<<"], ["a >> z", "a >> zê"],
  ]) both(input, expected)
})

test("real HTML stays markup, including custom paired tags, attributes and void elements", () => {
  for (const [input, expected] of [
    ["Use <strong>texto</strong>.", "Use texto."],
    ["Use <widget>texto</widget>.", "Use texto."],
    ["Use <widget role=\"note\">texto</widget>.", "Use texto."],
    ["a<br>b", "ab"], ["Use <input>.", "Use."],
    ["<div>\ntexto\n</div>", ""], ["<!-- comentário -->", ""],
    ["<widget />", ""],
  ]) assert.equal(cleanForSpeech(input), expected, input)
})

test("option hyphens stay silent in every context without rewriting numeric signs", () => {
  for (const [input, expected] of [
    ["-br", "bê érre"], ["-s", "ésse"], ["-x", "chiz"],
    ["-q", "quê"], ["-Z", "zê"],
    ["--help", "help"],
    ["--dry-run", "dry run"],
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
    ["--check-xyz", "tchék xyz"],
    ["--xyz_check", "xyz tchék"],
  ]) both(input, expected)
  for (const token of ["help", "dry", "xyz", "fr", "html", "sql", "cpp", "rsrs", "check", "CHECK", "BR", "br", "GPU", "eth0", "job42", "m2", "parse2JSON"]) {
    both(`-${token}`, cleanForSpeech(token))
    both(`--${token}`, cleanForSpeech(token))
  }
})

test("option classification only removes separators and preserves alphabetic source and case", () => {
  const identity = (token) => token
  // Assert this stage directly: later dictionary/acronym rules must not mask
  // an accidental spelling or case conversion performed by the prefix rule.
  for (const word of ["check", "CHECK", "Check", "help", "HELP", "html", "sql", "cpp", "rsrs", "xyz", "XYZ", "BR", "br", "parseJSON"]) {
    for (const prefix of ["-", "--"]) {
      for (const [body, expectedBody] of [[word, word], [`${word}-help`, `${word} help`], [`${word}_help`, `${word} help`]]) {
        assert.equal(classifySpeechSource(`Use ${prefix}${body}.`, identity), `Use ${expectedBody}.`, `${prefix}${body}`)
      }
    }
  }
})

test("lowercase words never become spellings just because a hyphen prefix is present", () => {
  // Fixed expectations, independent from cleanForSpeech(word), also detect
  // regressions that would start spelling ordinary lowercase words globally.
  for (const word of ["help", "dry", "run", "xyz", "fr", "html", "sql", "cpp", "rsrs"]) {
    both(word, word)
    both(`-${word}`, word)
    both(`--${word}`, word)
    both(`--${word}-check`, `${word} tchék`)
  }
})

test("hyphen normalization preserves normal acronym, identifier and dictionary rules together", () => {
  for (const [input, expected] of [
    ["--GPU", pack.words.GPU],
    ["--eth0", "é tê agá zero"],
    ["--job42", "jota ó bê quatro dois"],
    ["--check-help", "tchék help"],
    ["--help_check", "help tchék"],
    ["--BR-br", "bê érre bê érre"],
    ["Use --check, depois --help.", "Use tchék, depois help."],
  ]) both(input, expected)
  const input = "Use `git diff --check`, depois `--help`. Preserve `html`, `--html` e `--dry-run`."
  const expected = "Use guiti díf tchék, depois help. Preserve html, html e dry run."
  assert.equal(cleanForSpeech(input), expected)
  assert.equal(splitForSpeech(input).join(" "), expected)
  assert.equal(cleanForSpeech(input.replace(/`/g, "")), expected)
})

test("hyphen classification does not capture arithmetic, paths or word-internal hyphens", () => {
  const identity = (token) => token
  for (const input of ["-2", "-1.5", "5 - 2", "10-20", "-2--1 GB", "a - b", "a--b", "foo-bar", "pré-processamento", "speedtest-cli", "src/--check.ts", "/var/--help", "https://example.org/--check", "|||", "|&"]) {
    assert.equal(classifySpeechSource(input, identity), input, input)
  }
  for (const [input, expected] of [
    ["src/--check.ts", "tchék"], ["/var/--help", "help"],
    ["https://example.org/--check", "tchék"],
    ["a - b", "a menos bê"],
  ]) both(input, expected)
})

test("word and identifier hyphens remain intact rather than becoming inline pauses", () => {
  for (const [input, expected] of [
    ["pré-processamento", "pré-processamento"], ["speedtest-cli", "speedtest-cli"],
    ["foo-bar", "foo-bar"], ["CPU-ID", "cêpeú-í dê"],
    ["SHA-256", "chá duzentos e cinquenta e seis"], ["C++", "cê mais mais"],
  ]) both(input, expected)
  assert.equal(stripMarkdown("`speedtest-cli` e `src/eth0.ts`"), "speedtest-cli e src/eth0.ts")
})

test("mixed identifiers without word-shaped letter runs keep spelling letters and individual digits", () => {
  for (const [input, expected] of [
    ["eth0", "é tê agá zero"], ["enp3s0", "é êne pê três ésse zero"],
    ["r2d2", "érre dois dê dois"], ["job42", "jota ó bê quatro dois"],
    ["abc12", "á bê cê um dois"], ["1080p", "um zero oito zero pê"],
    ["2fa", "dois éfe á"], ["x86_64", "chiz oito seis seis quatro"],
    ["parse2JSON", "parse dois djêisôn"],
    ["enp3s0.", "é êne pê três ésse zero."],
  ]) both(input, expected)
})

test("Portuguese word shapes prevent generic mixed-identifier spelling without a vocabulary", () => {
  for (const [input, expected] of [
    ["device2", "device dois"], ["device42", "device quarenta e dois"],
    ["casa2", "casa dois"], ["porta3", "porta três"],
    ["ação2", "ação dois"], ["português2", "português dois"],
    ["--device2", "device dois"], ["<device2>", "device dois"],
  ]) both(input, expected)
})

test("native numeric structures and existing unit and path rules take precedence over identifiers", () => {
  for (const [input, expected] of [
    ["10h30min15sec", "dez horas, trinta minutos e quinze segundos"],
    ["10h", "dez horas"], ["500ms", "quinhentos milissegundos"],
    ["5kg", "cinco quilogramas"], ["v1.2.3", "versão um ponto dois ponto três"],
    ["1990s", "1990s"], ["192.168.0.1", "192.168.0.1"],
    ["10/12/2026", "dez de dezembro de dois mil e vinte e seis"],
    ["3/4", "três quartos"], ["2GB/min", "dois gigabytes por minuto"],
    ["src/eth0.ts", "eth0"], ["https://example.org/enp3s0", "enp3s0"],
    ["/v1/users", "versão um users"], ["/var/2GB", "dois gigabytes"],
  ]) both(input, expected)
  assert.equal(cleanForSpeech("Publicado: 9a29792."), "Publicado.")
  assert.equal(cleanForSpeech("`9a29792`"), "")
})

test("literal identifier rules do not restore automatic lowercase word spelling", () => {
  both("fr html sql cpp rsrs", "fr html sql cpp rsrs")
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
  const engine = buildSpeechEngine({ ...pack, words: { gpu9: "especial", BR: "bê érre", "-xy": "opção especial" }, patterns: [] })
  assert.equal(rewriteUncuratedSource("gpu9 gpu8", engine, /[A-Za-z]+\d+/g, () => "literal"), "gpu9 literal")
  assert.equal(rewriteUncuratedSource("-xy -BR", engine, /-[A-Za-z]+/g, () => "literal"), "-xy literal")
  const patternEngine = buildSpeechEngine({ ...pack, words: {}, patterns: [{ source: "<item>", spoken: "elemento", phase: "after" }] })
  assert.equal(rewriteUncuratedSource("<item> <outro>", patternEngine, /<\w+>/g, () => "literal"), "<item> literal")
  const partialPattern = buildSpeechEngine({ ...pack, words: {}, patterns: [{ source: "(?<=\\d)cores\\b", spoken: "córs", phase: "before" }] })
  assert.equal(rewriteUncuratedSource("2cores job42", partialPattern, /[A-Za-z0-9]+/g, () => "literal"), "2cores literal")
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
    assert.equal(cleanForSpeech("device2 ação2", language), "device dois ação dois", language)
  }
})
