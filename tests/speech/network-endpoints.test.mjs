import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { importCode } from "../helpers/build-module.mjs"

const { cleanForSpeech, splitForSpeech, normalizeForSpeech, registerSpeechPack, classifySpeechToken, buildTokenPolicy, buildSpeechEngine } = await importCode(`
  export { cleanForSpeech, splitForSpeech, normalizeForSpeech } from "./src/reading/synthesis"
  export { registerSpeechPack, buildSpeechEngine } from "./src/speech/pronunciations"
  export { buildTokenPolicy } from "./src/speech/policy"
  export { classifySpeechToken } from "./src/speech/tokens"
`)
const pack = JSON.parse(readFileSync(new URL("../../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

const number = (value) => normalizeForSpeech(value)

/** The canonical endpoint reading: every octet, the configured port label, the port. */
function endpoint(address, port, label = pack.units.port) {
  const octets = address.split(".").map(number).join(" ponto ")
  const spokenPort = number(port)
  return label ? `${octets} ${label} ${spokenPort}` : `${octets} ${spokenPort}`
}

/** Full preparation contract: bare, inline, sentence context, fixed point and chunks. */
function both(input, expected) {
  for (const text of [input, `\`${input}\``]) {
    assert.equal(cleanForSpeech(text), expected, text)
    assert.equal(splitForSpeech(text).join(" "), expected.replace(/\s+/g, " "), text)
    assert.equal(cleanForSpeech(expected), expected, `idempotence: ${text}`)
  }
}

test("an IPv4 endpoint keeps every octet, the port label and surrounding punctuation", () => {
  const address = "100.127.226.127"
  const port = "3306"
  both(`${address}:${port}`, endpoint(address, port))
  both(`${address}:${port}.`, `${endpoint(address, port)}.`)
  both(`Use ${address}:${port} agora.`, `Use ${endpoint(address, port)} agora.`)
  both(`Use ${address}:${port}, ok.`, `Use ${endpoint(address, port)}, ó quêi.`)
  both(`(${address}:${port})`, `(${endpoint(address, port)})`)
  both(`“${address}:${port}”`, `“${endpoint(address, port)}”`)
})

test("IPv4 endpoints accept the whole port shape, even outside the valid range", () => {
  both("0.0.0.0:0", endpoint("0.0.0.0", "0"))
  both("255.255.255.255:65535", endpoint("255.255.255.255", "65535"))
  both("10.0.0.1:22", endpoint("10.0.0.1", "22"))
  // An out-of-range value is still the writer's intended port: it keeps the
  // endpoint reading instead of collapsing into one giant number.
  both("100.127.226.127:65536", endpoint("100.127.226.127", "65536"))
  both("100.127.226.127:70000", endpoint("100.127.226.127", "70000"))
})

test("bracketed IPv6 literals announce a glued port and never speak brackets", () => {
  // A standalone `[label]: target` at the start of a line is a Markdown link
  // reference definition (layout, never prose), so the bare endpoint cases run
  // in sentence context and inline code.
  for (const [input, expected] of [
    ["Use [::1]:3306 agora.", "Use um porta três mil trezentos e seis agora."],
    ["Conecte em [2001:db8::1]:8080.", "Conecte em dois mil e um dê bê oito um porta oito mil e oitenta."],
    ["([::1]:3306)", "(um porta três mil trezentos e seis)"],
    ["“[::1]:3306”", "“um porta três mil trezentos e seis”"],
  ]) {
    assert.equal(cleanForSpeech(input), expected, input)
    assert.equal(cleanForSpeech(`\`${input}\``), expected, `inline: ${input}`)
    const speech = cleanForSpeech(input)
    assert.equal(cleanForSpeech(speech), speech, `idempotence: ${input}`)
    assert.equal(splitForSpeech(input).join(" "), speech.replace(/\s+/g, " "), input)
    assert.doesNotMatch(speech, /[\[\]:]/u, input)
  }
  assert.equal(cleanForSpeech("[::1]"), "um")
  assert.equal(cleanForSpeech("`[::1]`"), "um")
  assert.equal(cleanForSpeech("`[::1]:3306`"), "um porta três mil trezentos e seis")
})

test("IPv6 hosts inside URLs keep the address reading and announce the port", () => {
  both("http://[::1]:3306/api", "um porta três mil trezentos e seis api")
  both("http://[2001:db8::1]:8080/api", "dois mil e um dê bê oito um porta oito mil e oitenta api")
  both(
    "http://[::ffff:192.168.0.1]:80/x",
    "éfe éfe éfe éfe cento e noventa e dois ponto cento e sessenta e oito ponto zero ponto um porta oitenta chiz",
  )
})

test("the classifier reads a bracketed IPv6 endpoint as one opaque identifier", () => {
  const identity = (token) => token
  const policy = buildTokenPolicy(buildSpeechEngine(pack), identity)
  const token = classifySpeechToken("[::1]:3306", policy)
  assert.equal(token.kind, "identifier")
  assert.equal(token.opaque, true)
  assert.equal(token.reading, "1 porta 3306")
})

test("several endpoints in one sentence keep their own addresses and ports", () => {
  const first = endpoint("100.127.226.127", "3306")
  const second = endpoint("10.0.0.1", "22")
  both(`100.127.226.127:3306 e 10.0.0.1:22`, `${first} e ${second}`)
})

test("URL hosts announce the port without credentials, query or fragment", () => {
  const address = endpoint("100.127.226.127", "3306")
  both("http://100.127.226.127:3306", address)
  both("http://user:pass@100.127.226.127:3306/db?x=1#y", `${address} dê bê`)
  both(`https://example.com:8080`, `${pack.words.example} ponto com porta ${number("8080")}`)
  both("https://example.com:8080/api", `${pack.words.example} ponto com porta ${number("8080")} api`)
  both("ftp://exemplo.com:21/arquivo", `exemplo ponto com porta ${number("21")} arquivo`)
})

test("the port label is pack data and never leaks to another language", () => {
  for (const language of ["auto", "", "en", "en-US", "es"]) {
    const speech = cleanForSpeech("100.127.226.127:3306", language)
    assert.doesNotMatch(speech, /porta/u, language)
  }
  for (const language of ["pt", "pt-BR", "pt-PT", "pt_BR"]) {
    assert.equal(cleanForSpeech("10.0.0.1:22", language), endpoint("10.0.0.1", "22"), language)
  }
})

test("a divergent pack changes the port reading; an absent label invents nothing", () => {
  try {
    registerSpeechPack("endpoint-divergent", { ...pack, units: { ...pack.units, port: "dois pontos" } })
    assert.equal(
      cleanForSpeech("10.0.0.1:22", "endpoint-divergent"),
      endpoint("10.0.0.1", "22", "dois pontos"),
    )
    registerSpeechPack("endpoint-silent", { ...pack, units: { ...pack.units, port: undefined } })
    assert.equal(cleanForSpeech("10.0.0.1:22", "endpoint-silent"), endpoint("10.0.0.1", "22", ""))
  } finally {
    registerSpeechPack("pt-BR", pack)
  }
})

test("the classifier treats an endpoint as one normalized number token", () => {
  const identity = (token) => token
  const policy = buildTokenPolicy(buildSpeechEngine(pack), identity)
  const token = classifySpeechToken("100.127.226.127:3306", policy)
  assert.equal(token.kind, "number")
  assert.equal(token.reading, "100 ponto 127 ponto 226 ponto 127 porta 3306")
})

test("ordinary colon separators and clocks never announce a network port", () => {
  for (const input of ["build:gui", "type:check", "foo:bar", "10:30", "src/tts.ts:42", "tests/libra-clean.test.mjs:165", "100.127.226.127"]) {
    const speech = cleanForSpeech(input)
    assert.doesNotMatch(speech, /porta/u, input)
  }
})

test("prepared endpoints contain no raw digits, colon or underscore", () => {
  for (const input of [
    "100.127.226.127:3306",
    "http://100.127.226.127:3306/db",
    "https://example.com:8080/api",
    "http://[::1]:3306/api",
  ]) {
    const speech = cleanForSpeech(input)
    assert.doesNotMatch(speech, /\d/u, input)
    assert.doesNotMatch(speech, /[:_]/u, input)
  }
})
