import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importCode } from "../helpers/build-module.mjs"

// One bundle so `registerSpeechPack` and `cleanForSpeech` share the same
// module state: separate bundles would each carry their own pack registry.
const { cleanForSpeech, classifySpeechToken, buildSpeechEngine, registerSpeechPack, applyTerms, buildTokenPolicy, shapeLetterRuns, applySpeechRules, applyAcronyms, applyLowercaseLetterRules } = await importCode(`
  export { cleanForSpeech } from "./src/reading/synthesis"
  export { classifySpeechToken } from "./src/speech/tokens"
  export { buildSpeechEngine, registerSpeechPack, applyTerms } from "./src/speech/pronunciations"
  export { buildTokenPolicy } from "./src/speech/policy"
  export { shapeLetterRuns, applyLowercaseLetterRules } from "./src/speech/lexical"
  export { applySpeechRules } from "./src/speech/index"
  export { applyAcronyms } from "./src/speech/acronyms"
`)
const realPack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

/**
 * Curation priority with a synthetic pack: the JSON `words` of the real pack
 * is never edited — the curation lives in memory and the real pack is
 * restored afterwards. `registerSpeechPack` maps every pt-* tag to the pt-BR
 * key, so the restore is what keeps the rest of the process intact.
 */
function withSyntheticCuration(run) {
  const synthetic = { ...realPack, words: { ...realPack.words, b: "leitura curada", s: "segundo curado" } }
  registerSpeechPack("pt-BR", synthetic)
  try {
    run(synthetic)
  } finally {
    registerSpeechPack("pt-BR", realPack)
  }
}

test("curated dictionary readings win over letter names for lone letters", () => {
  withSyntheticCuration(() => {
    // The supervisor's probes: a curated `b` is read by the dictionary,
    // never spelled `bê`; the same for `s` after an identifier.
    assert.equal(cleanForSpeech("b"), "leitura curada")
    assert.equal(cleanForSpeech("Use b agora"), "Use leitura curada agora")
    assert.equal(cleanForSpeech("s"), "segundo curado")
    assert.equal(cleanForSpeech("file42 s"), "file quarenta e dois segundo curado")
    // Uppercase follows the same priority (the dictionary is case-insensitive).
    assert.equal(cleanForSpeech("Use B agora"), "Use leitura curada agora")
    // The reading is a fixed point.
    for (const input of ["b", "s", "Use b agora"]) {
      const speech = cleanForSpeech(input)
      assert.equal(cleanForSpeech(speech), speech, input)
    }
  })
})

test("the classifier keeps a curated letter for the dictionary, not the letter name", () => {
  withSyntheticCuration((synthetic) => {
    const engine = buildSpeechEngine(synthetic)
    const policy = buildTokenPolicy(engine)
    // The curated reading is kept in the source so the dictionary pass reads
    // it; the letter name is never chosen over an explicit reading.
    assert.equal(classifySpeechToken("b", policy).reading, "b")
    assert.equal(classifySpeechToken("B", policy).reading, "B")
    assert.equal(classifySpeechToken("s", policy).reading, "s")
    // Inside a mixed identifier the curated fragment is kept too.
    assert.equal(classifySpeechToken("a1b", policy).reading.includes("b"), true)
    // The shared lexical decision agrees: a curated run is not spelled.
    assert.equal(shapeLetterRuns("b", policy), "b")
    // And the unit context does not trample the dictionary either: the
    // curated letter is kept for the dictionary, not converted to a unit.
    assert.equal(classifySpeechToken("b", policy, "5", "number").reading, "b")
  })
})

test("curated priority wins over unit consumption across the pipeline", () => {
  withSyntheticCuration(() => {
    // The supervisor's reproduction: with `words.b`/`words.s` curated, a
    // quantity followed by the symbol must NOT consume it as a unit — the
    // whole-word reading is protected while the unit pass runs and the
    // dictionary reads it afterwards, with no reidentification.
    assert.equal(cleanForSpeech("5 b"), "cinco leitura curada")
    assert.equal(cleanForSpeech("5 s"), "cinco segundo curado")
    // High, negative and range quantities follow the same priority.
    assert.equal(cleanForSpeech("500 s"), "quinhentos segundo curado")
    assert.equal(cleanForSpeech("-2 b"), "menos dois leitura curada")
    assert.equal(cleanForSpeech("10-20 b"), "dez a vinte leitura curada")
    // Inside identifiers and quoted spans the priority holds too, and the
    // symbol inside a real word is never touched.
    assert.equal(cleanForSpeech("a1b"), "á um leitura curada")
    assert.equal(cleanForSpeech("file42 b"), "file quarenta e dois leitura curada")
    assert.equal(cleanForSpeech('"b"'), '"leitura curada"')
    assert.equal(cleanForSpeech("Use \"b\" agora"), "Use \"leitura curada\" agora")
    assert.equal(cleanForSpeech("bs"), "bê ésse")
    // Every reading is a fixed point.
    for (const input of ["5 b", "5 s", "10-20 b", "a1b", '"b"']) {
      const speech = cleanForSpeech(input)
      assert.equal(cleanForSpeech(speech), speech, input)
    }
  })
})

test("the real pack keeps its letter readings untouched", () => {
  // No curation: the real JSON has no single-letter words, and the letters
  // read by their names — the priority above changes nothing here.
  assert.equal(cleanForSpeech("b"), "bê")
  assert.equal(cleanForSpeech("Use b agora"), "Use bê agora")
  assert.equal(cleanForSpeech("5 b"), "cinco bits")
  const policy = buildTokenPolicy(buildSpeechEngine(realPack))
  assert.equal(classifySpeechToken("b", policy).reading, "bê")
  assert.equal(classifySpeechToken("h", policy).reading, "agá")
})

/**
 * The word-level helper delegates the lexical decision to the canonical
 * classifier entry: curated terms take priority and the helper keeps no
 * identification order of its own. The synthetic pack curates
 * an operator token, an operator phrase, a rate phrase, a separator name,
 * a camelCase term and a marker-shaped term — one per priority to guarantee.
 */
function withTermCuration(run) {
  const synthetic = {
    ...realPack,
    words: {
      ...realPack.words,
      "C++": "linguagem curada",
      "a + b": "expressão curada",
      "a / b": "razão curada",
      "node_js": "node js curado",
      "MacBookAir": "máquina curada",
      "$foo": "foo curado",
    },
  }
  registerSpeechPack("pt-BR", synthetic)
  try {
    run(synthetic)
  } finally {
    registerSpeechPack("pt-BR", realPack)
  }
}

test("the word-level helper gives curated terms the same priority as the pipeline", () => {
  withTermCuration(() => {
    // There is no independent identification order (operators before the
    // dictionary) of its own — it drives the shared classifier, so words
    // priority holds.
    assert.equal(applySpeechRules("C++"), "linguagem curada")
    assert.equal(applySpeechRules("a + b"), "expressão curada")
    assert.equal(applySpeechRules("a / b"), "razão curada")
    // Isolated, sentence, punctuation, quotes and parentheses.
    assert.equal(applySpeechRules("Use C++ agora"), "Use linguagem curada agora")
    assert.equal(applySpeechRules("C++."), "linguagem curada.")
    assert.equal(applySpeechRules("a + b, sempre"), "expressão curada, sempre")
    assert.equal(applySpeechRules('"C++"'), '"linguagem curada"')
    assert.equal(applySpeechRules("(C++)"), "(linguagem curada)")
    assert.equal(applySpeechRules("(a + b), certo?"), "(expressão curada), certo?")
    // Technical names with separators; camel and markers keep the priority.
    assert.equal(applySpeechRules("node_js"), "node js curado")
    assert.equal(applySpeechRules("use node_js aqui"), "use node js curado aqui")
    assert.equal(applySpeechRules("MacBookAir"), "máquina curada")
    assert.equal(applySpeechRules("$foo"), "foo curado")
    assert.equal(applySpeechRules("use $foo agora"), "use foo curado agora")
    // The pipeline reads the same curated terms — helper and pipeline agree
    // on the lexical decision, not just on a shared regex.
    for (const input of ["C++", "a + b", "node_js", "MacBookAir", "$foo", "Use C++ agora", "MacBookAir e MacBook"]) {
      assert.equal(applySpeechRules(input), cleanForSpeech(input), input)
    }
    // Backticks: a phrase is recognized by boundaries and keeps its curated
    // reading; a single token between literal backticks is read as source —
    // markdown extraction (inline code) is the pipeline's scope, not the
    // word-level helper's.
    assert.equal(applySpeechRules("`a + b`"), "`expressão curada`")
    assert.equal(cleanForSpeech("`C++`"), "linguagem curada")
  })
})

test("without curation the helper keeps the canonical readings", () => {
  // Negative guarantee: `C++` keeps its normal reading and `a + b` follows
  // its policy — the same reading the pipeline gives.
  assert.equal(applySpeechRules("C++"), "cê mais mais")
  assert.equal(applySpeechRules("a + b"), "a mais bê")
  assert.equal(applySpeechRules("a / b"), "a dividido por bê")
  assert.equal(applySpeechRules("C++"), cleanForSpeech("C++"))
  assert.equal(applySpeechRules("a + b"), cleanForSpeech("a + b"))
  assert.equal(applySpeechRules("HTTP"), cleanForSpeech("HTTP"))
  assert.equal(applySpeechRules("gpu"), cleanForSpeech("gpu"))
  // The only legitimate difference is number normalization: the helper's
  // documented word-level scope keeps digits as digits.
  assert.equal(applySpeechRules("a + 2 && a / 2 || a - 2"), "a mais 2 e a dividido por 2 ou a menos 2")
  assert.equal(cleanForSpeech("a + 2 && a / 2 || a - 2"), "a mais dois e a dividido por dois ou a menos dois")
})

/**
 * The supervisor's structural reproduction: one curated entry per priority
 * category — a phrase containing a path, a phrase containing a marker, an
 * operator phrase, a status-class token — plus a camelCase term and a
 * separator name for the category matrix. No masking, status pass or
 * decomposition may run before the priority query.
 */
function withStructuralCuration(run) {
  const synthetic = {
    ...realPack,
    words: {
      ...realPack.words,
      "use src/tts.ts": "frase curada",
      "use $foo": "variável curada",
      "2xx": "categoria curada",
      "a + b": "expressão curada",
      "MacBookAir": "máquina curada",
      "node_js": "node js curado",
    },
  }
  registerSpeechPack("pt-BR", synthetic)
  try {
    run(synthetic)
  } finally {
    registerSpeechPack("pt-BR", realPack)
  }
}

test("curated priority precedes every structural pass in the helper", () => {
  withStructuralCuration(() => {
    // The supervisor's exact reproductions: pipeline and helper agree —
    // phrase recognition queries the preserved source before any masking,
    // status expansion or decomposition; nothing is re-read afterwards.
    assert.equal(cleanForSpeech("use src/tts.ts"), "frase curada")
    assert.equal(applySpeechRules("use src/tts.ts"), "frase curada")
    assert.equal(cleanForSpeech("use $foo"), "variável curada")
    assert.equal(applySpeechRules("use $foo"), "variável curada")
    assert.equal(cleanForSpeech("2xx"), "categoria curada")
    assert.equal(applySpeechRules("2xx", { httpStatus: true }), "categoria curada")
    assert.equal(cleanForSpeech("a + b"), "expressão curada")
    assert.equal(applySpeechRules("a + b"), "expressão curada")
    // Sentence context keeps the priority; the curated reading is terminal —
    // the later passes never re-decompose it. The phrase consumes its own
    // words (`use $foo`), so the reading replaces the whole match.
    assert.equal(applySpeechRules("Use src/tts.ts com carinho"), "frase curada com carinho")
    assert.equal(applySpeechRules("Use $foo, sempre!"), "variável curada, sempre!")
    assert.equal(applySpeechRules("a + b e node_js"), "expressão curada e node js curado")
  })
})

test("the status option is a canonical decision, never a competing pass", () => {
  // Without curation the opt-in reading comes from the ONE pack vocabulary
  // (digit name + configured letter name) — the same reading the pipeline
  // normalizes to; there is no hardcoded label anywhere.
  assert.equal(applySpeechRules("2xx", { httpStatus: true }), "dois chiz chiz")
  assert.equal(cleanForSpeech("2xx"), "dois chiz chiz")
  assert.equal(applySpeechRules("2xx"), "2 chiz chiz")
  assert.equal(applySpeechRules("404xx", { httpStatus: true }), "404 chiz chiz")
  withStructuralCuration((synthetic) => {
    // A curated token keeps its explicit reading: the status decision runs
    // after the curated priority, and the word-level facade reuses the same
    // canonical definition gated by the canonical whole-word query.
    assert.equal(applySpeechRules("2xx", { httpStatus: true }), "categoria curada")
    assert.equal(applySpeechRules("Use 2xx aqui", { httpStatus: true }), "Use categoria curada aqui")
    const engine = buildSpeechEngine(synthetic)
    assert.equal(applyAcronyms("2xx", engine, { httpStatus: true }), "2xx")
    assert.equal(applyAcronyms("4xx", engine, { httpStatus: true }), "quatro chiz chiz")
  })
})

test("the word-level facades delegate phrase priority to the canonical table", () => {
  withStructuralCuration((synthetic) => {
    const engine = buildSpeechEngine(synthetic)
    // Every run consults the canonical dictionary table first, so a curated
    // phrase is never swept into letter readings and its source stays intact.
    assert.equal(applyAcronyms("a + b", engine), "a + b")
    assert.equal(applyLowercaseLetterRules("a + b", engine), "a + b")
    // The possibility of pronunciation survives the pass: the dictionary
    // still reads the intact phrase afterwards — the whole match, its own
    // words included.
    assert.equal(applyTerms(applyAcronyms("a + b", engine), engine.after), "expressão curada")
    assert.equal(applyTerms(applyLowercaseLetterRules("use $foo", engine), engine.after), "variável curada")
    // A curated whole term is kept by the same priority, not spelled.
    assert.equal(applyAcronyms("MacBookAir", engine), "MacBookAir")
    assert.equal(applyLowercaseLetterRules("node_js", engine), "node_js")
  })
  // Without curation the word-level readings are untouched — the priority
  // delegation changes nothing for plain source (spelled runs keep their
  // own pause, as the letter rules always did).
  const plain = buildSpeechEngine(realPack)
  assert.equal(applyAcronyms("xyz", plain).replace(/\s+/g, " ").trim(), "chiz ípsolôn zê")
  assert.equal(applyLowercaseLetterRules("a + b", plain), "a + bê")
})

test("every applicable helper agrees with the pipeline, except the digit scope", () => {
  // One category per structural pass: phrase with operators, path, marker,
  // camelCase, separator name and letters. Helper and pipeline take the
  // same lexical decision — no precedence is lost.
  withStructuralCuration(() => {
    for (const input of ["a + b", "use src/tts.ts", "use $foo", "MacBookAir", "node_js", "b", "HTTP", "gpu", "b c d"]) {
      assert.equal(applySpeechRules(input), cleanForSpeech(input), input)
    }
  })
  // Structural categories without curation: the paths, markers and acronyms
  // converge on the classifier's canonical reading.
  for (const input of ["src/tts.ts", "$foo", "HTTP-XYZ", "C++"]) {
    assert.equal(applySpeechRules(input), cleanForSpeech(input), input)
  }
  // The documented word-level scope, stated explicitly: digits stay digits
  // in the helper while the pipeline normalizes them — a linguistic
  // difference, never a precedence one.
  assert.equal(applySpeechRules("M1"), "ême 1")
  assert.equal(cleanForSpeech("M1"), "ême um")
  assert.equal(applySpeechRules("2xx"), "2 chiz chiz")
  assert.equal(cleanForSpeech("2xx"), "dois chiz chiz")
})

/**
 * TERMINALIDADE DE LEITURAS CURADAS — dados reais e sintéticos.
 *
 * A validação usa as leituras REAIS do pt-BR.json atual (intocado): as
 * palavras fonéticas, as siglas curadas, as 6 frases reais e os pontos
 * fixos. Os casos de cascata e preserveCase são explicitamente
 * SINTÉTICOS (pacote em memória, restaurado em `finally`): exercitam o
 * contrato do mecanismo terminal compartilhado (`withRenderedPhrasesProtected`,
 * a mesma definição no pipeline e no helper) e não redefinem nenhuma
 * pronúncia real. A reprodução que motivou o mecanismo (leitura de frase
 * reclassificada como soletração) era sintética e NÃO se reproduz no
 * pacote real — toda leitura real já é terminal; o mecanismo é a garantia
 * genérica do contrato de precedência, não uma correção de regressão da
 * curadoria real. Nenhum marcador PUA vaza em nenhuma saída.
 */
const PUA_LEAK = /[\uE000-\uE4FF]/u

test("real phonetic readings are terminal in the helper and the pipeline", () => {
  // DADOS REAIS: leituras do pt-BR.json atual — nenhuma curadoria sintética.
  for (const [key, reading] of [
    ["framework", "ˈfrāmˌwərk"], ["private", "ˈpráivit"], ["device", "diˈváis"],
    ["cache", "kéch"], ["queue", "quíu"], ["backend", "ˈbakˌend"],
    ["frontend", "ˌfrəntˈend"], ["normalize", "ˈnôrməˌláiz"],
  ]) {
    const helper = applySpeechRules(key)
    const pipeline = cleanForSpeech(key)
    assert.equal(helper, reading, key)
    assert.equal(pipeline, reading, key)
    assert.ok(!PUA_LEAK.test(helper) && !PUA_LEAK.test(pipeline), key)
  }
  // Siglas deliberadamente curadas no pack real: a curadoria é terminal.
  for (const [key, reading] of [["CUDA", "CUDA"], ["MAC", "méqui"], ["macOS", "méqui ôés"], ["iOS", "ái óés"], ["GitHub", "guitirrâbi"]]) {
    assert.equal(applySpeechRules(key), reading, key)
    assert.equal(cleanForSpeech(key), reading, key)
  }
})

test("real phrases stay terminal in context, punctuation, prose and backticks", () => {
  // DADOS REAIS: as frases do pt-BR.json, em contexto, pontuação e prosa.
  for (const [key, reading] of [
    ["App Store", "ép stór"], ["Apple Watch", "épou uótch"], ["Apple Silicon", "épou sílicom"],
    ["Vision Pro", "víjan pró"], ["Hugging Face", "râguim feice"],
  ]) {
    assert.equal(applySpeechRules(key), reading, key)
    assert.equal(cleanForSpeech(key), reading, key)
    assert.equal(applySpeechRules(`Use ${key} agora`), `Use ${reading} agora`, key)
    assert.equal(cleanForSpeech(`Use ${key} agora`), `Use ${reading} agora`, key)
    assert.equal(applySpeechRules(`${key}, sempre!`), `${reading}, sempre!`, key)
    assert.equal(cleanForSpeech(`${key}, sempre!`), `${reading}, sempre!`, key)
    assert.equal(applySpeechRules(`(${key}).`), `(${reading}).`, key)
    assert.equal(cleanForSpeech(`(${key}).`), `(${reading}).`, key)
  }
  // A abreviação `p. ex.` (tabela de abreviações) e frase no meio da prosa.
  assert.equal(applySpeechRules("p. ex. teste"), "por exemplo teste")
  assert.equal(cleanForSpeech("p. ex. teste"), "por exemplo teste")
  assert.equal(applySpeechRules("Hugging Face, por exemplo."), "râguim feice, por exemplo.")
  assert.equal(cleanForSpeech("Hugging Face, por exemplo."), "râguim feice, por exemplo.")
  // Crases: o helper mantém a frase reconhecida dentro dos literais; o
  // pipeline extrai o código inline e lê a frase (escopo documentado).
  assert.equal(applySpeechRules("`App Store`"), "`ép stór`")
  assert.equal(cleanForSpeech("`App Store`"), "ép stór")
  assert.ok(!PUA_LEAK.test(applySpeechRules("`App Store`") + cleanForSpeech("`App Store`")))
})

test("real phonetic readings are fixed points of the pipeline", () => {
  // DADOS REAIS: realimentar uma leitura fonética real não a reclassifica —
  // a proteção de saídas renderizadas do pipeline a reconhece como leitura.
  for (const reading of ["ˈpráivit", "kéch", "ˈfrāmˌwərk", "quíu", "diˈváis", "ˈnôrməˌláiz"]) {
    assert.equal(cleanForSpeech(reading), reading, reading)
  }
})

test("a curated reading never cascades into another key (SYNTHETIC)", () => {
  // DADOS SINTÉTICOS (explícitos): o exemplo do supervisor — a leitura
  // `opaqueTerm` é também chave do dicionário. O valor explícito da
  // primeira chave é terminal: sem cascata, nos dois wrappers.
  const synthetic = { ...realPack, words: { ...realPack.words, "a + b": "opaqueTerm", opaqueTerm: "outra leitura" } }
  registerSpeechPack("pt-BR", synthetic)
  try {
    assert.equal(applySpeechRules("a + b"), "opaqueTerm")
    assert.equal(cleanForSpeech("a + b"), "opaqueTerm")
    assert.equal(applySpeechRules("Use a + b agora"), "Use opaqueTerm agora")
    assert.equal(cleanForSpeech("Use a + b agora"), "Use opaqueTerm agora")
    assert.equal(applySpeechRules("a + b."), "opaqueTerm.")
    assert.equal(cleanForSpeech("a + b."), "opaqueTerm.")
    assert.ok(!PUA_LEAK.test(applySpeechRules("a + b") + cleanForSpeech("a + b")))
  } finally {
    registerSpeechPack("pt-BR", realPack)
  }
})

test("a preserveCase phrase keeps its exact source curation (SYNTHETIC)", () => {
  // DADOS SINTÉTICOS (explícitos): frase identity `gamma delta` ->
  // `gamma delta` (preserveCase; a chave não colide com o pack real). O
  // contrato de preserveCase do applyTerms devolve o texto casado — a
  // proteção terminal preserva a curadoria exata da fonte nos dois
  // wrappers, sem alterar o contrato global do applyTerms.
  const synthetic = { ...realPack, words: { ...realPack.words, "gamma delta": "gamma delta" } }
  registerSpeechPack("pt-BR", synthetic)
  try {
    assert.equal(applySpeechRules("Gamma Delta agora"), "Gamma Delta agora")
    assert.equal(cleanForSpeech("Gamma Delta agora"), "Gamma Delta agora")
    assert.equal(applySpeechRules("(gamma delta)"), "(gamma delta)")
    assert.equal(cleanForSpeech("(gamma delta)"), "(gamma delta)")
    assert.ok(!PUA_LEAK.test(applySpeechRules("Gamma Delta agora") + cleanForSpeech("Gamma Delta agora")))
  } finally {
    registerSpeechPack("pt-BR", realPack)
  }
})
