import assert from "node:assert/strict"
import { test } from "node:test"
import { readFileSync } from "node:fs"
import { runCommonJs } from "../helpers/build-module.mjs"

const catalogs = JSON.parse(readFileSync(new URL("../../gui/locales/en.json", import.meta.url), "utf8"))
test("native Voice commands use the interface catalog and keep their command group and section", async () => {
  const commands = new Map(), menus = new Map(), pages = new Map()
  const { createRuntime } = await runCommonJs({ entryPoints: ["src/ui/runtime.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, { require: () => ({}) })
  const rt = createRuntime({ services: { I18n: { locale: () => "en", T: key => catalogs[key] ?? key } }, CreateSignal: () => ({ Version: () => 0, Fire() {} }) })
  rt.settings.enabled = true
  const setup = await runCommonJs({ entryPoints: ["src/ui/entry.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, {
    require: () => ({ defineWindow: fn => fn }),
    task: { spawn() {}, wait: () => new Promise(() => {}) },
  })
  const ctx = {
    id: "voice", CreateSignal: () => ({ Version: () => 0, Fire() {} }), CreateEditor: (initial) => { let value = initial; return { Changed: { Connect() {} }, Version: () => 0, Focused: () => false, Text: () => value, SetText: next => { value = next } } },
    services: { ...rt.S, I18n: { locale: () => "en", T: key => catalogs[key] ?? key }, Server: { OnEvent: () => ({ Connect: () => ({ Disconnect() {} }) }) }, Composer: { Text: () => "", Active: () => true }, Sessions: { Routed: () => ({ id: "session" }) }, Tabs: { List: () => [] }, Commands: { Keybind: () => undefined }, Audio: { StartCaptureAsync: async () => null } }, AddCommand: spec => commands.set(spec.id, spec),
    AddSlot: spec => ({ Refresh() {}, Withdraw() {} }),
    AddComposerPill: () => ({ Withdraw() {} }),
    AddMenuItem: spec => menus.set(spec.id, spec), AddSettingsPage: spec => pages.set(spec.id, spec),
  }
  setup(ctx)
  for (const [id, key] of [["dictate", "command.dictate"], ["dictate-and-send", "command.dictate-and-send"], ["pause-resume", "command.pause-resume"], ["toggle-autospeak", "command.toggle-autospeak"], ["dictation-enter", "command.dictationEnter"], ["read-aloud", "command.readLastOrStop"]]) {
    const command = commands.get(id)
    assert.ok(command, id)
    assert.equal(command.title, catalogs[key], id)
    assert.equal(command.group, "Voice")
    assert.equal(command.section, "prompt")
  }
  assert.equal(pages.get("voice").title, catalogs["settings.title"])
  assert.equal(pages.get("voice").description, catalogs["settings.description"])
  rt.disposeLocale()
})
