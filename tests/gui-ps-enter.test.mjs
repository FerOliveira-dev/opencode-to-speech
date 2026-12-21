import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/dictation-enter.ts"], bundle: true,
  platform: "node", format: "cjs", write: false,
})
const module = { exports: {} }
runInNewContext(bundle.outputFiles[0].text, { module, exports: module.exports })

function fixture() {
  const state = {
    enabled: true, active: true, delivery: "send", composing: false,
    picker: null, dialog: false, focused: true, empty: true,
    target: "session:local:test",
  }
  const calls = []
  let command
  const dictate = {
    state: { phase: "idle", pending: null, target: state.target },
    target: () => state.target,
    toggle: (submit) => { calls.push(["start", submit]); dictate.state.phase = "starting" },
    finish: (submit) => { calls.push(["finish", submit]); dictate.state.phase = "transcribing" },
  }
  const Composer = {
    Active: () => state.active, Delivery: () => state.delivery,
    Composing: () => state.composing, Picker: () => state.picker,
    Focused: () => state.focused, IsEmpty: () => state.empty,
    Text: () => state.empty ? "" : "Mensagem",
  }
  module.exports.installDictationEnter({
    sig: { Version: () => 0 },
    settings: { get enabled() { return state.enabled } },
    ctx: { AddCommand: (spec) => { command = spec } },
    S: {
      Composer, Dialog: { AnyOpen: () => state.dialog },
      Commands: { Run: (id) => { calls.push(["command", id]); return true } },
    },
  }, dictate)
  return { state, dictate, calls, command, Composer }
}

test("default Ctrl+Alt+S in an empty focused composer starts dictation once", () => {
  const { command, calls } = fixture()
  assert.equal(command.bind, "ctrl+alt+s")
  assert.equal(command.title, "Iniciar ditado ou transcrever e enviar")
  assert.equal(command.group, "Voice")
  assert.equal(command.section, "prompt")
  assert.equal(command.editable, true)
  assert.equal(command.enabled(), true)
  command.run()
  command.run()
  assert.deepEqual(calls, [["start", false]])
})

test("Ctrl+Alt+S during recording transcribes and sends once", () => {
  const { command, calls, dictate } = fixture()
  dictate.state.phase = "recording"
  command.run()
  command.run()
  assert.deepEqual(calls, [["finish", true]])
})

for (const [key, value] of [
  ["enabled", false], ["active", false], ["delivery", null],
  ["composing", true], ["picker", "model"], ["dialog", true],
  ["focused", false], ["empty", false], ["target", ""],
]) {
  test(`Enter retains host behavior when ${key} is ${value}`, () => {
    const { command, calls, state } = fixture()
    state[key] = value
    assert.equal(command.enabled(), false)
    command.run()
    assert.deepEqual(calls, [])
  })
}

test("Enter never sends a recording into a different session", () => {
  const { command, dictate, state, calls } = fixture()
  dictate.state.phase = "recording"
  state.target = "session:local:other"
  assert.equal(command.enabled(), false)
  command.run()
  assert.deepEqual(calls, [])
})

test("Enter in another field cannot finish an ongoing recording", () => {
  const { command, dictate, state } = fixture()
  dictate.state.phase = "recording"
  state.focused = false
  assert.equal(command.enabled(), false)
})

test("contract 1.21 hosts can start from empty text without hijacking nonempty text", () => {
  const { command, Composer, state, calls } = fixture()
  delete Composer.IsEmpty
  assert.equal(command.enabled(), true)
  state.empty = false
  assert.equal(command.enabled(), false)
  assert.equal(command.run(), false)
  assert.deepEqual(calls, [])
})

for (const [key, value] of [["empty", false], ["enabled", false], ["target", ""]]) {
  test(`Enter declines without invoking unsupported prompt.submit when ${key} is ${value}`, () => {
    const { command, state, calls } = fixture()
    state[key] = value
    assert.equal(command.enabled(), false)
    assert.equal(command.run(), false)
    assert.deepEqual(calls, [])
  })
}

for (const phase of ["starting", "transcribing", "sending", "error"]) {
  test(`Enter does not submit while dictation is ${phase}`, () => {
    const { command, dictate, calls } = fixture()
    dictate.state.phase = phase
    command.run()
    assert.deepEqual(calls, [])
  })
}
