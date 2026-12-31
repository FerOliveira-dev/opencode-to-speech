import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8")

test("project identity credits the author without inherited fork text", async () => {
  const readme = await read("README.md")
  assert.equal(readme.split("\n")[0], "# OpenCode to Speech")
  assert.doesNotMatch(readme, /opencode-plugin-voice|FORK\.md/)
  const license = await read("LICENSE")
  assert.match(license, /Copyright \(c\) 2026 Fernando Oliveira/)
})

test("package metadata and worker test command describe the current local engines", async () => {
  const pkg = JSON.parse(await read("package.json"))
  assert.equal(pkg.name, "opencode-to-speech")
  assert.equal(pkg.repository.url, "git+https://github.com/FerOliveira-dev/opencode-to-speech.git")
  const lock = JSON.parse(await read("package-lock.json"))
  assert.equal(lock.name, pkg.name)
  assert.equal(lock.packages[""].name, pkg.name)
  assert.ok(pkg.keywords.includes("libra-tts"))
  assert.ok(pkg.keywords.includes("nemotron"))
  assert.ok(!pkg.keywords.some((word) => /whisper|edge|kitsune|kokoro|pocket/i.test(word)))
  assert.equal(pkg.scripts.test, "node --experimental-strip-types --test --test-concurrency=1 \"tests/**/*.test.{mjs,ts}\"")
})

test("remote setup, server and GUI use the same project identity", async () => {
  const setup = await read("setup.sh")
  assert.match(setup, /PLUGIN_NAME="opencode-to-speech"/)
  assert.match(setup, /PLUGIN_SPEC="github:FerOliveira-dev\/opencode-to-speech#main"/)
  assert.match(await read("src/server/plugin.ts"), /id: "opencode-to-speech"/)
  assert.match(await read("gui/plugin.toml"), /id = "opencode-to-speech"/)
  for (const path of ["src/server/rpc.ts", "src/ui/runtime.ts", "gui/init.js"]) {
    const source = await read(path)
    assert.ok(source.includes('"opencode-to-speech.rpc"'), path)
  }
  assert.ok((await read("README.md")).includes(
    "curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh",
  ))
})

test("native settings describe the local Libra and Nemotron engines", async () => {
  const page = await read("src/ui/settings/page.ts")
  assert.doesNotMatch(page, /whisper|kokoro|kitsune|pocket|edge-tts|openrouter|groq/i)
  const en = JSON.parse(await read("gui/locales/en.json"))
  const pt = JSON.parse(await read("gui/locales/pt-BR.json"))
  // The section titles that used to be hardcoded in the settings page now live in the catalog.
  assert.equal(pt["settings.libraSection"], "Libra TTS (leitura em voz alta)")
  assert.equal(pt["settings.nemotronSection"], "Nemotron local (ditado)")
  const engineText = [
    en["settings.libraSection"], en["settings.nemotronSection"], en["settings.description"],
    pt["settings.libraSection"], pt["settings.nemotronSection"], pt["settings.description"],
    en["models.libra.description"], en["models.nemotron.description"],
    pt["models.libra.description"], pt["models.nemotron.description"],
  ].join("\n")
  assert.match(engineText, /Libra TTS/)
  assert.match(engineText, /Nemotron/)
  assert.doesNotMatch(engineText, /whisper|kokoro|kitsune|pocket|edge-tts|openrouter|groq/i)
})
