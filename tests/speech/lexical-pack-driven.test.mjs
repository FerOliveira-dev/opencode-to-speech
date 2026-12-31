import assert from "node:assert/strict"
import { test } from "node:test"
import { existsSync, readFileSync } from "node:fs"
import { importCode } from "../helpers/build-module.mjs"

// One bundle so the injected synthetic packs reach the same module instances
// the pipeline uses. The curated pt-BR.json stays untouched.
const mod = await importCode(`
  export { cleanForSpeech, stripMarkdown } from "./src/reading/synthesis"
  export { applyAcronyms } from "./src/speech/acronyms"
  export { applySpeechRules } from "./src/speech/index"
  export { applyLowercaseLetterRules } from "./src/speech/lexical"
  export { agreeCounts } from "./src/speech/agreement"
  export { buildTokenPolicy } from "./src/speech/policy"
  export { letterListReading } from "./src/speech/tokens"
  export { isQuantityText, normalizedQuantity, numericRole, normalizeStandaloneNumbers } from "./src/speech/numbers"
  export { registerSpeechPack, speechEngine, buildSpeechEngine, splitCamelWords } from "./src/speech/pronunciations"
`)

const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const spaced = (text) => text.replace(/\s+/g, " ").trim()

/**
 * DADOS REAIS: o pt-BR.json atual (intocado). Run misto letra+dígito: a
 * decisão de componentes é UMA e compartilhada com o ramo identifier do
 * classificador — run maiúsculo misto é decomposto pela decisão de
 * componentes compartilhada (componente numérico completo toma a decisão
 * numérica — identidade no escopo word-level do helper/fachada — nunca
 * dígito a dígito); run minúsculo misto mantém a leitura estrutural (a
 * decisão de soletração nunca o decompõe); o pipeline classifica o run
 * como identificador e normaliza o componente (a diferença documentada é
 * numérica, nunca de precedência).
 */
test("mixed letter/digit runs converge: no helper spells a numeric component digit by digit", () => {
  const engine = mod.speechEngine("pt-BR")
  // Uppercase mixed runs: the acronym rules decompose them with the one
  // shared component decision — the numeric component stays whole.
  for (const [input, expected] of [
    ["Q25Q", "quê 25 quê"],
    ["R42X", "érre 42 chiz"],
    ["M1", "ême 1"],
  ]) {
    assert.equal(spaced(mod.applyLowercaseLetterRules(input, engine)), expected, `helper ${input}`)
    assert.equal(spaced(mod.applyAcronyms(input, engine)), expected, `facade ${input}`)
  }
  // Lowercase mixed runs keep their structural reading in the letter pass —
  // the same reading the letter rules always kept.
  for (const input of ["q25q", "file42", "4xx"]) {
    assert.equal(spaced(mod.applyLowercaseLetterRules(input, engine)), input, `helper ${input}`)
    assert.equal(spaced(mod.applyAcronyms(input, engine)), input, `facade ${input}`)
  }
  // The pipeline takes the component decision through the classifier, with
  // its normalizer.
  assert.equal(mod.cleanForSpeech("Q25Q"), "quê vinte e cinco quê")
  assert.equal(mod.cleanForSpeech("R42X"), "érre quarenta e dois chiz")
  assert.equal(mod.cleanForSpeech("q25q"), "quê vinte e cinco quê")
  assert.equal(mod.cleanForSpeech("M1"), "ême um")
})

/**
 * SINTÉTICO (pacotes em memória, restaurados em `finally`): o vocabulário
 * de concordância é DADO do pack — o algoritmo no código não embute lista
 * de numerais, conectivo, tabela de gênero nem exceção. Cada prova altera
 * UMA tabela e mostra que a leitura segue o pack selecionado; o bloco real
 * (depois de cada restauração) mostra a leitura curada inalterada.
 */
test("SINTÉTICO: the agreement vocabulary is pack data — connectives, gender table, exceptions", () => {
  // O conectivo de escala vem do pack: `scaleLink: "por"` troca o link.
  const porLink = { ...pack, agreement: { ...pack.agreement, connectives: { ...pack.agreement.connectives, scaleLink: "por" } } }
  mod.registerSpeechPack("pt-BR", porLink)
  try {
    assert.equal(mod.cleanForSpeech("2000000req/h"), "dois milhões por requisições por hora")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: o link curado é "de".
  assert.equal(mod.cleanForSpeech("2000000req/h"), "dois milhões de requisições por hora")

  // A tabela de gênero é dado: com `duzentos` mapeado para identidade, a
  // forma masculina sobrevive mesmo com substantivo feminino.
  const identityGender = { ...pack, agreement: { ...pack.agreement, feminineNumerals: { ...pack.agreement.feminineNumerals, duzentos: "duzentos" } } }
  mod.registerSpeechPack("pt-BR", identityGender)
  try {
    assert.equal(mod.cleanForSpeech("200req/h"), "duzentos requisições por hora")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: a conversão curada é duzentos -> duzentas.
  assert.equal(mod.cleanForSpeech("200req/h"), "duzentas requisições por hora")

  // A tabela de exceções é dado: `itens -> elemento` troca o singular.
  const exception = { ...pack, agreement: { ...pack.agreement, singularExceptions: { ...pack.agreement.singularExceptions, itens: "elemento" } } }
  mod.registerSpeechPack("pt-BR", exception)
  try {
    assert.equal(mod.cleanForSpeech("1itens/s"), "um elemento por segundo")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: a exceção curada é itens -> item.
  assert.equal(mod.cleanForSpeech("1itens/s"), "um item por segundo")
})

/**
 * SINTÉTICO (pacotes em memória, restaurados em `finally`): a política
 * lexical é DADO do pack — o motor não embute inventário de vogais, nem
 * parâmetros de run. Cada prova altera UM dado e mostra a decisão seguir o
 * pack; sem edição de código e sem registro especial por nome de idioma.
 */
test("SINTÉTICO: the lexical policy is pack data — vowel inventory and run parameters", () => {
  // O inventário de vogais é dado: com `y` vogal, `xyz` tem sílaba e é
  // palavra (não se soletra); no pack real, sem `y`, é soletrado.
  const withY = { ...pack, lexical: { ...pack.lexical, vowels: [...pack.lexical.vowels, "y"] } }
  mod.registerSpeechPack("pt-BR", withY)
  try {
    assert.equal(mod.cleanForSpeech("xyz"), "xyz")
    assert.equal(mod.applySpeechRules("xyz"), "xyz")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: `xyz` não tem vogal no pt-BR e é soletrado.
  assert.equal(mod.cleanForSpeech("xyz"), "chiz ípsolôn zê")

  // O parâmetro wordShapedMin é dado: com mínimo 2, `ABC` (3 letras, com
  // vogal) atinge a forma de palavra e permanece; no pack real (mínimo 4)
  // é soletrado.
  const shaped = { ...pack, lexical: { ...pack.lexical, wordShapedMin: 2 } }
  mod.registerSpeechPack("pt-BR", shaped)
  try {
    assert.equal(mod.cleanForSpeech("ABC"), "ABC")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: a leitura curada de `ABC`.
  assert.equal(mod.cleanForSpeech("ABC"), "á bê cê")
})

/**
 * SINTÉTICO (pacotes em memória, restaurados em `finally`): as transformações
 * morfológicas dos substantivos contados são REGRAS ORDENADAS de dados —
 * substituídas ou removidas em memória, a concordância segue o pack; o
 * algoritmo genérico não embute nenhum sufixo, regra ou lista.
 */
test("SINTÉTICO: morphological rules are ordered data — replaced or removed in memory", () => {
  const morphology = pack.agreement.morphology
  // Regra de substituição identidade: o singular mantém a forma plural.
  const identityRules = { ...pack, agreement: { ...pack.agreement, morphology: { ...morphology, singularRules: [{ suffix: "ções", replacement: "ções" }] } } }
  mod.registerSpeechPack("pt-BR", identityRules)
  try {
    assert.equal(mod.cleanForSpeech("1req/h"), "uma requisições por hora")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: a regra curada ções -> ção.
  assert.equal(mod.cleanForSpeech("1req/h"), "uma requisição por hora")

  // Sufixos femininos removidos: sem conversão de gênero.
  const noFeminine = { ...pack, agreement: { ...pack.agreement, morphology: { ...morphology, feminineSuffixes: [] } } }
  mod.registerSpeechPack("pt-BR", noFeminine)
  try {
    assert.equal(mod.cleanForSpeech("2req/h"), "dois requisições por hora")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: requisições é feminino (sufixo curado).
  assert.equal(mod.cleanForSpeech("2req/h"), "duas requisições por hora")

  // Regras e stripping removidos: o plural configurado mantém a grafia.
  const noMorphology = { ...pack, agreement: { ...pack.agreement, morphology: { ...morphology, singularRules: [], wordStripSuffix: "" } } }
  mod.registerSpeechPack("pt-BR", noMorphology)
  try {
    assert.equal(mod.cleanForSpeech("1eventos/s"), "um eventos por segundo")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: eventos -> evento (stripping da forma de palavra).
  assert.equal(mod.cleanForSpeech("1eventos/s"), "um evento por segundo")
})

/**
 * SINTÉTICO: o gate da preparação completa é uma CAPACIDADE do pack
 * (pack registrado), nunca o nome do idioma — um pack de nome arbitrário
 * roda todas as regras com seus dados, e um idioma sem pack toma o caminho
 * nu (nenhum algoritmo do pack roda).
 */
test("SINTÉTICO: the gate is a pack capability, never a language name", () => {
  // Nome arbitrário com capacidades (dados do pack real por spread): a
  // preparação completa roda — concordância, letras, relógio e CEP.
  mod.registerSpeechPack("qq", pack)
  try {
    assert.equal(mod.cleanForSpeech("2req/h", "qq"), "duas requisições por hora")
    assert.equal(mod.cleanForSpeech("Q25Q", "qq"), "quê vinte e cinco quê")
    assert.equal(mod.cleanForSpeech("Às 00:00.", "qq"), "Às zero horas.")
    assert.equal(mod.cleanForSpeech("CEP 01310-100", "qq"), "cépe zero um três um zero um zero zero")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Idioma sem pack: caminho nu — nenhum algoritmo do pack roda.
  assert.equal(mod.cleanForSpeech("2req/h", "zz"), "2req/h")
  assert.equal(mod.cleanForSpeech("CEP 01310-100", "zz"), "CEP 01310-100")
  assert.equal(mod.cleanForSpeech("Às 00:00.", "zz"), "Às 00:00.")
})

/**
 * Ausência do módulo linguístico: `lang/pt.ts` foi removido — dados e regras
 * linguísticas vivem no JSON, algoritmos genéricos vivem no motor comum, e
 * nenhum módulo comum importa um módulo linguístico específico (o pack JSON
 * é dado de configuração da seleção central, não um módulo de linguagem).
 */
test("the common engine holds no language module: lang/pt.ts is gone and nothing imports it", () => {
  assert.ok(!existsSync(new URL("../../src/speech/lang/pt.ts", import.meta.url)))
  const common = [
    "src/speech/agreement.ts", "src/speech/lexical.ts", "src/speech/policy.ts",
    "src/speech/tokens.ts", "src/speech/word-shape.ts", "src/speech/context.ts",
    "src/speech/pronunciations.ts", "src/speech/source.ts", "src/speech/blocks.ts",
    "src/reading/synthesis.ts",
  ]
  for (const file of common) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8")
    assert.ok(!/lang\/pt["']/.test(source), `${file} importa lang/pt`)
  }
})

/**
 * SINTÉTICO (pack em memória; a tag arbitrária é inerte para as demais
 * línguas): os aliases de unidade das formas de relógio zero vêm dos dados
 * do pack (`clocks.zeroHour`) — alterados, a forma reconhecida muda; o
 * default pt permanece inalterado. O formato dois-pontos é estrutural e
 * independe dos aliases.
 */
test("SINTÉTICO: zero-clock unit aliases are pack data — the pt default stays unchanged", () => {
  // DADOS REAIS: os aliases h/min/sec+s reconhecem e reescrevem a meia-noite.
  assert.equal(mod.cleanForSpeech("0h00min30sec"), "zero horas e trinta segundos")
  assert.equal(mod.cleanForSpeech("00:00"), "zero horas")
  // SINTÉTICO: hour "hr" — "0h00min30sec" não é reconhecido como relógio
  // zero, então a leitura de meia-noite do normalizador sobrevive.
  const aliases = { ...pack, clocks: { ...pack.clocks, zeroHour: { hour: "hr", minute: "min", second: ["seg"] } } }
  mod.registerSpeechPack("clk-test", aliases)
  assert.equal(mod.cleanForSpeech("0h00min30sec", "clk-test"), "meia-noite e trinta segundos")
  // O formato dois-pontos é estrutural: independe dos aliases do pack.
  assert.equal(mod.cleanForSpeech("00:00", "clk-test"), "zero horas")
  // DADOS REAIS: o default pt inalterado.
  assert.equal(mod.cleanForSpeech("0h00min30sec"), "zero horas e trinta segundos")
})

/**
 * SINTÉTICO (colisão de precedência, pack em memória): a exceção explícita
 * vence a regra genérica — o contrato data-first da morfologia.
 */
test("SINTÉTICO: an explicit exception wins over a generic rule (collision)", () => {
  // "itens" colide: a exceção o mapeia para "elemento"; a regra de sufixo
  // "ens" o transformaria em "itento". A exceção explícita vence.
  const collision = {
    ...pack,
    agreement: {
      ...pack.agreement,
      singularExceptions: { ...pack.agreement.singularExceptions, itens: "elemento" },
      morphology: { ...pack.agreement.morphology, singularRules: [{ suffix: "ens", replacement: "ento" }] },
    },
  }
  mod.registerSpeechPack("col-test", collision)
  try {
    assert.equal(mod.cleanForSpeech("1itens/s", "col-test"), "um elemento por segundo")
    assert.equal(mod.agreeCounts("um itens", collision), "um elemento")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // DADOS REAIS: a exceção curada itens -> item.
  assert.equal(mod.cleanForSpeech("1itens/s"), "um item por segundo")
})

/**
 * SINTÉTICO (pack em memória com DADOS DIVERGENTES, restaurado em
 * `finally`): as unidades e o vocabulário camel são lidos do pack
 * SELECIONADO no interior do pipeline — dados divergentes detectam a
 * contaminação do default pt que a omissão de idioma causava. O default
 * central aplica-se só na fronteira (idioma omitido); idioma EXPLICITAMENTE
 * sem pack não recebe decisão camel nenhuma.
 */
test("SINTÉTICO: units and camel vocabulary are read from the SELECTED pack — divergent data detects contamination", () => {
  // DADOS REAIS: o pt lê "ms" como milissegundos e protege "kB" no splitter.
  assert.equal(mod.cleanForSpeech("500ms"), "quinhentos milissegundos")
  assert.equal(mod.stripMarkdown("kB"), "kB")
  // Divergente: durations.ms -> "mms"; storage sem as chaves "kB"/"KB".
  const divergent = {
    ...pack,
    units: {
      ...pack.units,
      durations: { ...pack.units.durations, ms: ["mms", "mms"] },
      storage: Object.fromEntries(Object.entries(pack.units.storage).filter(([key]) => key.toLowerCase() !== "kb")),
    },
  }
  mod.registerSpeechPack("div-test", divergent)
  try {
    // O pipeline lê a unidade divergente do pack selecionado — com a omissão
    // corrigida, nunca o "milissegundos" do default pt.
    assert.equal(mod.cleanForSpeech("500ms", "div-test"), "quinhentos mms")
    // O splitter camel protege com as chaves do pack selecionado: sem "kb",
    // "kB" quebra estruturalmente (com o pt ficaria intacto).
    assert.equal(mod.stripMarkdown("kB", "div-test"), "k B")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Idioma EXPLICITAMENTE sem pack: o caminho nu não recebe decisão camel —
  // com o fallback antigo, "macBookServer" herda a quebra do pt.
  assert.equal(mod.stripMarkdown("macBookServer", "zz"), "macBookServer")
  assert.equal(mod.cleanForSpeech("macBookServer", "zz"), "macBookServer")
  // DADOS REAIS: o default central (omitido) mantém a quebra camel do pt.
  assert.equal(mod.stripMarkdown("macBookServer"), "mac Book Server")
  // DADOS REAIS restaurados.
  assert.equal(mod.cleanForSpeech("500ms"), "quinhentos milissegundos")
  assert.equal(mod.stripMarkdown("kB"), "kB")
})

/**
 * SINTÉTICO (pack em memória): o sufixo plural é UM grupo opcional — com
 * sufixo de vários caracteres a forma inteira é opcional (`(?:en)?`), nunca
 * a cauda meio-opcional (`en?`): "QZZ" sem sufixo continua sigla e é
 * soletrada; "QZZe" (parcial do sufixo) não é forma de sigla. O pt atual
 * (sufixo "s", um caractere) permanece inalterado.
 */
test("SINTÉTICO: the plural suffix is ONE optional group — a multi-character suffix stays whole", () => {
  // DADOS REAIS: sufixo "s" — "QZZ" é soletrada (comportamento inalterado).
  const ptEngine = mod.speechEngine("pt-BR")
  assert.equal(spaced(mod.applyLowercaseLetterRules("QZZ", ptEngine)), "quê zê zê")
  // SINTÉTICO: sufixo "en" — a sonda exata da revisão: sem sufixo a sigla é
  // soletrada; com o sufixo inteiro, base soletrada + sufixo; parcial, nada.
  const en = { ...pack, lexical: { ...pack.lexical, pluralSuffix: "en" } }
  const enEngine = mod.buildSpeechEngine(en)
  assert.equal(spaced(mod.applyLowercaseLetterRules("QZZ QZZen QZZe", enEngine)), "quê zê zê quê zê zêen QZZe")
})

/**
 * SINTÉTICO (packs em memória): o gate da letra solitária lê o inventário de
 * letras do pack — um pack SEM lexical é no-op verdadeiro (nenhuma heurística
 * de letra roda; nenhum alfabeto embutido no lugar do pack ausente), e uma
 * letra fora do inventário não toma nome de letra.
 */
test("SINTÉTICO: the lone-letter gate reads the pack inventory — no lexical data is a true no-op", () => {
  // DADOS REAIS: "x" solitária toma o nome de letra do pack.
  const ptEngine = mod.speechEngine("pt-BR")
  assert.equal(spaced(mod.applyLowercaseLetterRules("x", ptEngine)), "chiz")
  // Pack SEM lexical: no-op verdadeiro — nenhuma heurística de letra roda.
  const noLex = mod.buildSpeechEngine({ ...pack, lexical: undefined })
  assert.equal(mod.applyLowercaseLetterRules("b a xkz", noLex), "b a xkz")
  // Inventário sem "x": a solitária não é soletrada; "b" (controle) segue.
  const noX = { ...pack, lexical: { ...pack.lexical, candidateLetters: pack.lexical.candidateLetters.filter((letter) => letter !== "x") } }
  const noXEngine = mod.buildSpeechEngine(noX)
  assert.equal(spaced(mod.applyLowercaseLetterRules("x", noXEngine)), "x")
  assert.equal(spaced(mod.applyLowercaseLetterRules("b", noXEngine)), "bê")
})

/**
 * SINTÉTICO (pack em memória com dados divergentes, restaurado em
 * `finally`): a política camel lê a ENGINE SELECIONADA diretamente — a
 * língua declarada do pack é o alvo do normalizador, nunca uma chave de
 * re-resolução da seleção, do dicionário ou da política. A curadoria do pack
 * selecionado vale na fachada, na política com engine registrada por tag
 * diferente da língua declarada e na engine construída sem registro.
 */
test("SINTÉTICO: the camel policy reads the SELECTED engine — the declared language never re-resolves it", () => {
  // Divergência: "myThing" com leitura curada só no pack selecionado.
  const custom = { ...pack, words: { ...pack.words, myThing: "leitura sintética" } }
  mod.registerSpeechPack("review-isolation", custom)
  try {
    // Fachada com a tag registrada (diferente da língua declarada "pt-BR").
    assert.equal(mod.splitCamelWords("myThing", "review-isolation"), "myThing")
    // Política com a engine registrada pela tag: a curadoria sobrevive.
    assert.equal(mod.buildTokenPolicy(mod.speechEngine("review-isolation")).camel("myThing"), "myThing")
    // Política com a engine construída diretamente, sem registro.
    assert.equal(mod.buildTokenPolicy(mod.buildSpeechEngine(custom)).camel("myThing"), "myThing")
    // O pipeline lê a leitura curada do pack selecionado.
    assert.equal(mod.cleanForSpeech("myThing", "review-isolation"), "leitura sintética")
    // Divergência visível: o default central não conhece a curadoria.
    assert.equal(mod.buildTokenPolicy(mod.speechEngine("pt-BR")).camel("myThing"), "my Thing")
    assert.equal(mod.cleanForSpeech("myThing"), "ême ípsolôn Thing")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
})

/**
 * SINTÉTICO (packs em memória): o plural de unidades no splitter camel lê o
 * sufixo configurado do pack (`lexical.pluralSuffix`) — sem dados de lexical
 * não há sufixo; nunca um "s" embutido. O pt atual (sufixo "s") permanece
 * inalterado.
 */
test("SINTÉTICO: the camel unit plural reads the pack suffix — never a hardcoded s", () => {
  // DADOS REAIS: sufixo "s" — "kBs" (plural de "kB") fica inteira.
  const ptPolicy = mod.buildTokenPolicy(mod.speechEngine("pt-BR"))
  assert.equal(ptPolicy.camel("kBs"), "kBs")
  assert.equal(mod.splitCamelWords("kBs"), "kBs")
  // SINTÉTICO: sufixo "en" — "kBen" fica inteira; "kBs" quebra (o sufixo do
  // pack é "en", não "s").
  const en = { ...pack, lexical: { ...pack.lexical, pluralSuffix: "en" } }
  const enPolicy = mod.buildTokenPolicy(mod.buildSpeechEngine(en))
  assert.equal(enPolicy.camel("kBen"), "kBen")
  assert.equal(enPolicy.camel("kBs"), "k Bs")
  // Pack SEM lexical: ausência de sufixo — nenhuma forma plural protegida.
  const barePolicy = mod.buildTokenPolicy(mod.buildSpeechEngine({ ...pack, lexical: undefined }))
  assert.equal(barePolicy.camel("kBs"), "k Bs")
  assert.equal(barePolicy.camel("kBen"), "k Ben")
  // CONTROLES DADOS REAIS: proteções e quebras do pt inalteradas.
  assert.equal(mod.splitCamelWords("kB"), "kB")
  assert.equal(mod.splitCamelWords("macBookServer"), "mac Book Server")
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): a decisão de
 * lista de letras lê o INVENTÁRIO DE LETRAS do pack selecionado — o motor
 * não tem alfabeto próprio. Fora do inventário, a sequência não é decisão de
 * lista; sem dados de lexical, nenhuma decisão de lista (contrato vacuous).
 */
test("SINTÉTICO: the letter-list decision reads the pack alphabet — not a built-in one", () => {
  // DADOS REAIS: "A, E, I, O, U" toma os nomes de letra do pack.
  assert.equal(mod.cleanForSpeech("A, E, I, O, U"), "á, é, í, ó, ú")
  // SINTÉTICO: sem "u" no inventário, a sequência com U não é lista — a
  // leitura difere do default (com o alfabeto embutido, seria igual).
  const noU = { ...pack, lexical: { ...pack.lexical, candidateLetters: pack.lexical.candidateLetters.filter((letter) => letter !== "u") } }
  mod.registerSpeechPack("seq-test", noU)
  try {
    assert.notEqual(mod.cleanForSpeech("A, E, I, O, U", "seq-test"), "á, é, í, ó, ú")
    // Letras dentro do inventário continuam formando lista.
    assert.equal(mod.cleanForSpeech("A, E, I, O", "seq-test"), "á, é, í, ó")
    // A decisão de lista consulta o inventário diretamente.
    const seqPolicy = mod.buildTokenPolicy(mod.speechEngine("seq-test"))
    assert.equal(mod.letterListReading("A, E, I, O, U", seqPolicy), undefined)
    assert.equal(mod.letterListReading("A, E, I, O", seqPolicy), "á, é, í, ó")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Pack SEM lexical: nenhuma decisão de lista (nenhum alfabeto embutido).
  mod.registerSpeechPack("nolex-seq", { ...pack, lexical: undefined })
  try {
    const barePolicy = mod.buildTokenPolicy(mod.speechEngine("nolex-seq"))
    assert.equal(mod.letterListReading("A, E, I, O, U", barePolicy), undefined)
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // CONTROLE DADOS REAIS: o default pt permanece inalterado.
  assert.equal(mod.cleanForSpeech("A, E, I, O, U"), "á, é, í, ó, ú")
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): o plural de
 * unidades em forma mista lê o sufixo configurado do pack
 * (`lexical.pluralSuffix`) — ausente, nenhum plural reconhecido; nunca um
 * "s" embutido. O pt atual ("s") permanece inalterado.
 */
test("SINTÉTICO: the mixed-case storage plural reads the pack suffix — never a hardcoded s", () => {
  // DADOS REAIS: "kFlops" resolve pelo sufixo "s" do pack.
  assert.equal(mod.cleanForSpeech("5 kFlops"), "cinco kiloflops")
  // SINTÉTICO: sufixo "en" — "kFlopen" resolve; "kFlops" não (o sufixo do
  // pack é "en"; com o "s" embutido, resolveria também).
  const en = { ...pack, lexical: { ...pack.lexical, pluralSuffix: "en" } }
  mod.registerSpeechPack("pl-test", en)
  try {
    assert.equal(mod.cleanForSpeech("5 kFlopen", "pl-test"), "cinco kiloflops")
    assert.notEqual(mod.cleanForSpeech("5 kFlops", "pl-test"), "cinco kiloflops")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Pack SEM lexical: nenhum plural reconhecido (nenhum "s" embutido).
  mod.registerSpeechPack("nolex-pl", { ...pack, lexical: undefined })
  try {
    assert.notEqual(mod.cleanForSpeech("5 kFlops", "nolex-pl"), "cinco kiloflops")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // CONTROLE DADOS REAIS: o default pt permanece inalterado.
  assert.equal(mod.cleanForSpeech("5 kFlops"), "cinco kiloflops")
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): a notação de
 * década é dado do pack — séculos, dígito terminal e sufixo decidem o que
 * anuncia uma década, numa regra única compilada dos dados. Sem a seção não
 * há convenção de década: o sufixo lê estruturalmente (unidade de duração),
 * sem convenção de locale escondida.
 */
test("SINTÉTICO: decade notation is pack data — centuries, end digit and suffix", () => {
  // DADOS REAIS: 1990s é década (s silencioso); 2026s e 1993s são duração.
  assert.equal(mod.cleanForSpeech("1990s"), "mil novecentos e noventa")
  assert.equal(mod.cleanForSpeech("2026s"), "dois mil e vinte e seis segundos")
  assert.equal(mod.cleanForSpeech("1993s"), "mil novecentos e noventa e três segundos")
  // SINTÉTICO: século 21, terminal 5, sufixo s — 2105s é década; 2106s não.
  const odd = { ...pack, decades: { centuries: ["21"], endDigit: "5", suffix: "s" } }
  mod.registerSpeechPack("dec-test", odd)
  try {
    assert.equal(mod.cleanForSpeech("2105s", "dec-test"), "dois mil cento e cinco")
    assert.equal(mod.cleanForSpeech("2106s", "dec-test"), "dois mil cento e seis segundos")
    // Século fora dos dados do pack: 1990s deixa de ser década.
    assert.equal(mod.cleanForSpeech("1990s", "dec-test"), "mil novecentos e noventa segundos")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Sem seção: o sufixo lê estruturalmente — duração, não década.
  mod.registerSpeechPack("nodec-test", { ...pack, decades: undefined })
  try {
    assert.equal(mod.cleanForSpeech("1990s", "nodec-test"), "mil novecentos e noventa segundos")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): a gramática
 * numérica é dado do pack — agrupamento, separador decimal alvo e entradas
 * aceitas; UMA política serve todos os consumidores (unidades, standalone,
 * classificador). Sem a seção, a gramática estrutural neutra (sinal e
 * dígitos) — nenhuma convenção de locale escondida.
 */
test("SINTÉTICO: numerical grammar is pack data — one policy for every consumer", () => {
  // DADOS REAIS: pt agrupa por ponto e converte o decimal para vírgula.
  assert.equal(mod.cleanForSpeech("1.000 GB"), "mil gigabytes")
  assert.equal(mod.cleanForSpeech("1,5 GB"), "um vírgula cinco gigabytes")
  assert.equal(mod.cleanForSpeech("1.5 GB"), "um vírgula cinco gigabytes")
  assert.equal(mod.normalizeStandaloneNumbers("1.5 -1.5 1.000 1.234,5", pack.numbers), "1,5 -1,5 1000 1234,5")
  // Sintético: agrupamento por vírgula, alvo ponto — decisões divergentes.
  const enNumbers = { groupSeparator: ",", groupSize: 3, decimalSeparator: ".", decimalInputs: [",", "."] }
  const enlike = { ...pack, numbers: enNumbers }
  mod.registerSpeechPack("num-test", enlike)
  try {
    assert.equal(mod.cleanForSpeech("1,000 GB", "num-test"), "mil gigabytes")
    assert.equal(mod.cleanForSpeech("1.000 GB", "num-test"), "mil gigabyte")
    assert.equal(mod.cleanForSpeech("1,5 GB", "num-test"), "1.5 gigabytes")
    // A MESMA política decide o standalone: vírgula agrupa, ponto é alvo.
    assert.equal(mod.normalizeStandaloneNumbers("1,000 1.5", enNumbers), "1000 1.5")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // Standalone com a gramática do pt: a vírgula é alvo, o ponto vira vírgula.
  assert.equal(mod.normalizeStandaloneNumbers("1,000 1.5", pack.numbers), "1,000 1,5")
  // Sem seção: inteiros seguem (capacidade do normalizador); decimais não
  // convertem e o standalone é no-op — gramática neutra, nada escondido.
  mod.registerSpeechPack("nonum-test", { ...pack, numbers: undefined })
  try {
    assert.equal(mod.cleanForSpeech("5 km", "nonum-test"), "cinco quilômetros")
    assert.equal(mod.cleanForSpeech("1,5 GB", "nonum-test"), "um vírgula cinco gigabyte")
    assert.equal(mod.normalizeStandaloneNumbers("1.5 1,5", undefined), "1.5 1,5")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): as marcas de
 * abreviação são dado do pack — uma chave terminada em qualquer marca
 * aceita é abreviação; sem a seção nenhuma chave é abreviação (nenhum
 * conjunto de marcas embutido). A guarda de fronteira nos blocos está no
 * teste de blocos.
 */
test("SINTÉTICO: abbreviation marks are pack data — no hidden mark set", () => {
  // DADOS REAIS: "etc." e "nº" são abreviações pelas marcas do pack.
  assert.equal(mod.cleanForSpeech("Veja etc. depois."), "Veja etcétera depois.")
  assert.equal(mod.cleanForSpeech("nº 42"), "número quarenta e dois")
  // SINTÉTICO: marca própria "!" — a palavra terminada em ! é abreviação.
  const marked = { ...pack, abbreviations: { marks: ["!", "."] }, words: { ...pack.words, "jr!": "júnior" } }
  mod.registerSpeechPack("mark-test", marked)
  try {
    assert.equal(mod.cleanForSpeech("Use jr! agora.", "mark-test"), "Use júnior agora.")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // CONTROLE DADOS REAIS: o default pt permanece inalterado.
  assert.equal(mod.cleanForSpeech("Veja etc. depois."), "Veja etcétera depois.")
})

/**
 * SINTÉTICO (packs em memória, restaurados em `finally`): o tamanho do grupo
 * e o separador são dados — o líder da forma agrupada tem 1..groupSize
 * dígitos (nunca largura fixa); o standalone COMPARTILHA a gramática (o
 * agrupamento é reconhecido mesmo quando o separador não é entrada decimal);
 * o pipeline lê a mesma gramática. Apostrofo como separador sintético —
 * underscore é separador técnico no plano e nunca é usado aqui.
 */
test("SINTÉTICO: grouping size and separator are pack data — the leading group follows groupSize", () => {
  // Gramática com agrupamento de 4 por apóstrofo e decimal alvo ponto.
  const n = { groupSeparator: "'", groupSize: 4, decimalSeparator: ".", decimalInputs: ["."] }
  // QUANTITY: o líder 1..groupSize decide — "1234'5678" é quantidade,
  // "12345'6789" não (líder maior que o grupo).
  assert.equal(mod.isQuantityText("1234'5678", n), true)
  assert.equal(mod.isQuantityText("12'3456", n), true)
  assert.equal(mod.isQuantityText("12345'6789", n), false)
  assert.equal(mod.numericRole("12'3456", n), "quantity")
  assert.equal(mod.normalizedQuantity("1234'5678", n), "12345678")
  assert.equal(mod.normalizedQuantity("12'3456.78", n), "123456.78")
  // STANDALONE compartilha a gramática: agrupamento com separador fora das
  // entradas decimais é reconhecido; guardas de versão/IP/data/identificador
  // e grupos incompletos permanecem intactos.
  assert.equal(mod.normalizeStandaloneNumbers("12'3456", n), "123456")
  assert.equal(mod.normalizeStandaloneNumbers("12'3456 1.5", n), "123456 1.5")
  assert.equal(mod.normalizeStandaloneNumbers("12'345", n), "12'345")
  assert.equal(mod.normalizeStandaloneNumbers("v1.2.3 192.168.0.1 10.12.2026 ID1.5 12:30.5", n), "v1.2.3 192.168.0.1 10.12.2026 ID1.5 12:30.5")
  // EXPANDUNITS/policy: o pipeline lê a mesma gramática (tag arbitrária).
  mod.registerSpeechPack("grp-test", { ...pack, numbers: n })
  try {
    assert.equal(mod.cleanForSpeech("1234'5678 GB", "grp-test"), "doze milhões trezentos e quarenta e cinco mil seiscentos e setenta e oito gigabytes")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // A sequência sintética-antes-de-pt exercita o cache por objeto: a política
  // numérica muda com o pack (identidade), nunca com o nome da tag.
  assert.equal(mod.cleanForSpeech("1.000 GB"), "mil gigabytes")
})

/**
 * SINTÉTICO: `decimalInputs` vazio e números ausentes — sem crash, sem
 * reconhecer fração de agrupamento como quantidade nova; o agrupamento é
 * independente das entradas decimais (separador real + tamanho real).
 */
test("SINTÉTICO: empty decimalInputs and absent numbers — no crash, no invented fractions", () => {
  const n2 = { groupSeparator: "'", groupSize: 4, decimalSeparator: ".", decimalInputs: [] }
  // Agrupamento independente: reconhecido e normalizado sem entradas decimais.
  assert.equal(mod.isQuantityText("12'3456", n2), true)
  assert.equal(mod.normalizedQuantity("12'3456", n2), "123456")
  assert.equal(mod.normalizeStandaloneNumbers("12'3456", n2), "123456")
  // Fração de agrupamento incompleta e decimal sem entrada aceita NÃO são
  // quantidade — e o standalone as preserva.
  assert.equal(mod.isQuantityText("12'345", n2), false)
  assert.equal(mod.isQuantityText("1.5", n2), false)
  assert.equal(mod.normalizeStandaloneNumbers("12'345 1.5", n2), "12'345 1.5")
  // Ausente: gramática neutra (sinal e dígitos) — nada convertido, sem crash.
  assert.equal(mod.isQuantityText("12'3456", undefined), false)
  assert.equal(mod.normalizedQuantity("12'3456", undefined), "12'3456")
  assert.equal(mod.normalizeStandaloneNumbers("12'3456 1.5", undefined), "12'3456 1.5")
})

/**
 * SINTÉTICO: `decades` presente mas com `centuries` vazio DESATIVA a
 * convenção — a alternância vazia não pode reconhecer anos sem prefixo de
 * século ("10s"); nenhum default é inventado.
 */
test("SINTÉTICO: an empty decades section disables the convention — no invented defaults", () => {
  mod.registerSpeechPack("dec-empty", { ...pack, decades: { centuries: [], endDigit: "0", suffix: "s" } })
  try {
    // Sem convenção: o sufixo lê estruturalmente (duração) — "10s" não é
    // década sem prefixo (com a alternância vazia, seria).
    assert.equal(mod.cleanForSpeech("10s", "dec-empty"), "dez segundos")
    assert.equal(mod.cleanForSpeech("1990s", "dec-empty"), "mil novecentos e noventa segundos")
  } finally {
    mod.registerSpeechPack("pt-BR", pack)
  }
  // CONTROLE DADOS REAIS: com as décadas do pack, 1990s é década.
  assert.equal(mod.cleanForSpeech("1990s"), "mil novecentos e noventa")
})