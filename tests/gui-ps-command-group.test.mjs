import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"

test("native Voice commands share the palette group, composer section and Portuguese titles", () => {
  const source = readFileSync(new URL("../src/gui-ps/entry.ts", import.meta.url), "utf8")
  for (const [id, title] of [
    ["dictate", "Ditar mensagem"],
    ["dictate-and-send", "Ditar e enviar mensagem"],
    ["pause-resume", "Pausar ou retomar leitura"],
    ["toggle-autospeak", "Ligar ou desligar leitura automática"],
  ]) {
    const spec = source.match(new RegExp(`ctx\\.AddCommand\\(\\{\\s*id: "${id}",([\\s\\S]*?)enabled:`))?.[1]
    assert.ok(spec, id)
    assert.ok(spec.includes(`title: "${title}"`), id)
    assert.match(spec, /group: "Voice"/)
    assert.match(spec, /section: "prompt"/)
  }
  assert.match(source, /installReadingShortcut\([^\n]*"Ouvir última resposta ou parar leitura"\)/)
  const reading = readFileSync(new URL("../src/gui-ps/reading-controls.ts", import.meta.url), "utf8")
  assert.match(reading, /id: "read-aloud",\s*title,\s*group: "Voice",\s*section: "prompt",\s*bind: "ctrl\+alt\+a"/)
})
