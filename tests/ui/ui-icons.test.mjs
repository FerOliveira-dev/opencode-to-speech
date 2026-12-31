import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const icons = new URL("../../gui/icons/", import.meta.url)

test("muted microphone adds only a diagonal slash to the unchanged microphone", () => {
  const mic = readFileSync(new URL("mic.svg", icons), "utf8").trim()
  const muted = readFileSync(new URL("mic-muted.svg", icons), "utf8").trim()
  assert.equal(muted, mic.replace("</svg>", '<path d="M3 3 21 21"/></svg>'))
})

test("GUI icons have no redundant icon prefix and literal UI references resolve", () => {
  const names = readdirSync(icons).filter((name) => name.endsWith(".svg"))
  assert.deepEqual(names.filter((name) => name.startsWith("icon-")), [])
  for (const file of ["entry.ts", "composer-controls.ts", "reading/controls.ts"]) {
    const source = readFileSync(new URL(`../../src/ui/${file}`, import.meta.url), "utf8")
    const references = [...source.matchAll(/\bicon:\s*"([^"]+)"/g)]
    assert.ok(references.length > 0, file)
    for (const [, name] of references) {
      assert.ok(names.includes(`${name}.svg`), `${file}: ${name}`)
    }
  }
})
