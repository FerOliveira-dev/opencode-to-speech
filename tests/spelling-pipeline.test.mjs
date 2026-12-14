import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { build } from "esbuild"

const [{ buildSpeechEngine, renderSpellings }, { expandPaths }] = await Promise.all(
  ["src/speech/pronunciations.ts", "src/speech/paths.ts"].map(async (entry) => {
    const bundled = await build({ entryPoints: [entry], bundle: true, platform: "node", format: "esm", write: false })
    return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`)
  }),
)
const pack = JSON.parse(readFileSync(new URL("../src/speech/lang/pt-BR.json", import.meta.url), "utf8"))

function engineFor(patterns) {
  return buildSpeechEngine({ ...pack, words: {}, patterns })
}

function prepare(text, engine) {
  const paths = expandPaths(text, (segment, transform) => renderSpellings(segment, engine, transform))
  return renderSpellings(paths, engine).replace(/\s+/g, " ").replace(/ +([,.;:!?])/g, "$1").trim()
}

test("spelling declarations survive punctuation rewrites without term-specific code", () => {
  for (const [source, spelling] of [
    ["qzz", "QZZ"],
    ["h2o", "H2O"],
    ["http", "HTTP"],
    ["abcxyzlong", "ABCXYZLONG"],
  ]) {
    // Neither inline:true nor a special phase is needed for marked spellings.
    for (const phase of ["before", "after"]) {
      const engine = engineFor([{ source: `\\.${source}(?![\\p{L}\\p{N}_])`, spelling, phase }])
      const spoken = [...spelling].map((letter) => pack.letters[letter] ?? pack.digits[letter]).join(" ")
      for (const input of [source, source.toUpperCase(), source[0].toUpperCase() + source.slice(1)]) {
        assert.equal(prepare(`.${input}`, engine), spoken)
        assert.equal(prepare(`arquivo.${input}`, engine), `arquivo ${spoken}`)
        assert.equal(prepare(`pasta/arquivo.${input}`, engine), `arquivo ${spoken}`)
        assert.equal(prepare(`pasta\\arquivo.${input}`, engine), `arquivo ${spoken}`)
        assert.equal(prepare(`https://example.com/arquivo.${input}`, engine), `arquivo ${spoken}`)
        assert.equal(prepare(`rota /api/arquivo.${input}`, engine), `rota api arquivo ${spoken}`)
        assert.equal(prepare(`arquivo.${input} está pronto.`, engine), `arquivo ${spoken} está pronto.`)
      }
    }
  }
})

test("explicit spellings take priority over extension omission with original offsets", () => {
  const engine = engineFor([
    { source: "\\.ts(?![\\p{L}\\p{N}_])", spelling: "TS", phase: "after" },
    { source: "\\.qzz(?![\\p{L}\\p{N}_])", spelling: "QZZ", phase: "after" },
  ])
  for (const [input, expected] of [
    ["pasta/arquivo.ts", "arquivo tê ésse"],
    ["pasta/arquivo.test.ts", "arquivo test tê ésse"],
    ["pasta/arquivo.qzz.ts", "arquivo quê zê zê tê ésse"],
    ["pasta/arquivo.qzz.js", "arquivo quê zê zê"],
    ["pasta/arquivo.ts:42:7", "arquivo tê ésse, 42, 7"],
    ["pasta/arquivo.js", "arquivo"],
    ["https://example.com/arquivo.qzz.ts?q=ignored", "arquivo quê zê zê tê ésse"],
  ]) assert.equal(prepare(input, engine), expected, input)
})

test("spelling protection only applies to path segments that will be spoken", () => {
  const engine = engineFor([{ source: "\\.qzz(?![\\p{L}\\p{N}_])", spelling: "QZZ", phase: "after" }])
  for (const [input, expected] of [
    ["pasta.qzz/arquivo.js", "arquivo"],
    ["https://host.qzz/arquivo.js?q=.qzz#part.qzz", "arquivo"],
    ["https://host.qzz?q=.qzz", ""],
    ["pasta/arquivo.qzzExtra", "arquivo qzzExtra"],
    ["pasta/arquivo.qzz_suffix", "arquivo qzz suffix"],
    ["pasta/arquivo.qzzé", "arquivo qzzé"],
  ]) assert.equal(prepare(input, engine), expected, input)
})

test("marked spellings are not limited to extension patterns or uppercase input", () => {
  const engine = engineFor([
    { source: "(?<![\\p{L}\\p{N}_])tag-id(?![\\p{L}\\p{N}_])", spelling: "E2E", phase: "after" },
    { source: "\\{code\\}", spelling: "GGML", phase: "before" },
  ])
  assert.equal(prepare("tag-id está pronto.", engine), "é dois é está pronto.")
  assert.equal(prepare("TAG-ID está pronto.", engine), "é dois é está pronto.")
  assert.equal(prepare("pasta/tag-id.js", engine), "é dois é")
  assert.equal(prepare("{code}", engine), "gê gê ême éle")
  assert.equal(prepare("rota /api/{code}", engine), "rota api gê gê ême éle")
  assert.equal(prepare("tag-idextra", engine), "tag-idextra")
})

test("spelling output always comes from the pack and does not add pauses", () => {
  const engine = buildSpeechEngine({
    ...pack,
    letters: { ...pack.letters, Q: "quê personalizado" },
    words: {},
    patterns: [{ source: "\\.q2q", spelling: "Q2Q", phase: "after" }],
  })
  assert.equal(prepare("arquivo.q2q pronto.", engine), "arquivo quê personalizado dois quê personalizado pronto.")
  assert.equal(prepare("arquivo.q2q, pronto.", engine), "arquivo quê personalizado dois quê personalizado, pronto.")
})

test("marked spellings span route separators before segment splitting", () => {
  for (const phase of ["before", "after"]) {
    const engine = engineFor([
      { source: "(?<![\\p{L}\\p{N}_])tag[/\\\\]id(?![\\p{L}\\p{N}_])", spelling: "E2E", phase },
      { source: "(?<![\\p{L}\\p{N}_])group[/\\\\]code(?![\\p{L}\\p{N}_])", spelling: "GGML", phase },
    ])
    for (const separator of ["/", "\\"]) {
      for (const [input, expected] of [
        ["rota /api/tag/id", "rota api é dois é"],
        ["rota /api/TAG/Id/details", "rota api é dois é details"],
        ["rota /tag/id/group/code", "rota é dois é gê gê ême éle"],
        ["rota /api/tag/identifier", "rota api tag identifier"],
        ["rota /api/mytag/id", "rota api mytag id"],
        ["branch feature/tag/id", "branch feature é dois é"],
      ]) assert.equal(prepare(input.replaceAll("/", separator), engine), expected, input)
    }
    assert.equal(prepare("rota /api/tag/id, pronto.", engine), "rota api é dois é, pronto.")
  }
})

test("cross-segment spellings cannot revive discarded path or URL source", () => {
  const engine = engineFor([
    { source: "tag/id", spelling: "E2E", phase: "after" },
    { source: "host/arquivo", spelling: "GGML", phase: "after" },
    { source: "arquivo\\.js\\?tag/id", spelling: "HTTP", phase: "after" },
  ])
  for (const [input, expected] of [
    ["tag/id", "id"],
    ["pasta/tag/id", "id"],
    ["pasta/tag/id.js", "id"],
    ["https://host/tag/id.js", "id"],
    ["https://host/arquivo.js", "arquivo"],
    ["https://host/arquivo.js?tag/id", "arquivo"],
    ["https://host/arquivo.js#tag/id", "arquivo"],
    ["https://tag/id", "id"],
  ]) assert.equal(prepare(input, engine), expected, input)
})

test("an empty spelling table leaves the usual path and lowercase rules unchanged", () => {
  const engine = engineFor([])
  assert.equal(prepare("pasta/arquivo.ts", engine), "arquivo")
  assert.equal(prepare("pasta/.config", engine), "config")
  assert.equal(prepare("id pr http cpp q5", engine), "id pr http cpp q5")
})
