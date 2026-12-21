import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/reading-controls.ts"], bundle: true,
  platform: "node", format: "cjs", write: false,
  external: ["@opencode/plugin", "@opencode/ui"],
})
const module = { exports: {} }
runInNewContext(bundle.outputFiles[0].text, {
  module, exports: module.exports,
  require: name => name === "@opencode/ui" ? {
    row: (props, children) => ({ ...props, children }),
    iconButton: props => props,
    text: (text, props) => ({ text, ...props }),
    keybind: props => props,
    tooltip: (_props, children) => ({ ...children[0], tooltip: children[1] }),
  } : {},
})
const { renderReadingControl, installReadingShortcut } = module.exports

function fixture() {
  const calls = []
  const player = {
    state: { phase: "idle" },
    active() { return this.state.phase !== "idle" },
    stop() { calls.push("stop"); this.state.phase = "idle" },
  }
  const readings = {
    state: { active: undefined, waiting: [] },
    autoCancel: () => calls.push("cancel-live"),
    clear() { calls.push("clear"); this.state.active = undefined; this.state.waiting = [] },
  }
  const toggle = { key: "voice-autospeak" }
  const render = (enabled = true) => [toggle, renderReadingControl(player, readings, () => calls.push("read-last"), enabled, "voice.read-aloud")].filter(Boolean)
  return { calls, player, readings, render, toggle }
}

test("idle speaker reads the last response", () => {
  const { render, toggle, calls } = fixture()
  assert.equal(render().length, 2)
  assert.equal(render()[0], toggle)
  assert.equal(render()[1].icon, "speaker")
  assert.equal(render()[1].label, "Ouvir última resposta")
  assert.equal(render()[1].tooltip.children[0].text, "Ouvir última resposta")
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

for (const phase of ["planning", "speaking", "paused", "error"]) {
  test(`stop remains available during ${phase}, without a matching footer`, () => {
    const { render, player, calls } = fixture()
    player.state.phase = phase
    const buttons = render()
    assert.equal(buttons[0].key, "voice-autospeak")
    assert.equal(buttons[1].key, "voice-stop-reading")
    assert.equal(buttons[1].icon, "stop")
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

test("Ctrl+Alt+A reads the last response and stops on the next press, even in editable fields", () => {
  const { player, readings, calls } = fixture()
  let command
  const rt = {
    ctx: { AddCommand: spec => { command = spec } },
    sig: { Version() {} },
    settings: { enabled: true },
    S: { Sessions: { Routed: () => ({ id: "session" }) } },
  }
  installReadingShortcut(rt, player, readings, () => {
    calls.push("read-last")
    player.state.phase = "planning"
  }, "Ouvir última resposta")
  assert.equal(command.bind, "ctrl+alt+a")
  assert.equal(command.editable, true)
  assert.equal(command.enabled(), true)
  command.run()
  command.run()
  assert.deepEqual(calls, ["read-last", "cancel-live", "clear", "stop"])
  rt.settings.enabled = false
  assert.equal(command.enabled(), false)
  command.run()
  assert.equal(calls.length, 4)
  player.state.phase = "speaking"
  assert.equal(command.enabled(), true, "stop stays available even after disabling reading")
})
