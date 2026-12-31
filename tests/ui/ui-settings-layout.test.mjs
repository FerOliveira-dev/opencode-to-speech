import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { prepareCommonJs } from "../helpers/build-module.mjs"

async function load(path) {
  const prepared = await prepareCommonJs({
    entryPoints: [path], external: ["@opencode/plugin", "@opencode/ui"],
  })
  const ui = new Proxy({}, { get: (_, type) => (...args) => {
    const props = typeof args[0] === "object" ? args[0] : args[1] || {}
    return { type, props, children: args.slice(1).flat().filter(child => child && typeof child === "object") }
  } })
  return prepared.run({
    task: {
      spawn: (fn) => {
        const pending = Promise.resolve().then(fn)
        pending.catch(() => {})
        return pending
      },
      wait: async () => {},
    },
    require: name => name === "@opencode/ui" ? ui : {},
  })
}
const { normalizeSettings } = await load("src/settings/schema.ts")
const { createSettingsPage } = await load("src/ui/settings/page.ts")

function fixture(options = {}) {
  const changes = []
  const catalog = JSON.parse(readFileSync(`gui/locales/${options.locale ?? "en"}.json`, "utf8"))

  const rt = {
    i18n: { locale: () => options.locale ?? "en", t: key => catalog[key] ?? key },
    settings: normalizeSettings({}),
    S: {}, sig: { Version: () => 1 }, refresh() {},
    rpc: async (method) => {
      if (method === "listGpus") return { gpus: [] }
      if (method === "listLibraVoices") return {
        presets: ["nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam"].map(id => ({
          id, label: id, gender: "", language: "pt",
        })),
      }
      if (method === "localModelInstallStatus") {
        return {
          setup: { supported: true, libraReady: false, nemotronReady: false },
          nemotronSupported: true,
          job: { component: "", phase: "idle", message: "", details: "" },
        }
      }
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
  const ctx = { CreateEditor(initial) {
    let value = initial
    return {
      Changed: { Connect() {} }, Version: () => 1, Focused: () => false,
      Text: () => value, SetText: next => { value = next },
    }
  } }
  rt.refresh = () => {}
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
  const { tree } = fixture()
  const lists = new Map()
  walk(tree, node => { if (node.type === "settingsList") lists.set(node.props.key, node) })
  assert.equal(lists.has("list-setup"), false)
  const inside = (key, model) => {
    const matches = []
    walk(lists.get(key), node => { if (node.props.key === `model-install-${model}`) matches.push(node) })
    return matches.length
  }
  assert.equal(inside("list-stt", "nemotron"), 1)
  assert.equal(inside("list-stt", "libra"), 0)
  assert.equal(inside("list-tts", "libra"), 1)
  assert.equal(inside("list-tts", "nemotron"), 0)
})

test("dictation sounds switch persists independently of STT and TTS settings", () => {
  const page = fixture()
  const find = () => {
    let found
    walk(page.render(), node => { if (node.props.key === "dictation-sounds-switch") found = node })
    return found
  }
  const beforeStt = JSON.stringify(page.rt.settings.stt)
  const beforeTts = JSON.stringify(page.rt.settings.tts)
  assert.equal(find().type, "switch")
  assert.equal(find().props.checked, true)
  find().props.onChange({ checked: false })
  assert.equal(page.changes.at(-1).dictationSounds, false)
  assert.equal(page.changes.at(-1).stt, undefined)
  assert.equal(page.changes.at(-1).tts, undefined)
  assert.equal(find().props.checked, false)
  assert.equal(JSON.stringify(page.rt.settings.stt), beforeStt)
  assert.equal(JSON.stringify(page.rt.settings.tts), beforeTts)
  find().props.onChange({ checked: true })
  assert.equal(find().props.checked, true)
})

test("enabled and STT sections keep their row order", () => {
  const { tree } = fixture()
  const keysOf = (key) => {
    let list
    walk(tree, node => { if (node.props.key === key) list = node })
    return list.children.map(node => node.props.key)
  }
  assert.deepEqual(keysOf("list-enabled"), ["row-enabled"])
  assert.deepEqual(keysOf("list-stt"), ["model-install-nemotron", "row-stt-language", "row-dictation-sounds", "row-stt-mic"])
})

test("voice and style selectors display presentable labels without changing their values", async () => {
  for (const locale of ["en", "pt-BR"]) {
    const page = fixture({ locale })
    await new Promise(setImmediate)
    page.rt.refresh = page.render
    let voiceSelect
    let styleSelect
    walk(page.render(), node => {
      if (node.props.key === "tts-voice-select") voiceSelect = node
      if (node.props.key === "tts-style-select") styleSelect = node
    })
    assert.deepEqual(Array.from(voiceSelect.props.options, option => option.value), [
      "nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam",
    ])
    assert.deepEqual(Array.from(voiceSelect.props.options, option => option.label), [
      "Nina", "Sofia", "Aliya", "Maya", "Omar", "Jon", "Bob", "Sam",
    ])
    assert.equal(voiceSelect.props.value, "aliya")
    voiceSelect.props.onChange({ value: "sofia" })
    assert.equal(page.rt.settings.tts.voice, "sofia")
    const natural = locale === "en" ? "Natural (no mode)" : "Natural (sem modo)"
    assert.equal(styleSelect.props.options[0].label, natural)
    assert.equal(styleSelect.props.options[1].label, locale === "en" ? "Cheerful and upbeat" : "Alegre e animada")
    assert.equal(styleSelect.props.options[1].value, "cheerful and upbeat")
    assert.ok(styleSelect.props.options.every(option => /^[A-ZÀ-Þ]/.test(option.label)))
  }
})

test("Libra language options show localized names and preserve their synthesis codes", async () => {
  const expected = {
    en: { pt: "Portuguese", auto: "Automatic", en: "English", de: "German", fr: "French", es: "Spanish",
      it: "Italian", ru: "Russian", ja: "Japanese", ko: "Korean", zh: "Chinese", hi: "Hindi",
      pa: "Punjabi", ar: "Arabic", id: "Indonesian", bn: "Bengali", ur: "Urdu" },
    "pt-BR": { pt: "Português", auto: "Automático", en: "Inglês", de: "Alemão", fr: "Francês", es: "Espanhol",
      it: "Italiano", ru: "Russo", ja: "Japonês", ko: "Coreano", zh: "Chinês", hi: "Hindi",
      pa: "Panjabi", ar: "Árabe", id: "Indonésio", bn: "Bengali", ur: "Urdu" },
  }
  for (const locale of ["en", "pt-BR"]) {
    const page = fixture({ locale })
    await new Promise(setImmediate)
    page.rt.refresh = page.render
    let select
    walk(page.render(), node => { if (node.props.key === "tts-language-select") select = node })
    assert.deepEqual(Array.from(select.props.options, option => option.value), [
      "pt", "auto", "en", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur",
    ])
    assert.deepEqual(Array.from(select.props.options, option => option.label), Array.from(
      ["pt", "auto", "en", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur"],
      value => expected[locale][value],
    ))
    assert.equal(select.props.value, "pt")
    assert.ok(select.props.options.every(option => !/^[a-z]{2}$/.test(option.label)))
    select.props.onChange({ value: "fr" })
    assert.equal(page.rt.settings.tts.libraLanguage, "fr")
    assert.equal(page.rt.settings.tts.libraStyle, "cheerful and upbeat")
    assert.equal(page.rt.settings.tts.voice, "aliya")
  }
})

test("Voice selects align to the right without changing their native controls", () => {
  const { tree, changes } = fixture()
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
  assert.ok(count >= 8, "STT and TTS selects must share the same alignment")
})

test("text fields sit below full-width headings and descriptions", () => {
  const { tree } = fixture()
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
  assert.ok(count >= 2)
})

test("fresh voice settings select a cheerful mode and a zero-second gap", () => {
  const page = fixture()
  const controls = new Map()
  walk(page.tree, node => {
    if (node.type === "select") controls.set(node.props.key, node)
  })
  const style = controls.get("tts-style-select")
  const gap = controls.get("tts-gap-select")
  assert.equal(style.props.value, "cheerful and upbeat")
  assert.equal(gap.props.value, "0")
  assert.equal(gap.props.options[0].value, "0")
  assert.equal(page.rt.settings.tts.libraGap, 0)
  assert.match(JSON.parse(readFileSync("gui/locales/en.json", "utf8"))["settings.gap.description"], /Default: 0 seconds/)
  assert.match(JSON.parse(readFileSync("gui/locales/pt-BR.json", "utf8"))["settings.gap.description"], /Padrão: 0 segundos/)
})

test("Nemotron language selector offers model languages and defaults to automatic detection", () => {
  const page = fixture()
  let language
  walk(page.tree, node => { if (node.props.key === "stt-language-select") language = node })
  assert.ok(language)
  assert.notEqual(language.props.disabled, true)
  assert.equal(language.props.value, "auto")
  assert.equal(language.props.options[0].value, "auto")
  assert.equal(language.props.options[0].label, "Automatic")
  assert.ok(language.props.options.some(option => option.value === "pt-BR"))
  language.props.onChange({ value: "pt-BR" })
  assert.equal(page.rt.settings.stt.nemotronLanguage, "pt-BR")
  const source = readFileSync("tools/nemotron-local/dictate.py", "utf8")
  assert.match(source, /language = sys\.argv\[2\] if len\(sys\.argv\) > 2 else "auto"/)
  assert.match(source, /configure_stream\(stream, language\)/)
})
