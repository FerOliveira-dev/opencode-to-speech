import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

async function load(path) {
  const bundle = await build({
    entryPoints: [path], bundle: true, platform: "node", format: "cjs", write: false,
    external: ["@opencode/plugin", "@opencode/ui"],
  })
  const module = { exports: {} }
  const ui = new Proxy({}, { get: (_, type) => (...args) => {
    const props = typeof args[0] === "object" ? args[0] : args[1] || {}
    return { type, props, children: args.slice(1).flat().filter(child => child && typeof child === "object") }
  } })
  runInNewContext(bundle.outputFiles[0].text, {
    module, exports: module.exports, task: { spawn() {} },
    require: name => name === "@opencode/ui" ? ui : {},
  })
  return module.exports
}
const { normalizeSettings } = await load("src/settings.ts")
const { createSettingsPage } = await load("src/gui-ps/settings-view.ts")

function fixture(provider) {
  const changes = []
  const rt = {
    settings: normalizeSettings({ stt: { provider } }),
    S: {}, sig: { Version: () => 1 }, refresh() {},
    patch: patch => changes.push(patch),
  }
  const ctx = { CreateEditor(initial) {
    let value = initial
    return {
      Changed: { Connect() {} }, Version: () => 1, Focused: () => false,
      Text: () => value, SetText: next => { value = next },
    }
  } }
  const page = createSettingsPage(ctx, rt)
  const tree = page.render({ Memo: (_key, _version, build) => build() })
  return { tree, changes }
}

function walk(node, visit) {
  if (!node || !node.type) return
  visit(node)
  for (const child of node.children) walk(child, visit)
}

for (const provider of ["whisper", "openrouter", "groq", "local"]) {
  test(`Voice selects align to the right without changing their native controls (${provider})`, () => {
    const { tree, changes } = fixture(provider)
    let count = 0
    walk(tree, node => {
      if (node.type !== "row" || !node.props.key?.endsWith("-select-align")) return
      count++
      assert.equal(node.props.justify, "end")
      assert.equal(node.props.align, "center")
      assert.equal(node.props.w, undefined, "do not reserve a fixed column beside descriptions")
      assert.ok(node.props.maxW > 0)
      assert.equal(node.props.shrink, true)
      const select = node.children[0]
      assert.equal(select.type, "select")
      assert.equal(select.props.w, undefined, "native trigger must size to its label")
      assert.ok(Array.isArray(select.props.options))
      assert.equal(typeof select.props.onChange, "function")
      if (select.props.key === "tts-volume-select") {
        select.props.onChange({ value: "50" })
        assert.equal(changes.at(-1).tts.volume, 50)
      }
    })
    assert.ok(count >= 10, "STT and TTS selects must share the same alignment")
  })

  test(`text fields sit below full-width headings and descriptions (${provider})`, () => {
    const { tree } = fixture(provider)
    let count = 0
    function check(node, ancestors = []) {
      if (!node?.type) return
      if (node.type === "field") {
        count++
        assert.equal(node.props.w, "full")
        assert.equal(node.props.shrink, true)
        const row = [...ancestors].reverse().find(parent => parent.props.key?.startsWith("row-"))
        assert.equal(row.type, "col", `${node.props.key} must not sit beside its description`)
        assert.equal(row.props.w, "full")
        assert.equal(row.children[0].type, "col")
        assert.equal(row.children[0].props.w, "full")
        assert.equal(row.children[0].children.length, 2)
        assert.ok(row.children[0].children.every(child => child.type === "text"), "heading has no side control")
      }
      for (const child of node.children) check(child, [...ancestors, node])
    }
    check(tree)
    assert.ok(count >= 5)
  })
}
