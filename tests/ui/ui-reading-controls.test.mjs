import assert from "node:assert/strict"
import { test } from "node:test"
import { runCommonJs } from "../helpers/build-module.mjs"

const module = { exports: await runCommonJs({ entryPoints: ["src/ui/reading/controls.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, {
  require: name => name === "@opencode/ui" ? {
    row: (props, children) => ({ ...props, children }),
    iconButton: props => props,
    text: (text, props) => ({ text, ...props }),
    keybind: props => props,
    tooltip: (_props, children) => ({ ...children[0], tooltip: children[1] }),
  } : {},
}) }
const { renderReadingControl, installReadingShortcut } = module.exports
const labels = {
  "reading.lastReply": "Read the last reply",
  "reading.stopAll": "Stop all playback",
  "command.readLastOrStop": "Read the last reply or stop playback",
  "errors.remoteSession": "Voice unavailable in remote sessions.",
}
const runtime = (locale = "en") => ({ i18n: { t: (key) => labels[key] ?? key }, locale })

function fixture(locale = "en") {
  const rt = runtime(locale), calls = []
  const player = { state: { phase: "idle" }, active() { return this.state.phase !== "idle" }, stop() { calls.push("stop"); this.state.phase = "idle" } }
  const readings = { state: { active: undefined, waiting: [] }, autoCancel() { calls.push("cancel-live") }, clear() { calls.push("clear"); this.state.active = undefined; this.state.waiting = [] } }
  const toggle = { key: "voice-autospeak" }
  const render = (enabled = true) => [toggle, renderReadingControl(rt, player, readings, () => calls.push("read-last"), enabled, "voice.read-aloud")].filter(Boolean)
  return { rt, calls, player, readings, render, toggle }
}

test("idle speaker reads the last response", () => {
  const { render, calls } = fixture()
  assert.equal(render().length, 2)
  assert.equal(render()[1].label, "Read the last reply")
  assert.equal(render()[1].tooltip.children[0].text, "Read the last reply")
  assert.equal(render()[1].tooltip.children[1].command, "voice.read-aloud")
  render()[1].onPress()
  assert.deepEqual(calls, ["read-last"])
})

test("idle speaker cannot read when the plugin is disabled or there is no session", () => {
  const { render, calls } = fixture()
  assert.equal(render(false)[1].disabled, true)
  render(false)[1].onPress()
  assert.deepEqual(calls, [])
})

test("a remote session explains the stand-down in the speaker label and tooltip", () => {
  const { player, readings } = fixture()
  const rt = {
    i18n: { t: (key) => labels[key] ?? key },
    S: { Sessions: { Routed: () => ({ id: "s1", serverId: "http://dev.example:4096" }) }, Tabs: { List: () => [] } },
  }
  const button = renderReadingControl(rt, player, readings, () => {}, false, "voice.read-aloud")
  assert.equal(button.disabled, true)
  assert.equal(button.label, "Voice unavailable in remote sessions.")
  assert.equal(button.tooltip.children[0].text, "Voice unavailable in remote sessions.")
})

for (const phase of ["planning", "speaking", "paused", "error"]) {
  test(`stop remains available during ${phase}, without a matching footer`, () => {
    const { render, player, calls } = fixture()
    player.state.phase = phase
    const buttons = render()
    assert.equal(buttons[1].key, "voice-stop-reading")
    assert.equal(buttons[1].label, "Stop all playback")
    assert.equal(buttons[1].tooltip.children[1].command, "voice.read-aloud")
    assert.notEqual(buttons[1].disabled, true)
    buttons[1].onPress()
    assert.deepEqual(calls, ["cancel-live", "clear", "stop"])
    assert.equal(render()[1].icon, "speaker")
  })
}

test("pending lookups and queued intermediate answers remain cancellable", () => {
  const { render, readings, calls } = fixture()
  readings.state.active = { source: { messageID: "step-2" } }
  readings.state.waiting = [{ source: { messageID: "step-3" } }]
  render()[1].onPress()
  assert.deepEqual(calls, ["cancel-live", "clear", "stop"])
  assert.equal(render()[1].icon, "speaker")
})

test("a paused queue alone still exposes stop", () => {
  const { render, readings } = fixture()
  readings.state.waiting = [{ source: { messageID: "step-3" } }]
  assert.equal(render()[1].icon, "stop")
})

test("Ctrl+Alt+A reads the last response, stops on the next press and honors the master switch", () => {
  const { player, readings, calls } = fixture()
  let command
  const rt = { i18n: { t: key => labels[key] }, ctx: { AddCommand: spec => { command = spec } }, sig: { Version() {} }, settings: { enabled: true }, S: { Sessions: { Routed: () => ({ id: "session" }) } } }
  installReadingShortcut(rt, player, readings, () => {
    calls.push("read-last"); player.state.phase = "planning"
  })
  assert.equal(command.bind, "ctrl+alt+a")
  assert.equal(command.editable, true)
  assert.equal(command.enabled(), true)
  command.run()
  command.run()
  assert.deepEqual(calls, ["read-last", "cancel-live", "clear", "stop"])
  rt.settings.enabled = false
  assert.equal(command.enabled(), false)
  command.run()
  assert.equal(calls.length, 4, "a disabled command does nothing")
  player.state.phase = "speaking"
  assert.equal(command.enabled(), true, "stop stays available even after disabling reading")
})

test("the reading command resolves its localized title at lookup time, not registration time", () => {
  const { player, readings } = fixture()
  let command
  const localLabels = { ...labels }
  const rt = { i18n: { t: key => localLabels[key] }, ctx: { AddCommand: spec => { command = spec } }, sig: { Version() {} }, settings: { enabled: true }, S: { Sessions: { Routed: () => ({ id: "session" }) } } }
  installReadingShortcut(rt, player, readings, () => {})
  assert.equal(command.title, "Read the last reply or stop playback")
  localLabels["command.readLastOrStop"] = "Ler a última resposta ou parar"
  assert.equal(command.title, "Ler a última resposta ou parar")
})
