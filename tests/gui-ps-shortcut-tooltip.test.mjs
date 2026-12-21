import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/shortcut-tooltip.ts"], bundle: true,
  platform: "node", format: "cjs", write: false,
  external: ["@opencode/plugin", "@opencode/ui"],
})
const module = { exports: {} }
runInNewContext(bundle.outputFiles[0].text, {
  module, exports: module.exports,
  require: name => name === "@opencode/ui" ? {
    iconButton: props => ({ type: "button", ...props }),
    tooltip: (props, children) => ({ ...props, children }),
    row: (props, children) => ({ ...props, children }),
    text: text => ({ text }),
    keybind: props => props,
  } : {},
})
const { shortcutIconButton } = module.exports

for (const display of ["⌃⌥S", "Ctrl+Alt+S", "⇧⌘K", "Ctrl+K Ctrl+C"]) {
  test(`tooltip resolves the current command rather than reparsing ${display}`, () => {
    const node = shortcutIconButton({ key: "dictate", help: "Ditar", keybind: "voice.dictation-enter" }, display)
    const chip = node.children[1].children[1]
    assert.equal(chip.command, "voice.dictation-enter")
    assert.equal(chip.keys, undefined)
    assert.equal(node.children[1].children[0].text, "Ditar")
    assert.equal(node.children[0].keybind, undefined)
  })
}

test("a tooltip without a command retains its literal binding", () => {
  const node = shortcutIconButton({ key: "literal", help: "Ação" }, "ctrl+alt+w")
  assert.equal(node.children[1].children[0].text, "Ação")
  assert.equal(node.children[1].children[1].keys, "ctrl+alt+w")
})

test("an unbound command does not show a shortcut chip", () => {
  const node = shortcutIconButton({ key: "none", help: "Ditar", keybind: "voice.dictation-enter" }, "none")
  assert.equal(node.type, "button")
  assert.equal(node.help, "Ditar")
})
