import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { expandSymbols, expandUnits, applySpeechRules, normalizeStandaloneNumbers } = await importBuild({
  entryPoints: ["src/speech/index.ts"],
})
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const pronunciations = pack.words

/** One row per surviving manual rule: [name, input, expected]. */
const KEPT = [
  ["1 · operador diferente de", "a != b", "a diferente de bê"],
  ["1 · operador diferente de estrito", "a !== b", "a estritamente diferente de bê"],
  ["1 · menor ou igual", "a <= 2", "a menor ou igual a 2"],
  ["1 · maior ou igual", "a >= 2", "a maior ou igual a 2"],
  ["28 · igualdade isolada", "x = 1", "chiz igual 1"],
  ["3 · snake_case vira espaço", "minha_variavel", "minha variavel"],
  ["11 · HTTPS soletrado", "HTTPS", "agá tê tê pê ésse"],
  ["11 · HTTP soletrado", "HTTP", "agá tê tê pê"],
  ["8 · termo do domínio main", "main", "mêin"],
  ["8 · venv pronunciado venvi", "venv", "venvi"],
  ["8 · qualquer extensão .cpp pronuncia letras", "arquivo.cpp", "arquivo cê pê pê"],
  ["8 · CPP isolado usa a soletração automática", "CPP", "cê pê pê"],
  ["8 · C++ pronuncia cê mais mais", "C++", "cê mais mais"],
  ["8 · termo do domínio internal", "internal", "intârnal"],
  ["8 · termo do domínio Contestation", "Contestation", "contêsteichan"],
  ["8 · termo do domínio PHPStan", "PHPStan", "pê agá pê stén"],
  ["6 · pronúncia GPU", "GPU", "gêpeú"],
  ["6 · pronúncia RPC", "RPC", "érrepêcê"],
  ["6 · pronúncia IDs antes de ID", "IDs", "í dês"],
  ["6 · várias siglas exatas na mesma frase", "ID, GPU e PR", "í dê, gêpeú e pê érre"],
  ["6 · src lido como source", "src", "sórs"],
  ["31 · termo de dev deploy", "deploy", "diplói"],
  ["31 · termo de dev build", "build", pronunciations.build],
  ["31 · termo de dev docker", "Docker", "dóquer"],
  ["31 · termo de dev com maiúscula", "Deploy", "diplói"],
  ["34 · sigla isolada", "RPC", "érrepêcê"],
  ["33 · whitelist não soletra", "PENDING", "pendim"],
  ["33 · GET usa pronúncia própria", "GET", "guét"],
  ["33 · CUDA pronunciado como palavra", "CUDA", "CUDA"],
  ["33 · hexadecimal não é sigla", "DEADBE", "DEADBE"],
  ["41 · IA é soletrada, nunca undefined", "IA", "í á"],
]

for (const [name, input, expected] of KEPT) {
  test(`regra ${name}`, () => {
    assert.equal(applySpeechRules(expandSymbols(input)), expected)
  })
}

test("dictionary operators handle adjacent operands and preserve unknown compounds", () => {
  for (const [operator, spoken] of [
    ["<", "menor que"], [">", "maior que"],
    ["<=", "menor ou igual a"], [">=", "maior ou igual a"],
    ["≤", "menor ou igual a"], ["≥", "maior ou igual a"], ["≠", "diferente de"],
    ["=", "igual"], ["==", "igual a"], ["===", "estritamente igual a"],
    ["!=", "diferente de"], ["!==", "estritamente diferente de"],
  ]) {
    assert.equal(applySpeechRules(`a${operator}2`), `a ${spoken} 2`, operator)
    assert.equal(applySpeechRules(`a ${operator} 2`), `a ${spoken} 2`, operator)
  }
  assert.equal(applySpeechRules("x=1"), "chiz igual 1")
  // Unknown compounds stay source; a URL is not one — the canonical
  // classifier decides it (see the path cases below).
  for (const text of ["a=>2", "a====2", "a<>2", "<<", ">>"]) {
    assert.equal(applySpeechRules(text), text, text)
  }
  assert.equal(applySpeechRules("a + 2 && a / 2 || a - 2"), "a mais 2 e a dividido por 2 ou a menos 2")
  assert.equal(applySpeechRules("a * 2"), "a vezes 2")
  // The slash is a path separator: `a/b` takes the classifier's canonical
  // directory reading — the same reading the pipeline gives. A glued `+` is
  // the mathematical sign and is read (`a+b` -> "a mais bê"); the other
  // unknown compounds (no separator) stay source.
  assert.equal(applySpeechRules("a+b a/b a&&b a||b pré-processamento"), "a mais bê a bê a&&bê a||bê pré-processamento")
})

test("regra 4 · duração com singular e plural", () => {
  assert.equal(expandUnits("1 s"), "1 segundo")
  assert.equal(expandUnits("2 s"), "2 segundos")
  assert.equal(expandUnits("500 ms"), "500 milissegundos")
  assert.equal(expandUnits("3 min"), "3 minutos")
})

test("regra 4 · faixa de duração com vírgula decimal", () => {
  assert.equal(expandUnits("0,50–0,94 s"), "0,50 a 0,94 segundos")
})

test("regra 20 · unidades de armazenamento", () => {
  assert.equal(expandUnits("1 GB"), "1 gigabyte")
  assert.equal(expandUnits("512 GB"), "512 gigabytes")
  assert.equal(expandUnits("10 MB/s"), "10 megabytes por segundo")
  assert.equal(expandUnits("1 TB"), "1 terabyte")
  assert.equal(expandUnits("64 Kb/s"), "64 kilobits por segundo")
  assert.equal(expandUnits("100 Mbps"), "100 megabits por segundo")
  assert.equal(expandUnits("Mbps"), "megabits por segundo")
  assert.equal(expandUnits("1 Gbps"), "1 gigabit por segundo")
  assert.equal(expandUnits("8 MBps"), "8 megabytes por segundo")
  assert.equal(expandUnits("12 Mbit/s"), "12 megabits por segundo")
  assert.equal(expandUnits("Kb"), "kilobit")
  assert.equal(expandUnits("MB"), "megabyte")
  assert.equal(expandUnits("TiB"), "tebibyte")
})

test("unit lists accept commas without confusing them with decimal separators", () => {
  const cases = [
    ["GB,MB;TB", "gigabyte,megabyte;terabyte"],
    ["32 GB,16 MB", "32 gigabytes,16 megabytes"],
    ["1,5 GB,2,5 MB", "1,5 gigabytes,2,5 megabytes"],
    ["100 Mbps,8 MBps", "100 megabits por segundo,8 megabytes por segundo"],
    ["Mbps,Gbps", "megabits por segundo,gigabits por segundo"],
    ["1 min,2 s", "1 minuto,2 segundos"],
    ["100 km/h,2 m/s", "100 quilômetros por hora,2 metros por segundo"],
  ]
  for (const [input, expected] of cases) assert.equal(expandUnits(input), expected, input)
  assert.equal(expandUnits("préMB MBé pré2GB 2GBé arquivo.MB"), "préMB MBé pré2GB 2GBé arquivo.MB")
  assert.equal(expandUnits("1990s"), "1990")
})

test("quantities consume full grouped numbers and complete rate suffixes", () => {
  const cases = [
    ["1.000 GB", "1000 gigabytes"],
    ["1.234,5 MB", "1234,5 megabytes"],
    ["1.000.000 GB", "1000000 gigabytes"],
    ["1.000,0 GB", "1000,0 gigabytes"],
    ["1.000 Mbps", "1000 megabits por segundo"],
    ["1.234,5 Mbps", "1234,5 megabits por segundo"],
    ["-1.000 GB", "-1000 gigabytes"],
    ["1.5 GB", "1,5 gigabytes"],
    ["1.0 GB", "1,0 gigabyte"],
    ["1 GB/min", "1 gigabyte por minuto"],
    ["2 GB/min", "2 gigabytes por minuto"],
    ["2 MB/s,3 GB/s", "2 megabytes por segundo,3 gigabytes por segundo"],
    ["req/s,req/s", "requisições por segundo,requisições por segundo"],
    ["2 GB/unknown", "2 GB/unknown"],
  ]
  for (const [input, expected] of cases) assert.equal(expandUnits(input), expected, input)
})

test("rate list splitting leaves URLs and ordinary paths intact", () => {
  assert.equal(expandSymbols("MB/s,GB/s"), "MB/s,GB/s")
  assert.equal(expandSymbols("req/s,req/s"), "req/s,req/s")
  assert.equal(expandSymbols("src/min"), "src min")
  // A lone-letter path segment takes the one letter decision in the
  // classifier, so the helper and the pipeline read it the same way.
  assert.equal(expandSymbols("https://example.com/MB/s,GB/s"), "example ponto com MB ésse GB ésse")
  assert.equal(expandSymbols("https://example.com/a,b?q=x;y=2"), "example ponto com a bê")
})

test("numeric preparation distinguishes quantities from technical identifiers", () => {
  // A política numérica é a do pack selecionado — injetada explicitamente.
  const numbers = pack.numbers
  assert.equal(normalizeStandaloneNumbers("1.5 -1.5 1.000 1.234,5", numbers), "1,5 -1,5 1000 1234,5")
  for (const input of ["v1.2.3", "192.168.0.1", "192.168.100.100", "10.12.2026", "ID1.5", "1.5_ID", "src/1.5", "12:30.5"]) {
    assert.equal(normalizeStandaloneNumbers(input, numbers), input, input)
  }
  for (const input of ["10-20abc", "ID10-20A", "SHA-256"]) {
    assert.equal(expandUnits(input), input, input)
  }
  assert.equal(expandUnits("10-20GB"), "10 a 20 gigabytes")
  assert.equal(expandUnits("2 km/h_abc"), "2 quilômetros por hora abc")
  assert.equal(expandSymbols("km/h_abc"), "km/h abc")
  // The lone `h` segment is a letter decision in the classifier now, the same
  // reading the pipeline gives it (no late pass re-spells it).
  assert.equal(expandSymbols("src/km/h_abc"), "src cá ême agá abc")
})

test("regra 21 · versões", () => {
  assert.equal(expandUnits("v1.2.3"), "versão 1 ponto 2 ponto 3")
  assert.equal(expandUnits("versão v2"), "versão 2")
  assert.equal(expandUnits("v2.1"), "versão 2 ponto 1")
})

test("regra 6 · src em caminho de pasta", () => {
  assert.equal(applySpeechRules(expandSymbols("src/components")), "sórs components")
  assert.equal(applySpeechRules(expandSymbols("a pasta src e dist")), "a pasta sórs e dist")
})

test("regra 30 · espaço antes de pontuação", () => {
  assert.equal(applySpeechRules("Olá , mundo !"), "Olá, mundo!")
})

test("caminhos viram palavras, sem símbolo nenhum", () => {
  assert.equal(expandSymbols("tests/speech-rules.test.mjs"), "tests speech rules test")
  assert.equal(expandSymbols("src/tts.ts"), "src tê tê ésse")
  assert.equal(expandSymbols("~/Downloads/sample.wav"), "diretório pessoal Downloads sample")
  assert.equal(expandSymbols("./tools/voice-setup-cli/install.py"), "tools voice setup cli install")
  // A Windows drive letter is a lone uppercase letter: the one letter
  // decision reads it by its letter name, as the pipeline always did.
  assert.equal(expandSymbols("C:\\Users\\fernando\\main.ts"), "cê Users fernando main")
  assert.equal(expandSymbols("package-lock.json"), "package lock")
  assert.equal(expandSymbols("src/components"), "src components")
  assert.equal(expandSymbols("fix/manual-sync"), "fix manual sync")
  assert.equal(expandSymbols("tests/libra-clean.test.mjs:165"), "tests libra clean test, 165")
  assert.equal(expandSymbols("src/tts.ts:42:7"), "src tê tê ésse, 42, 7")
})

test("pontuação ao redor do caminho é preservada", () => {
  assert.equal(expandSymbols("Arquivos tts.ts, libra.ts e voice.ts."), "Arquivos tê tê ésse, libra e voice.")
  assert.equal(expandSymbols("(veja src/tts.ts)"), "(veja src tê tê ésse)")
})

test("URL mantém domínio e caminho inteiro", () => {
  assert.equal(expandSymbols("https://example.com/docs"), "example ponto com docs")
  assert.equal(expandSymbols("https://example.com"), "example ponto com")
})

test("multiplicadores ficam ativos por padrão e classes HTTP continuam opcionais", () => {
  assert.equal(expandUnits("2x"), "2 vezes")
  assert.equal(expandUnits("2x", { multiplier: false }), "2x")
  // The canonical classifier decision reads `2xx` as a mixed identifier
  // (`2` + letter names); the helper keeps digits as digits (its documented
  // word-level scope).
  assert.equal(applySpeechRules("2xx"), "2 chiz chiz")
  assert.equal(expandUnits("2x", { multiplier: true }), "2 vezes")
  // The opt-in status class is one canonical decision — after the curated
  // priority and before any decomposition — read with the ONE pack
  // vocabulary (digit name + configured letter name `X`), never a hardcoded
  // label: "dois chiz chiz", the reading the pipeline normalizes to.
  assert.equal(applySpeechRules("2xx", { httpStatus: true }), "dois chiz chiz")
  assert.equal(applySpeechRules("4xx", { httpStatus: true }), "quatro chiz chiz")
  // Not a status class shape: the identifier decomposition still applies.
  assert.equal(applySpeechRules("404xx", { httpStatus: true }), "404 chiz chiz")
})

test("normalização de número não é duplicada", () => {
  assert.equal(applySpeechRules("mil duzentos e trinta e quatro reais"), "mil duzentos e trinta e quatro reais")
  assert.equal(applySpeechRules("dez de dezembro de dois mil e vinte e seis"), "dez de dezembro de dois mil e vinte e seis")
})

test("Apple nomenclature · devices, chips and systems", () => {
  const cases = [
    ["Apple", "épou"],
    ["Mac", "méqui"],
    ["MacBook", "méqui búqui"],
    ["iMac", "ai méqui"],
    ["iPhone", "aifône"],
    ["iPad", "aipédi"],
    ["Apple Watch", "épou uótch"],
    ["Apple Silicon", "épou sílicom"],
    ["AirPods", "ér póds"],
    ["Vision Pro", "víjan pró"],
    // Digit runs stay digits in the helper's word-level scope; the pipeline
    // reads them as words only because it normalizes numbers afterwards.
    ["M1", "ême 1"],
    ["M2", "ême 2"],
    ["M3", "ême 3"],
    ["M4", "ême 4"],
    ["iOS", "ái óés"],
    ["iPadOS", "aipédi ôés"],
    ["macOS", "méqui ôés"],
    ["watchOS", "uótch ôés"],
    ["tvOS", "tivi ôés"],
    ["visionOS", "víjan ôés"],
    ["Darwin", "dárvin"],
    ["Rosetta", "rozêta"],
  ]
  for (const [input, expected] of cases) assert.equal(applySpeechRules(input), expected)
})

test("Apple nomenclature · developer tools", () => {
  const cases = [
    ["Swift", "suífti"],
    ["SwiftUI", "suífti iu ái"],
    ["Xcode", "équiz côud"],
    ["Objective-C", "obdjétivi cê"],
    ["App Store", "ép stór"],
    ["TestFlight", "téstiflait"],
  ]
  for (const [input, expected] of cases) assert.equal(applySpeechRules(input), expected)
})

test("pronunciation entries match every casing, including formerly exact-case entries", () => {
  const github = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8")).words.GitHub
  const cases = [
    ["CPU cpu Cpu cPu", "cêpeú cêpeú cêpeú cêpeú"],
    ["MAC Mac mac mAc", "méqui méqui méqui méqui"],
    ["CANCELLED cancelled Cancelled", "cânsseld cânsseld cânsseld"],
    ["PHPStan phpstan PHPSTAN", "pê agá pê stén pê agá pê stén pê agá pê stén"],
    ["GitHub github GITHUB", [github, github, github].join(" ")],
  ]
  for (const [input, expected] of cases) assert.equal(applySpeechRules(input), expected)
})

test("identity pronunciations and unknown words preserve their original casing", () => {
  const text = "RAM ram Ram CUDA cuda Cuda DE de De Fim Olá Mundo"
  assert.equal(applySpeechRules(text), "râm râm râm CUDA cuda Cuda dê é de De Fim Olá Mundo")
  // Camel case is the classifier's decision now — the same reading the
  // pipeline gives `cpuExtra` — and the uppercase compound splits its
  // hyphen exactly like the pipeline does.
  assert.equal(applySpeechRules("cpuExtra macaco"), "cêpeú Extra macaco")
  assert.equal(applySpeechRules("pré-processamento PRÉ-processamento macá"), "pré-processamento PRÉ processamento macá")
})

test("spelling-only acronyms do not need entries in the pronunciation dictionary", () => {
  const { words } = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
  const cases = [
    ["PR", "pê érre"],
    ["NSU", "êne ésse ú"],
    // Digit runs inside mixed tokens stay digits in the helper's word-level
    // scope; the pipeline reads them as words after number normalization.
    ["E2E", "é 2 é"],
    ["IDs", "í dês"],
    ["IA", "í á"],
    ["TTS", "tê tê ésse"],
    ["TLS", "tê éle ésse"],
    ["SSL", "ésse ésse éle"],
    ["GGML", "gê gê ême éle"],
    ["Q5", "quê 5"],
    ["R2", "érre 2"],
    ["HTTP", "agá tê tê pê"],
    ["HTTPS", "agá tê tê pê ésse"],
    ["FTP", "éfe tê pê"],
    ["SMTP", "ésse ême tê pê"],
    ["M1", "ême 1"],
    ["M2", "ême 2"],
    ["M3", "ême 3"],
    ["M4", "ême 4"],
  ]
  const keys = new Set(Object.keys(words).map((word) => word.toLowerCase()))
  for (const [input, expected] of cases) {
    assert.equal(keys.has(input.toLowerCase()), false, input)
    assert.equal(applySpeechRules(input), expected, input)
  }
})

test("automatic spelling respects known readings, prose, Unicode boundaries and hashes", () => {
  assert.equal(applySpeechRules("NASA IBGE INSS"), "NASA IBGE íênésseésse")
  assert.equal(applySpeechRules("NASA IBGE INSS TTS SSL"), "NASA IBGE íênésseésse tê tê ésse ésse ésse éle")
  assert.equal(applySpeechRules("GPU gpu JSON json WAV wav AI"), "gêpeú gêpeú djêisôn djêisôn uêiv uêiv êi ái")
  // Mixed tokens take the canonical classifier decision (letter names plus
  // digit runs that stay digits in the helper's word-level scope).
  assert.equal(applySpeechRules("pr http q5 E2Extra"), "pê érre agá tê tê pê quê 5 é 2 Extra")
  assert.equal(applySpeechRules("id cpp"), "í dê cê pê pê")
  assert.equal(applySpeechRules("ATENÇÃO PRÉ DE eu"), "ATENÇÃO PRÉ dê é eu")
  assert.equal(applySpeechRules("ABCDEF A1B2C3 1234567 256"), "ABCDEF á 1 bê 2 cê 3 1234567 256")
  assert.equal(applySpeechRules("(HTTP), IDs!"), "(agá tê tê pê), í dês!")
})

test("uppercase words with a vowel are read as words, never letter by letter", () => {
  assert.equal(applySpeechRules("FAIL PASS LICENSE DATABASE"), "FAIL PASS LICENSE DATABASE")
  assert.equal(applySpeechRules("NASA INSS IBGE"), "NASA íênésseésse IBGE")
  assert.equal(applySpeechRules("READs SKIP STOP"), "READs SKIP STOP")
  // Short tokens, digits and vowel-less letter groups keep the letter spelling.
  assert.equal(applySpeechRules("ID API URL CSS TTS"), "í dê á pê í ú érre éle cê ésse ésse tê tê ésse")
  assert.equal(applySpeechRules("E2E 2FA Q5"), "é 2 é 2 éfe á quê 5")
})

test("spelling uses an open E and accented vowel letter names", () => {
  assert.equal(applySpeechRules("EE AE CDE"), "é é á é cê dê é")
  assert.equal(applySpeechRules("E"), "E")
  assert.equal(applySpeechRules("a letra E e a letra B"), "a letra E e a letra bê")
  assert.equal(applySpeechRules("e ele escreve teste e exemplo"), "e ele escreve teste e exemplo")
  assert.equal(applySpeechRules("Então e isso mais aquilo. E isso também."), "Então e isso mais aquilo. E isso também.")
})

test("hyphens separate acronyms and paths take the classifier's canonical reading", () => {
  // The classifier decides hyphenated technical tokens — the same reading
  // the pipeline gives them (digit runs stay digits in the helper's
  // word-level scope). Paths are no longer masked whole: the canonical
  // mechanism decides them in the classifier, so the helper converges with
  // the pipeline on every structural case.
  const cases = [
    ["NSU-ID", "êne ésse ú í dê"],
    ["HTTP-XYZ", "agá tê tê pê chiz ípsolôn zê"],
    ["E2E-ID", "é 2 é í dê"],
    ["CPU-ID", "cêpeú í dê"],
    ["pré-processamento pr-xy", "pré-processamento pê érre chiz ípsolôn"],
    ["src/HTTP-XYZ.ts", "sórs agá tê tê pê chiz ípsolôn zê"],
    ["HTTP-XYZ.ts", "agá tê tê pê chiz ípsolôn zê"],
    ["https://example.com/HTTP-XYZ", "iɡˈzampəl ponto com agá tê tê pê chiz ípsolôn zê"],
    // An operator inside a URL takes the path reading; the trailing digit
    // stays a digit in the helper's word-level scope (the pipeline reads
    // "dois" only after number normalization).
    ["https://example.com/a>=2", "iɡˈzampəl ponto com a 2"],
  ]
  for (const [input, expected] of cases) assert.equal(applySpeechRules(input), expected, input)
})
