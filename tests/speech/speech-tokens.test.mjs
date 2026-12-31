import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const [{ cleanForSpeech, splitForSpeech, normalizeForSpeech }, { classifySpeechToken }, { sanitizeSpeechSeparators }, { buildSpeechEngine }, { buildTokenPolicy }] = await Promise.all(
  ["src/reading/synthesis.ts", "src/speech/tokens.ts", "src/speech/sanitize.ts", "src/speech/pronunciations.ts", "src/speech/policy.ts"].map((entry) => importBuild({ entryPoints: [entry] })),
)
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
const pronunciations = pack.words

test("one classifier identifies source categories without synthesizing audio", () => {
  for (const [input, kind] of [
    ["texto", "prose"], ["src/speech", "path"], ["main.ts", "file"],
    ["https://example.com/docs", "url"], ["/api/users/:id", "route"],
    ["foo_bar", "identifier"], ["86", "number"], [">=", "operator"], ["!", "punctuation"],
    [",", "punctuation"],
  ]) assert.equal(classifySpeechToken(input).kind, kind, input)
})

const examples = [
  ["x86_64", "chiz oitenta e seis sessenta e quatro"],
  ["eth0", "é tê agá zero"],
  ["job42", "jota ó bê quarenta e dois"],
  ["foo_bar_123", "foo bar cento e vinte e três"],
  ["snake_case_com_numero_2", `snake ${pronunciations.case} com numero dois`],
  ["teste_teste_bananas", "teste teste bananas"],
  ["_private", pronunciations.private], ["__init__", "init"],
  ["build:gui", `${pronunciations.build} gui`],
  ["gui-ps", "gui pê ésse"],
  ["GUI-PS", "gê ú í pê ésse"],
  ["src/gui-ps/entry.ts", "sórs gui pê ésse entry"],
  ["process.env.FOO", "process ponto envi ponto éfe ó ó"],
  ["tools/tts-normalize", `tools tê tê ésse ${pronunciations.normalize}`],
  ["src/speech", "sórs speech"],
  ["@opencode/plugin", "pacote óupenkode plâguin"],
  ["$HOME/.config", "variável HOME config"],
  ["${HOME}/.config", "variável HOME config"],
  ["~/src/arquivo.ts", "diretório pessoal sórs arquivo"],
  ["https://example.com/a/b/86?token=secret#private", `${pronunciations.example} ponto com a bê oitenta e seis`],
  ["pré-processamento", "pré-processamento"],
  ["CPU-ID", "cêpeú í dê"],
]

test("listening feedback has exact regressions in prose, inline and prepared speech", () => {
  for (const [input, expected] of [
    ["html, sql e cpp", "agá tê ême éle, ésse quê éle e cê pê pê"],
    ["speedtest-cli", "speedtest-cli"],
    ["{userId}", "variável user í dê"],
    ["GET /api/users/{userId}", "guét api users variável user í dê"],
    ["Às 00:00.", "Às zero horas."],
    ["00:00:15", "zero horas e quinze segundos"],
    ["192.168.0.1", "cento e noventa e dois ponto cento e sessenta e oito ponto zero ponto um"],
    ["https://192.168.0.1/a", "cento e noventa e dois ponto cento e sessenta e oito ponto zero ponto um a"],
    ["Instale @opencode/plugin.", "Instale pacote óupenkode plâguin."],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    invariants(input)
  }
  const variable = "A variável `$HOME/.config` precisa aparecer na leitura."
  assert.equal(cleanForSpeech(variable), "A variável HOME config precisa aparecer na leitura.")
  assert.equal(cleanForSpeech("Instale o pacote @opencode/plugin."), "Instale o pacote óupenkode plâguin.")
  assert.equal(cleanForSpeech("À meia-noite."), "À meia-noite.")
})

function invariants(input) {
  const speech = cleanForSpeech(input)
  assert.equal(cleanForSpeech(`\`${input}\``), speech, `inline: ${input}`)
  assert.equal(cleanForSpeech(speech), speech, `idempotence: ${input}`)
  assert.doesNotMatch(speech, /[_/\\@#~]|(?<=[\p{L}\p{N}]):(?=[\p{L}\p{N}])/u, input)
  assert.doesNotMatch(speech, /[\u0000-\u0008\uE000-\uF8FF]/u, input)
  assert.equal(sanitizeSpeechSeparators(speech), speech, input)
  assert.equal(splitForSpeech(input).join(" "), speech.replace(/\s+/g, " "), input)
}

test("canonical readings follow the chosen path, word, letter and number policy", () => {
  for (const [input, expected] of examples) {
    assert.equal(cleanForSpeech(input), expected, input)
    invariants(input)
  }
})

test("GUI and PS use configured letter names in compounds and complete paths", () => {
  for (const [input, expected] of [
    ["gui-ps", "gui pê ésse"],
    ["GUI-PS", "gê ú í pê ésse"],
    ["src/gui-ps/entry.ts", "sórs gui pê ésse entry"],
    ["build:gui", `${pronunciations.build} gui`],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    invariants(input)
  }
})

test("the barrier has no separator exceptions and is idempotent", () => {
  for (const separator of ["_", "/", "\\", "@", ":", "#", "~", "."]) {
    const input = `á${separator}b`
    const once = sanitizeSpeechSeparators(input)
    assert.equal(once, "á b", input)
    assert.equal(sanitizeSpeechSeparators(once), once)
  }
})

/** Fixed seed: every generated case reproduces from it, and it travels with
 * every failure message together with the input. */
const SEED = 0x513a

function letterName(char) {
  return pack.digits[char] ?? pack.letters[char.toUpperCase()] ?? char
}

// The normalizer agrees gender with the counted noun: `42 h` reads
// `quarenta e duas horas`, `500 x` reads `quinhentas vezes`. A number part
// survives as its complete number or its feminine agreement.
function feminineOf(number) {
  return number
    .replace(/\bum\b/gu, "uma")
    .replace(/\bdois\b/gu, "duas")
    .replace(/(\S)os\b/gu, "$1as")
}

/**
 * The forms in which a content part may legitimately survive the reading.
 * A purely numeric part survives as its complete number — never spelled
 * digit by digit (the contract forbids spelling numeric parts) — with the
 * feminine agreement when the counted noun is feminine. A letter part
 * survives as itself, its lowercase, its curated reading (the dictionary is
 * case-insensitive), its unit reading when the pack has one (`GB` ->
 * "gigabytes") or its letters spelled. A mixed run decomposes into its
 * letter and number parts, each of which has to survive. Unit symbols
 * consumed by the unit and multiplier mechanisms are exempt per dimension,
 * and every exempt unit has its spoken form pinned by an exact test.
 */
function partForms(part) {
  const forms = new Set()
  if (/^\d+$/.test(part)) {
    forms.add(normalizeForSpeech(part))
    forms.add(feminineOf(normalizeForSpeech(part)))
  } else {
    forms.add(part)
    forms.add(part.toLowerCase())
    const lower = part.toLowerCase()
    for (const key of Object.keys(pack.words)) {
      if (key.toLowerCase() === lower) forms.add(pack.words[key])
    }
    // A unit symbol part survives as its unit reading when the pack has one
    // (`32GB` -> "gigabytes"); native symbols have no pack reading, and the
    // letter-name form covers them. Storage, rates and durations all carry
    // the singular/plural pair.
    for (const category of ["storage", "rates", "durations"]) {
      for (const [key, value] of Object.entries(pack.units[category] ?? {})) {
        if (key.toLowerCase() === lower) {
          forms.add(value[0])
          forms.add(value[1])
        }
      }
    }
    forms.add([...part].map((char) => letterName(char)).join(" "))
  }
  return [...forms].filter(Boolean)
}

test("deterministic generation covers context, letters, case, units, paths, templates and punctuation", () => {
  const words = ["teste", "bananas", "job", "eth", "x", "device", "foo", "ação", "GPU"]
  const separators = ["_", "__", "/", "\\", ":", "@", "#", "~", ".", "-"]
  const numbers = ["0", "2", "42", "64", "86", "123"]
  // Preceding context: no context, quantities (high, decimal, negative,
  // range), non-scaling numeric predecessors (version, clock, decade,
  // compact unit quantity, rate — numeric-looking but never a pure
  // quantity), an identifier ending in a digit and an ordinary word. No
  // subset is excluded: every combination has to satisfy the invariants,
  // and the unit mechanism covers all of them.
  const contexts = ["", "", "", "42 ", "file42 ", "job7 ", "use ", "10-20 ", "5 ", "500 ", "1.5 ", "1,5 ", "-2 ", "v1.2 ", "10:30 ", "1990s ", "32GB ", "2MB/s "]
  const loneLetters = ["b", "s", "h", "K", "x", "a", "M", "Q", "W"]
  const cases = ["GPU", "gpu", "Gpu", "HTTP", "http", "Http", "JOB", "job", "Job", "CPU", "cpu"]
  const units = ["1 h", "5 km", "2 kg", "10 mb", "1 min", "500 ms", "12 m", "3 s", "10-20 kg"]
  // Duration sequences: the digits are always followed by another unit word,
  // so the clock recognizer never fires and every unit speaks.
  const durations = ["5 s 2 min", "2 min 5 s", "500 ms 2 s", "1 h 30 min", "30 s 15 min"]
  const paths = ["src/speech", "/var/log", "./rel", "../up", "src/teste/bananas", "tools/tts", "var/log/app"]
  const templates = ["$foo", "${foo}", "{foo}", ":foo", "~/foo", "@foo/bar"]
  const quoted = ['"teste"', "(teste)", '"src/speech"', "(foo_bar)"]
  const repeated = ["teste_teste", "foo-foo", "bananas_bananas", "job-job", "x_x", "eth-eth"]
  const endings = ["", "", ".", ",", "!", "?", ";", ":", "…"]
  const dimensions = [
    { make: () => `${choose(words)}${choose(separators)}${choose(words)}${choose(separators)}${choose(numbers)}`, exempt: () => [] },
    { make: () => `${choose(words)}${choose(separators)}${choose(words)}`, exempt: () => [] },
    // `x` is exempt here only as the multiplier symbol after a quantity
    // (`5 x` -> "cinco vezes"); its letter decision is pinned elsewhere.
    { make: () => choose(loneLetters), exempt: (core) => (core === "x" ? ["x"] : []) },
    { make: () => choose(cases), exempt: () => [] },
    { make: () => choose(units), exempt: (core) => core.split(/\s+/).slice(1) },
    { make: () => choose(durations), exempt: (core) => core.match(/[\p{L}]+/gu) ?? [] },
    { make: () => choose(paths), exempt: () => [] },
    { make: () => choose(templates), exempt: () => [] },
    { make: () => choose(quoted), exempt: () => [] },
    { make: () => choose(repeated), exempt: () => [] },
  ]
  let state = SEED
  const choose = (values) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return values[state % values.length]
  }
  for (let i = 0; i < 300; i++) {
    const dimension = dimensions[i % dimensions.length]
    const core = dimension.make()
    const input = `${choose(contexts)}${core}${choose(endings)}`
    const label = `seed=${SEED} input=${JSON.stringify(input)}`
    const speech = cleanForSpeech(input)
    invariants(input)
    // Content preservation: every letter/number part of the input survives
    // the reading in one of its legitimate forms — not just an empty string
    // coming out clean.
    for (const run of input.match(/[\p{L}\p{N}]+/gu) ?? []) {
      if (dimension.exempt(core).includes(run)) continue
      for (const part of run.match(/\p{L}+|\d+/gu) ?? []) {
        assert.ok(partForms(part).some((form) => speech.includes(form)), `${label}: content "${part}" missing from ${JSON.stringify(speech)}`)
      }
    }
    // Equivalence with external punctuation in a natural sentence: the same
    // input inline and bare reads the same.
    assert.equal(cleanForSpeech(`Use \`${input}\` agora.`), cleanForSpeech(`Use ${input} agora.`), label)
  }
})

test("every exempted unit is read by its spoken form", () => {
  // Each unit the generator exempts (the unit and multiplier mechanisms
  // consume the symbol) has its exact spoken reading pinned, including the
  // high, decimal, negative and range quantities of the hour unit.
  for (const [input, expected] of [
    ["1 h", "uma hora"],
    ["2 h", "duas horas"],
    ["5 h", "cinco horas"],
    ["42 h", "quarenta e duas horas"],
    ["500 h", "quinhentas horas"],
    ["1.5 h", "um vírgula cinco horas"],
    ["10-20 h", "dez a vinte horas"],
    ["-2 h", "menos duas horas"],
    ["10 h 30", "dez horas e trinta minutos"],
    ["5 b", "cinco bits"],
    ["2 s", "dois segundos"],
    ["12 m", "doze metros"],
    ["500 ms", "quinhentos milissegundos"],
    ["1 min", "um minuto"],
    ["5 km", "cinco quilômetros"],
    ["2 kg", "dois quilogramas"],
    // The spaced `mb` symbol is kept by the native normalizer, as measured.
    ["10 mb", "dez mb"],
    ["5 x", "cinco vezes"],
    ["42 x", "quarenta e duas vezes"],
    ["10-20 kg", "dez a vinte quilogramas"],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
  }
})

test("duration sequences speak every unit; clock sequences stay intact", () => {
  // The shared clock recognizer — the native normalizer's grammar, queried
  // on source fragments before the duration pass commits — keeps `10 h 30`
  // a clock. A bare tail after another unit (`5 s 30`) or another unit word
  // after the digits (`5 s 2 min`) is never a bare clock tail: the sequence
  // is a duration and every unit speaks. No lexical list: the recognizer is
  // the normalizer itself, and it never runs on normalized output.
  for (const [input, expected] of [
    ["5 s 2 min", "cinco segundos dois minutos"],
    ["500 ms 2 s", "quinhentos milissegundos dois segundos"],
    ["2 min 5 s", "dois minutos cinco segundos"],
    ["5 s 30", "cinco segundos trinta"],
    ["2 min 30", "dois minutos trinta"],
    ["10 h 30", "dez horas e trinta minutos"],
    ["5 h 30", "cinco horas e trinta minutos"],
    ["10h30", "dez horas e trinta minutos"],
    ["às 14h30", "às quatorze horas e trinta minutos"],
    ["10h30min15sec", "dez horas, trinta minutos e quinze segundos"],
    ["10 h 30 min", "dez horas trinta minutos"],
    ["10 h 30 s", "dez horas trinta segundos"],
    ["14 h 30 min 15 s", "quatorze horas trinta minutos quinze segundos"],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
  }
})

test("the clock sequence limit is the sequence, not the whole speech", () => {
  // Natural prefix and suffix with punctuation: `Reunião às 10 h 30 amanhã`
  // is the clock 10:30 — a natural suffix after the sequence does not veto
  // it. The boundary comes from the pack data, not from a word heuristic:
  // the sequence continues while the text chains another duration unit
  // (`10 h 30 min` stays a duration), and the shared recognizer decides the
  // rest. Every case is a fixed point and reads the same inline.
  for (const [input, expected] of [
    ["Reunião às 10 h 30 amanhã.", "Reunião às dez horas e trinta minutos amanhã."],
    ["Reunião às 10h30 amanhã.", "Reunião às dez horas e trinta minutos amanhã."],
    ["Reunião às 10 h 30.", "Reunião às dez horas e trinta minutos."],
    ["Às 10 h 30, confirmamos.", "Às dez horas e trinta minutos, confirmamos."],
    ["Saímos 14 h 30 do prédio.", "Saímos quatorze horas e trinta minutos do prédio."],
    ["Dura 5 s 2 min a etapa.", "Dura cinco segundos dois minutos a etapa."],
    ["Use 2 min 5 s no teste.", "Use dois minutos cinco segundos no teste."],
    ["A etapa 500 ms 2 s travou.", "A etapa quinhentos milissegundos dois segundos travou."],
    ["Terminei 10 h 30 min 15 s depois.", "Terminei dez horas trinta minutos quinze segundos depois."],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
    assert.equal(cleanForSpeech(`Use \`${input}\` agora.`), cleanForSpeech(`Use ${input} agora.`), input)
  }
  // Compact and spaced forms read the same valid clock, bare and in a
  // natural sentence.
  for (const [compact, spaced] of [
    ["10h30", "10 h 30"],
    ["14h30", "14 h 30"],
    ["5h15", "5 h 15"],
    ["23h59", "23 h 59"],
    ["Reunião às 10h30 amanhã.", "Reunião às 10 h 30 amanhã."],
    ["Saímos 14h30 do prédio.", "Saímos 14 h 30 do prédio."],
  ]) {
    assert.equal(cleanForSpeech(compact), cleanForSpeech(spaced), compact)
    assert.equal(cleanForSpeech(cleanForSpeech(compact)), cleanForSpeech(compact), compact)
  }
})

test("repeated punctuation converges with its single-mark form: letters, numbers and units", () => {
  // One shared collapse definition runs early (before the punctuation-
  // sensitive passes) and again in the final tidy spacing, and the
  // comma-boundary rule splits a comma before a letter whatever precedes
  // it — so a repeated separator reads the same as a single one, with
  // letters, numbers and units, in speakable cases and no subset excluded.
  for (const [input, expected] of [
    ["10 h 30,,min", "dez horas trinta, min"],
    ["5 s 2,,min", "cinco segundos dois, min"],
    ["teste,,42", "teste, quarenta e dois"],
    ["42,,teste", "quarenta e dois, teste"],
    ["a,,b", "á, bê"],
    ["alpha,,beta,,gamma", "alpha, beta, gamma"],
    ["obs,,chegada", "obs, chegada"],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
    assert.equal(cleanForSpeech(`Use \`${input}\` agora.`), cleanForSpeech(`Use ${input} agora.`), input)
  }
  // Convergence: a repeated mark reads the same as a single one.
  for (const [single, repeated] of [
    ["a,b", "a,,b"],
    ["teste,42", "teste,,42"],
    ["42,teste", "42,,teste"],
    ["alpha,beta", "alpha,,beta"],
    ["obs,chegada", "obs,,chegada"],
    ["10 h 30,min", "10 h 30,,min"],
    ["5 s 2,min", "5 s 2,,min"],
  ]) {
    assert.equal(cleanForSpeech(repeated), cleanForSpeech(single), repeated)
  }
  // Invariants across the family: fixed point, no repeated separator left,
  // and decimals, grouped numbers and sentence punctuation untouched.
  for (const input of ["10 h 30,,min", "5 s 2,,min", "teste,,42", "42,,teste", "a,,b", "alpha,,beta,,gamma", "obs,,chegada", "1,5", "1.000", "1,5 h", "Olá, mundo", "sim, não", "obs.: chegada aprox."]) {
    const speech = cleanForSpeech(input)
    assert.equal(cleanForSpeech(speech), speech, input)
    assert.doesNotMatch(speech, /[,;:]{2}/u, input)
  }
  for (const [input, expected] of [
    ["1,5", "um vírgula cinco"],
    ["1.000", "mil"],
    ["1,5 h", "um vírgula cinco horas"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
  }
})

test("quantity context distinguishes real quantities from digit-ending identifiers", () => {
  // A lone letter after a real quantity is a unit symbol; after an identifier
  // that merely ends in a digit (`file42`, `arquivo.ts:42:7`) it is a letter
  // name. The previous token's kind decides, and the reading is a fixed
  // point either way — the old last-digit check was not.
  for (const [input, expected] of [
    ["5 b", "cinco bits"],
    ["1 h", "uma hora"],
    ["5 km", "cinco quilômetros"],
    ["10-20 kg", "dez a vinte quilogramas"],
    ["file42 b", "file quarenta e dois bê"],
    ["arquivo.ts:42:7 b", "arquivo, quarenta e dois, sete bê"],
    ["job42 s", "jota ó bê quarenta e dois ésse"],
    ["x86 b", "chiz oitenta e seis bê"],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
  }
})

test("only a pure quantity licenses a unit symbol: the previous-context matrix", () => {
  // The supervisor's matrix: a previous context × the symbol. The central
  // numeric-role query on the previous token's FULL source decides: a pure
  // quantity (sign, decimal, grouping, range) licenses the unit; a version,
  // clock, IPv4, decade, compact unit quantity, rate, digit-ending
  // identifier or path never does. The coarse kind `number` covers version,
  // clock, decade and compact quantity alike — it is not a universal
  // license — and the last word alone (`v1.2` -> `2`, `10:30` -> `30`)
  // would destroy the numeric context.
  const unitWord = { b: "bits", s: "segundos", h: "horas", x: "vezes", kg: "quilogramas" }
  const letterReading = { b: "bê", s: "ésse", h: "agá", x: "chiz", kg: "cá gê" }
  for (const [context, role] of [
    ["5 ", "pure quantity"], ["10-20 ", "range"],
    ["v1.2 ", "version"], ["10:30 ", "clock"], ["192.168.0.1 ", "IPv4"],
    ["1990s ", "decade"], ["32GB ", "compact quantity with unit"], ["2MB/s ", "rate"],
    ["file42 ", "digit-ending identifier"], ["src/speech ", "file location"],
  ]) {
    const licenses = role === "pure quantity" || role === "range"
    for (const [symbol, word] of Object.entries(unitWord)) {
      const input = `${context}${symbol}`
      const speech = cleanForSpeech(input)
      assert.equal(cleanForSpeech(speech), speech, input)
      if (licenses) {
        assert.ok(speech.endsWith(word), `${input} (${role}): expected "${word}" in ${JSON.stringify(speech)}`)
      } else {
        // No invented unit: the symbol itself reads by its letter name. A
        // context may legitimately read unit words of its own (a clock says
        // "horas"/"minutos", a rate says "por segundo") — what must not
        // happen is the symbol being consumed as a unit.
        assert.ok(speech.endsWith(letterReading[symbol]), `${input} (${role}): invented a unit for "${symbol}" in ${JSON.stringify(speech)}`)
      }
    }
  }
  // The coarse kind cannot be the license: version, clock, decade, compact
  // quantity and rate all classify as `number` with the language policy,
  // and only the pure quantity licenses the unit symbol.
  const policy = buildTokenPolicy(buildSpeechEngine(pack))
  for (const context of ["v1.2", "10:30", "1990s", "32GB", "2MB/s"]) {
    assert.equal(classifySpeechToken(context, policy).kind, "number", context)
  }
})

test("a prose that is only a list of lone letters reads them by name", () => {
  // The one letter-list decision, shared with sequence context in the
  // classifier entry (`letterListReading` in tokens.ts): a sequence of lone
  // letters reads by its pack names, a curated reading still wins, and
  // Markdown extraction never spells on its own.
  for (const [input, expected] of [
    ["A, E, I, O, U", "á, é, í, ó, ú"],
    ["b c d", "bê cê dê"],
    ["a e i o u", "á é í ó ú"],
    ["K W", "cá dáblio"],
  ]) {
    const speech = cleanForSpeech(input)
    assert.equal(speech, expected, input)
    assert.equal(cleanForSpeech(speech), speech, input)
  }
})

test("every configured dictionary reading is a fixed point", () => {
  const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))
  for (const source of Object.keys(pack.words)) invariants(source)
})

test("full validation and approved texts are fixed points of speech preparation", () => {
  for (const name of ["speech-validation-story.md", "approved-stock-reply.speech.txt", "network-commands-reply.md"]) {
    const input = readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8")
    const prepared = cleanForSpeech(input)
    assert.equal(cleanForSpeech(prepared), prepared, name)
    assert.doesNotMatch(prepared, /[_/\\@#~]|[\uE000-\uF8FF]/u, name)
  }
})
