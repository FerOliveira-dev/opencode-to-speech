import assert from "node:assert/strict"
import { test } from "node:test"
import { runCommonJs } from "../helpers/build-module.mjs"
import { interfaceI18n } from "../helpers/i18n.mjs"

const module = { exports: await runCommonJs({ entryPoints: ["src/ui/dictation/enter.ts"] }) }

function fixture() {
  const state = {
    enabled: true, active: true, delivery: "send", composing: false,
    picker: null, dialog: false, focused: true, empty: true,
    target: "session:local:test",
  }
  const calls = []
  let command
  let enter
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
    Focus: () => { calls.push(["focus"]); state.focused = true },
    Text: () => state.empty ? "" : "Mensagem",
  }
  module.exports.installDictationEnter({
    sig: { Version: () => 0 },
    i18n: interfaceI18n("pt-BR"),
    settings: { get enabled() { return state.enabled } },
    ctx: { AddCommand: (spec) => { if (spec.bind === "enter") enter = spec; else command = spec } },
    S: {
      Composer, Dialog: { AnyOpen: () => state.dialog },
      Commands: { Run: (id) => { calls.push(["command", id]); return true } },
    },
  }, dictate)
  return { state, dictate, calls, command, enter, Composer }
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
test("plain Enter is not registered as a competing native send command", () => {
  const f = fixture()
  assert.equal(f.enter, undefined)
  assert.deepEqual(f.calls, [])
})

for (const [key, value] of [
  ["enabled", false], ["active", false], ["delivery", null],
  ["composing", true], ["picker", "model"], ["dialog", true],
  ["target", ""],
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

test("Ctrl+Alt+S focuses the active composer and finishes an ongoing recording", () => {
  const { command, dictate, state, calls } = fixture()
  dictate.state.phase = "recording"
  state.focused = false
  assert.equal(command.enabled(), true)
  command.run()
  assert.deepEqual(calls, [["focus"], ["finish", true]])
})

test("Ctrl+Alt+S starts without composer focus and preserves existing text", () => {
  const { command, state, calls, Composer } = fixture()
  state.focused = false
  state.empty = false
  assert.equal(command.enabled(), true)
  assert.deepEqual(calls, [])
  command.run()
  assert.deepEqual(calls, [["focus"], ["start", false]])
  assert.equal(Composer.Text(), "Mensagem")
})

test("Ctrl+Alt+S resumes dictation with existing text on contract 1.21 hosts", () => {
  const { command, Composer, state, calls } = fixture()
  delete Composer.IsEmpty
  assert.equal(command.enabled(), true)
  state.empty = false
  assert.equal(command.enabled(), true)
  command.run()
  assert.deepEqual(calls, [["start", false]])
})

test("Ctrl+Alt+S starts dictation when the composer is not empty", () => {
  const { command, state, calls } = fixture()
  state.empty = false
  assert.equal(command.enabled(), true)
  command.run()
  command.run()
  assert.deepEqual(calls, [["start", false]])
})

for (const [key, value] of [["enabled", false], ["target", ""]]) {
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
