import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const ui = new Proxy({}, { get: (_, type) => (...args) => {
  if (typeof args[0] === "string") {
    return { type, props: args[1] || {}, children: [args[0]] }
  }
  const props = typeof args[0] === "object" && args[0] !== null ? args[0] : args[1] || {}
  return { type, props, children: args.slice(1).flat().filter(child => child && typeof child === "object") }
} })

async function load(path) {
  const prepared = await prepareCommonJs({
    entryPoints: [path], external: ["@opencode/plugin", "@opencode/ui"],
  })
  return prepared.run({
    task: { spawn() {} },
    require: name => name === "@opencode/ui" ? ui : {},
  })
}
const { normalizeSettings } = await load("src/settings.ts")
const { createSettingsPage } = await load("src/gui-ps/settings-view.ts")

function fixture(provider) {
  const changes = []
  const rt = {
    settings: normalizeSettings({ stt: { provider } }),
    S: {}, sig: { Version: () => 1 }, refresh() {},
    patch: patch => {
      changes.push(patch)
      rt.settings = normalizeSettings({
        ...rt.settings, ...patch,
        stt: { ...rt.settings.stt, ...patch.stt },
        tts: { ...rt.settings.tts, ...patch.tts },
      })
    },
  }
  const ctx = { CreateEditor(initial) {
    let value = initial
    const listeners = []
    return {
      Changed: { Connect(fn) { listeners.push(fn) } }, Version: () => 1, Focused: () => false,
      Text: () => value, SetText: next => { value = next },
      emit(next) { value = next; for (const fn of listeners) fn(next) },
    }
  } }
  const page = createSettingsPage(ctx, rt)
  const render = () => page.render({ Memo: (_key, _version, build) => build() })
  return { tree: render(), changes, render, rt }
}

function walk(node, visit) {
  if (!node || !node.type) return
  visit(node)
  for (const child of node.children) walk(child, visit)
}

test("model installation lives inside STT and TTS, never in a separate setup section", () => {
  const { tree } = fixture("whisper")
  const lists = new Map()
  walk(tree, node => { if (node.type === "settingsList") lists.set(node.props.key, node) })
  assert.equal(lists.has("list-setup"), false)
  const inside = (key, model) => {
    const matches = []
    walk(lists.get(key), node => { if (node.props.key === `model-install-${model}`) matches.push(node) })
    return matches.length
  }
  assert.equal(inside("list-stt", "whisper"), 1)
  assert.equal(inside("list-stt", "nemotron"), 0)
  assert.equal(inside("list-tts", "libra"), 1)
  assert.equal(inside("list-stt", "libra"), 0)
  assert.equal(inside("list-tts", "nemotron"), 0)
})

test("Voice exposes a dedicated conversation model selector and saves its choice", () => {
  const { tree, changes, render } = fixture("whisper")
  let select
  walk(tree, node => { if (node.props.key === "conversation-model-select") select = node.props })
  assert.ok(select)
  assert.equal(select.label, "Modelo da conversa")
  select.onChange({ value: "provider/model" })
  assert.equal(changes.at(-1).tts.conversationModel, "provider/model")
  let selected
  walk(render(), node => { if (node.props.key === "conversation-model-select") selected = node.props.value })
  assert.equal(selected, "provider/model")
})

test("Voice exposes a switch to turn live conversation sounds off and saves it", () => {
  const { tree, changes, render } = fixture("whisper")
  let toggle
  walk(tree, node => { if (node.props.key === "switch-conversation-sounds") toggle = node.props })
  assert.ok(toggle)
  assert.equal(toggle.checked, true)
  assert.equal(toggle.label, "Efeitos sonoros da conversa")
  toggle.onChange({ checked: false })
  assert.equal(changes.at(-1).tts.liveSounds, false)
  let selected
  walk(render(), node => { if (node.props.key === "switch-conversation-sounds") selected = node.props.checked })
  assert.equal(selected, false)
})

test("conversation model description sits above a full-width selector", () => {
  const { tree } = fixture("nemotron")
  let row
  walk(tree, node => { if (node.props.key === "row-conversation-model") row = node })
  assert.equal(row.type, "col")
  assert.equal(row.props.w, "full")
  assert.equal(row.children[0].props.w, "full")
  assert.ok(row.children[0].children.every(child => child.type === "text"))
  const select = row.children[1]
  assert.equal(select.type, "select")
  assert.equal(select.props.key, "conversation-model-select")
  assert.equal(select.props.w, "full")
})

test("conversation model picker filters inside its own dropdown popover", async () => {
  const prepared = await prepareCommonJs({
    entryPoints: ["src/gui-ps/settings-view.ts"],
    external: ["@opencode/plugin", "@opencode/ui"],
  })
  const changes = []
  const tasks = []
  const popovers = new Map()
  const toggles = []
  let closes = 0
  let open = false
  const models = [
    { id: "claude-opus-5.6", providerID: "github-copilot", name: "Claude Opus 5.6", enabled: true },
    { id: "claude-sonnet-5.6", providerID: "openrouter", name: "Claude Sonnet 5.6", enabled: true },
    { id: "Gemma4-26B-A4B", providerID: "llama-cpp", name: "Gemma 4 26B A4B", enabled: true },
  ]
  const rt = {
    settings: normalizeSettings({ stt: { provider: "nemotron" } }),
    S: {
      Server: { RequestAsync: async () => ({ ok: true, json: { data: models } }) },
      Popover: {
        Toggle(options) { toggles.push(options); open = true },
        Close() { closes++; open = false },
        IsOpen(id) { return id === "conversation-model-picker" && open },
      },
    },
    sig: { Version: () => 1 }, refresh() {},
    rpc: async (method) => {
      if (method === "listGpus") return { gpus: [] }
      if (method === "listModels") return { models: [] }
      if (method === "listVoices") return { voices: [] }
      throw new Error(`unexpected RPC: ${method}`)
    },
    patch: patch => {
      changes.push(patch)
      rt.settings = normalizeSettings({
        ...rt.settings, ...patch,
        stt: { ...rt.settings.stt, ...patch.stt },
        tts: { ...rt.settings.tts, ...patch.tts },
      })
    },
  }
  const ctx = {
    CreateEditor(initial) {
      let value = initial
      const listeners = []
      return {
        Changed: { Connect(fn) { listeners.push(fn) } }, Version: () => 1, Focused: () => false,
        Text: () => value, SetText: next => { value = next },
        Focus() {},
        emit(next) { value = next; for (const fn of listeners) fn(next) },
      }
    },
    AddPopover(definition) {
      popovers.set(definition.id, definition)
      return { Withdraw() { popovers.delete(definition.id) } }
    },
  }
  const page = prepared.run({
    task: { spawn(fn) { tasks.push(fn) } },
    require: name => name === "@opencode/ui" ? ui : {},
  }).createSettingsPage(ctx, rt)
  const renderPage = () => page.render({ Memo: (_key, _version, build) => build() })
  renderPage()
  while (tasks.length) await tasks.shift()()
  const tree = renderPage()
  let trigger
  walk(tree, node => { if (node.props.key === "conversation-model-trigger") trigger = node })
  assert.ok(trigger)
  assert.equal(trigger.props.role, "button")
  assert.equal(trigger.props.w, "full")
  assert.equal(trigger.children[0].props.key, "conversation-model-trigger-label")
  assert.equal(trigger.children[0].children[0], "Modelo atual")
  let inlineFilter
  walk(tree, node => { if (node.props.key === "field-conversationModelFilter") inlineFilter = node })
  assert.equal(inlineFilter, undefined, "the filter lives inside the dropdown, not above it")
  trigger.props.onPress()
  assert.equal(toggles.length, 1)
  assert.equal(toggles[0].id, "conversation-model-picker")
  assert.equal(toggles[0].anchorKey, "conversation-model-trigger")
  const popover = popovers.get("conversation-model-picker")
  assert.ok(popover)
  const renderPopover = () => popover.render({ Memo: (_key, _version, build) => build() }, {})
  const optionLabels = (menu) => {
    const labels = []
    walk(menu, node => {
      if (node.type === "row" && node.props.key?.startsWith("conversation-model-option-")) labels.push(node.props.label)
    })
    return labels
  }
  let menu = renderPopover()
  assert.deepEqual(optionLabels(menu), [
    "Modelo atual",
    "Claude Opus 5.6 · github-copilot",
    "Claude Sonnet 5.6 · openrouter",
    "Gemma 4 26B A4B · llama-cpp",
  ])
  const filterEditor = () => {
    let field
    walk(menu, node => { if (node.props.key === "field-conversationModelFilter") field = node })
    assert.ok(field)
    return field.props.editor
  }
  filterEditor().emit("claude")
  menu = renderPopover()
  assert.deepEqual(optionLabels(menu), [
    "Modelo atual",
    "Claude Opus 5.6 · github-copilot",
    "Claude Sonnet 5.6 · openrouter",
  ])
  filterEditor().emit("claude sonnet")
  menu = renderPopover()
  assert.deepEqual(optionLabels(menu), ["Modelo atual", "Claude Sonnet 5.6 · openrouter"])
  filterEditor().emit("modelo inexistente")
  menu = renderPopover()
  assert.deepEqual(optionLabels(menu), ["Modelo atual"])
  let empty
  walk(menu, node => { if (node.props.key === "conversation-model-empty") empty = node })
  assert.ok(empty)
  filterEditor().emit("gemma")
  menu = renderPopover()
  let gemma
  walk(menu, node => { if (node.props.key === "conversation-model-option-llama-cpp/Gemma4-26B-A4B") gemma = node })
  assert.ok(gemma)
  gemma.props.onPress()
  assert.equal(changes.at(-1).tts.conversationModel, "llama-cpp/Gemma4-26B-A4B")
  assert.ok(closes >= 1)
  let updated
  walk(renderPage(), node => { if (node.props.key === "conversation-model-trigger-label") updated = node })
  assert.equal(updated.children[0], "Gemma 4 26B A4B · llama-cpp")
  trigger.props.onPress()
  menu = renderPopover()
  assert.equal(optionLabels(menu).length, 4, "reopening resets the filter")
  page.dispose()
  assert.equal(popovers.has("conversation-model-picker"), false)
})

for (const provider of ["whisper", "nemotron", "openrouter", "groq", "local"]) {
  test(`only the selected local STT model offers installation (${provider})`, () => {
    const { tree } = fixture(provider)
    const models = []
    walk(tree, node => {
      if (node.props.key?.startsWith("model-install-")) models.push(node.props.key)
    })
    assert.deepEqual(models, [
      ...(["whisper", "nemotron"].includes(provider) ? [`model-install-${provider}`] : []),
      "model-install-libra",
    ])
  })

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

test("Nemotron language selector offers model languages and defaults to automatic detection", () => {
  for (const provider of ["whisper", "nemotron", "openrouter", "groq", "local"]) {
    const page = fixture(provider)
    const { tree } = page
    let language
    walk(tree, node => { if (node.props.key === "stt-language-select") language = node })
    assert.ok(language, provider)
    if (provider === "nemotron") {
      assert.notEqual(language.props.disabled, true)
      assert.equal(language.props.value, "auto")
      assert.equal(language.props.options[0].value, "auto")
      assert.equal(language.props.options[0].label, "Automático")
      assert.ok(language.props.options.some(option => option.value === "pt-BR"))
      language.props.onChange({ value: "pt-BR" })
      assert.equal(page.rt.settings.stt.nemotronLanguage, "pt-BR")
    } else {
      assert.notEqual(language.props.disabled, true)
      assert.notEqual(language.props.value, undefined)
    }
  }
  const source = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.match(source, /language = sys\.argv\[2\] if len\(sys\.argv\) > 2 else "auto"/)
  assert.match(source, /configure_stream\(stream, language\)/)
})

test("changing the provider replaces the install control instead of listing both models", () => {
  const page = fixture("whisper")
  let select
  walk(page.tree, node => { if (node.props.key === "stt-provider-select") select = node.props })
  for (const provider of ["nemotron", "groq", "whisper"]) {
    select.onChange({ value: provider })
    const models = []
    walk(page.render(), node => {
      if (node.props.key?.startsWith("model-install-")) models.push(node.props.key)
    })
    assert.deepEqual(models, [
      ...(["whisper", "nemotron"].includes(provider) ? [`model-install-${provider}`] : []),
      "model-install-libra",
    ])
  }
})
