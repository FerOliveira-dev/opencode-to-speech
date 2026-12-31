import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runCommonJs } from "../helpers/build-module.mjs"

const i18n = await runCommonJs({ entryPoints: ["src/ui/i18n.ts"] })
const host = (locale) => ({ I18n: {
  locale: () => locale,
  T: (key, values) => {
    const text = JSON.parse(readFileSync(`gui/locales/${i18n.interfaceLanguage(locale)}.json`, "utf8"))[key]
    if (text === undefined) return key
    return text.replace(/\{\{(\w+)\}\}/g, (match, name) => values?.[name] === undefined ? match : String(values[name]))
  },
  Changed: { Connect() { return { Disconnect() {} } } },
} })

test("English is the default, Brazilian Portuguese uses its catalog, and other languages fall back", () => {
  for (const locale of [undefined, "", "en", "en-US", "fr", "es-419"]) {
    assert.equal(i18n.interfaceLanguage(locale), "en")
  }
  for (const locale of ["pt-BR", "pt_br", " PT-br "]) {
    assert.equal(i18n.interfaceLanguage(locale.trim().toLowerCase()), "pt-BR")
    assert.equal(i18n.translate(host(locale), "settings.title"), "Voz")
  }
  assert.equal(i18n.translate(host("en"), "settings.title"), "Voice")
  assert.equal(i18n.translate(host("fr"), "settings.title"), "Voice")
  assert.equal(i18n.translate({}, "command.dictate"), "Dictate text into a message")
})

test("every catalog key has a translation and the same interpolation placeholders", () => {
  const keys = (value) => Object.keys(value)
  const en = JSON.parse(readFileSync("gui/locales/en.json", "utf8"))
  const pt = JSON.parse(readFileSync("gui/locales/pt-BR.json", "utf8"))
  assert.deepEqual(keys(en).sort(), keys(pt).sort())
  const placeholders = (text) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()
  for (const key of keys(en)) {
    assert.ok(pt[key].trim(), key)
    assert.deepEqual(placeholders(en[key]), placeholders(pt[key]), key)
    if (key.startsWith("libraLanguages.")) {
      assert.match(en[key], /^[A-Z]/, key)
      assert.match(pt[key], /^[A-ZÀ-Þ]/, key)
      assert.ok(!/\([^)]*\)/.test(en[key]), key)
      assert.ok(!/\([^)]*\)/.test(pt[key]), key)
    }
    assert.equal(i18n.translate(host("pt-BR"), key), pt[key], key)
    assert.equal(i18n.translate(host("en"), key), en[key], key)
  }
  assert.equal(i18n.translate(host("pt-BR"), "dictation.recording", { engine: "Nemotron" }), "Ditado contínuo — Nemotron")
  assert.equal(i18n.translate(host("en"), "dictation.recording", { engine: "Nemotron" }), "Continuous dictation — Nemotron")
})

test("the runtime follows the host locale and invalidates memos on changes", async () => {
  const core = await runCommonJs({ entryPoints: ["src/ui/runtime.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, { require: () => ({}) })
  let locale = "en"
  let version = 0
  const listeners = []
  const ctx = {
    services: { I18n: {
      locale: () => locale,
      T: (key) => i18n.translate(host(locale), key),
      Changed: { Connect: (fn) => { listeners.push(fn); return { Disconnect: () => {} } } },
    } },
    CreateSignal: () => ({ Version: () => version, Fire: () => version++ }),
  }
  const rt = core.createRuntime(ctx)
  assert.equal(rt.i18n.t("settings.title"), "Voice")
  assert.equal(rt.i18n.t("settings.enabled.title"), "Enable the voice plugin")
  locale = "pt-BR"
  listeners[0]()
  assert.equal(version, 1)
  assert.equal(rt.i18n.locale(), "pt-BR")
  assert.equal(rt.i18n.t("settings.enabled.title"), "Ativar plugin de voz")
  assert.equal(rt.i18n.t("dictation.send"), "Transcrever e enviar")
  rt.disposeLocale()
})

test("a locale-only host without I18n.Changed still renders in English", async () => {
  const ctx = { services: { I18n: { locale: () => "en", T: (key) => key } }, CreateSignal: () => ({ Version: () => 0, Fire() {} }) }
  const rt = (await runCommonJs({ entryPoints: ["src/ui/runtime.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, { require: () => ({}) })).createRuntime(ctx)
  assert.equal(rt.i18n.t("dictation.keep"), "Keep text")
  rt.disposeLocale()
})

test("the host LocaleInfo drives the language and the English fallback never wins over pt-BR", () => {
  const en = JSON.parse(readFileSync("gui/locales/en.json", "utf8"))
  // The host has no pt-BR catalog file: I18n.T falls back to locales/en.json.
  const host = { I18n: {
    Locale: () => ({ id: "pt-BR", tag: "pt-BR", name: "Português (Brasil)", direction: "ltr" }),
    T: (key) => en[key] ?? key,
    Changed: { Connect() { return { Disconnect() {} } } },
  } }
  assert.equal(i18n.translate(host, "settings.enabled.title"), "Ativar plugin de voz")
  assert.equal(i18n.translate(host, "dictation.send"), "Transcrever e enviar")
  // An id without the region still maps to our pt-BR copy.
  const hostPt = { I18n: { Locale: () => ({ id: "pt", tag: "pt", name: "Português", direction: "ltr" }), T: (key) => en[key] ?? key } }
  assert.equal(i18n.translate(hostPt, "settings.enabled.title"), "Ativar plugin de voz")
  // An English interface keeps the host text.
  const hostEn = { I18n: { Locale: () => ({ id: "en", tag: "en-US", name: "English", direction: "ltr" }), T: (key) => en[key] ?? key } }
  assert.equal(i18n.translate(hostEn, "settings.enabled.title"), "Enable the voice plugin")
})

test("the runtime finds I18n through ctx.GetService when the services map lacks it", async () => {
  const core = await runCommonJs({ entryPoints: ["src/ui/runtime.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, { require: () => ({}) })
  const en = JSON.parse(readFileSync("gui/locales/en.json", "utf8"))
  const I18n = { Locale: () => ({ id: "pt-BR", tag: "pt-BR" }), T: (key) => en[key] ?? key, Changed: { Connect: () => ({ Disconnect() {} }) } }
  const ctx = {
    services: {},
    GetService: (name) => name === "I18n" ? I18n : undefined,
    CreateSignal: () => ({ Version: () => 0, Fire() {} }),
  }
  const rt = core.createRuntime(ctx)
  assert.equal(rt.i18n.locale(), "pt-BR")
  assert.equal(rt.i18n.t("settings.title"), "Voz")
  rt.disposeLocale()
})

test("params are interpolated whether the host applies them or returns a raw template", () => {
  // A host may resolve T without filling {{name}}; translate must still interpolate.
  const rawHost = { I18n: { locale: () => "pt-BR", T: (key) => key === "dictation.recording" ? "Ditado contínuo — {{engine}}" : key } }
  assert.equal(i18n.translate(rawHost, "dictation.recording", { engine: "Nemotron" }), "Ditado contínuo — Nemotron")
  // With no host at all, the bundled English catalog is the fallback and is interpolated too.
  assert.equal(i18n.translate({}, "dictation.recording", { engine: "Nemotron" }), "Continuous dictation — Nemotron")
  assert.equal(i18n.translate({}, "errors.save", { error: "boom" }), "Could not save voice settings: boom")
})
