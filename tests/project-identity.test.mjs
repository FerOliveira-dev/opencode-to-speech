import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8")

test("project identity preserves origin and copyright without a fork title", async () => {
  for (const path of ["README.md", "README.pt-BR.md"]) {
    const text = await read(path)
    assert.equal(text.split("\n")[0], "# OpenCode to Speech")
    assert.match(text, /NakamuraIA\/opencode-plugin-voice/)
    assert.match(text, /\]\(PROJECT\.md\)/)
    assert.doesNotMatch(text, /FORK\.md/)
  }
  const license = await read("LICENSE")
  assert.match(license, /Copyright \(c\) 2026 NakamuraIA/)
  assert.match(license, /Copyright \(c\) 2026 FerOliveira/)
})

test("package metadata and worker test command describe the current engine", async () => {
  const pkg = JSON.parse(await read("package.json"))
  assert.ok(pkg.keywords.includes("libra-tts"))
  assert.ok(pkg.keywords.includes("whisper"))
  assert.ok(!pkg.keywords.some((word) => /edge|kitsune|kokoro|pocket/i.test(word)))
  assert.equal(pkg.scripts["test:libra"], "node --test tests/libra.test.mjs")
  assert.equal(pkg.scripts["test:pocket"], undefined)
})

test("both settings interfaces describe Libra rather than a removed engine", async () => {
  for (const path of ["src/gui/settings-page.tsx", "src/gui-ps/settings-view.ts"]) {
    const text = await read(path)
    assert.match(text, /Libra TTS: síntese local e offline/)
    assert.doesNotMatch(text, /kokoro|kitsune|pocket|edge-tts/i)
  }
})
