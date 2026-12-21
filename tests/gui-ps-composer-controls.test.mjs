import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/composer-controls.ts"], bundle: true,
  platform: "node", format: "cjs", write: false,
  external: ["@opencode/plugin", "@opencode/ui"],
})

const module = { exports: {} }
runInNewContext(bundle.outputFiles[0].text, {
  module,
  exports: module.exports,
  require: (name) => {
    if (name === "@opencode/ui") return ui()
    if (name === "@opencode/plugin") return {}
    throw new Error(`unexpected require: ${name}`)
  },
})

function ui() {
  return {
    iconButton(props) {
      return { type: "button", key: props.key, ...props }
    },
    text: (text, props) => ({ type: "text", text, ...props }),
    keybind: props => ({ type: "keybind", ...props }),
    tooltip: (_props, children) => ({ ...children[0], tooltip: children[1] }),
    box: (props, children) => ({ ...children[0], onTooltipHover: props.onHover }),
    row(props, ...children) {
      const flat = []
      for (const child of children) {
        if (Array.isArray(child)) flat.push(...child.filter(Boolean))
        else if (child) flat.push(child)
      }
      return { type: "row", ...props, children: flat }
    },
  }
}

function view() {
  const memos = []
  return {
    memos,
    Memo(key, version, factory) {
      memos.push({ key, version })
      return factory()
    },
  }
}

function fixture(options = {}) {
  const events = []
  const state = { phase: "idle", level: 0, target: "", pending: null, progress: "" }
  let target = options.target ?? "session:local:a"
  let version = 1
  let slotSpec
  const dictate = {
    state,
    target: () => target,
    toggle: (send) => events.push(["toggle", send]),
    finish: (send) => events.push(["finish", send]),
    discard: () => events.push(["discard"]),
    retry: () => events.push(["retry"]),
  }
  const settings = { enabled: options.enabled ?? true }
  const rt = {
    settings,
    sig: { Version: () => version, Fire: () => { version++ } },
    S: { Composer: { Focus: () => events.push(["focus"]) } },
    ctx: {
      id: "voice",
      AddComposerPill(spec) {
        events.push(["add", spec.id])
        return { Withdraw() { events.push(["withdraw", spec.id]) } }
      },
      AddSlot(spec) {
        slotSpec = spec
        events.push(["add-slot", spec.id, spec.at, spec.order])
        return { Refresh() { events.push(["refresh-slot"]) }, Withdraw() { events.push(["withdraw-slot"]) } }
      },
    },
  }
  module.exports.installComposerControls(rt, dictate, options.reading)
  const render = (v = view()) => ({ nodes: slotSpec.render(v), memos: v.memos })
  return { rt, state, events, dictate, settings, render, route: (next) => { target = next }, bumpVersion: () => { version++ } }
}

const buttonsOf = (nodes) => nodes.type === "row" ? nodes.children : [nodes].filter(Boolean)
const byKey = (nodes, key) => buttonsOf(nodes).find((node) => node.key === key)
const invalidations = (events) => events.filter((event) => event[0] === "add")
const actions = (events) => events.filter((event) => ["toggle", "finish", "discard", "retry", "focus"].includes(event[0]))

test("reading stop is directly beside the dictation microphone and invalidates the native toolbar", () => {
  const calls = []
  const player = { active: () => playing, stop: () => { playing = false; calls.push("stop") } }
  let playing = false
  const readings = {
    state: { active: undefined, waiting: [] },
    autoCancel: () => calls.push("cancel-live"),
    clear: () => calls.push("clear"),
  }
  const { render, rt, events, state } = fixture({ reading: { player, readings } })
  rt.refreshComposer()
  assert.equal(byKey(render().nodes, "voice-stop-reading"), undefined)
  const before = invalidations(events).length
  playing = true
  rt.refreshComposer()
  assert.equal(invalidations(events).length, before + 1)
  let buttons = buttonsOf(render().nodes)
  assert.equal(buttons[0].key, "voice-stop-reading")
  assert.equal(buttons[1].key, "voice-mic")
  state.phase = "recording"
  buttons = buttonsOf(render().nodes)
  assert.equal(buttons[0].key, "voice-stop-reading")
  assert.equal(buttons[1].key, "voice-mic")
  buttons[0].onPress()
  assert.deepEqual(calls, ["cancel-live", "clear", "stop"])
  rt.refreshComposer()
  assert.equal(byKey(render().nodes, "voice-stop-reading"), undefined)
})

test("idle reading speaker sits beside the microphone and reads the last response", () => {
  let reads = 0
  const reading = {
    player: { active: () => false },
    readings: { state: { active: undefined, waiting: [] } },
    readLast: () => { reads++ },
    canReadLast: () => true,
  }
  const { render } = fixture({ reading })
  const buttons = buttonsOf(render().nodes)
  assert.equal(buttons[0].key, "voice-read-last")
  assert.equal(buttons[1].key, "voice-mic")
  assert.equal(buttons[0].icon, "speaker")
  assert.equal(buttons[0].tooltip.children[1].command, "voice.read-aloud")
  assert.equal(buttons[1].tooltip.children[1].command, "voice.dictation-enter")
  assert.equal(buttons[1].tooltip.children[0].text, "Ditar")
  buttons[0].onPress()
  assert.equal(reads, 1)
})

test("hover refreshes rich keycap tooltips even when toolbar state is unchanged", () => {
  const { render, rt, events } = fixture()
  rt.refreshComposer()
  const before = invalidations(events).length
  byKey(render().nodes, "voice-mic").onTooltipHover()
  assert.equal(invalidations(events).length, before + 1)
})

test("the dictation controls are a composer.toolbar slot", () => {
  const { events } = fixture()
  assert.deepEqual(events.find((event) => event[0] === "add-slot"), ["add-slot", "composer-dictation", "composer.toolbar", 20])
})

test("idle exposes the dictation action inside a row", () => {
  const { render, events } = fixture()
  const { nodes } = render()
  assert.equal(nodes.type, "row")
  assert.equal(events.some((event) => event[0] === "add"), false, "installing must not churn composer epochs")
  const mic = byKey(nodes, "voice-mic")
  assert.ok(mic)
  assert.equal(mic.label, "Ditar")
  assert.equal(mic.icon, "mic")
  mic.onPress()
  assert.deepEqual(actions(events), [["toggle", false], ["focus"]])
})

test("recording exposes cancel, transcribe and send on the routed conversation", () => {
  const { render, state, events } = fixture()
  state.phase = "recording"
  state.target = "session:local:a"
  const mic = byKey(render().nodes, "voice-mic")
  assert.equal(mic.pressed, true)
  assert.equal(mic.variant, "danger")
  assert.equal(mic.label, "Cancelar gravação")
  const transcribe = byKey(render().nodes, "voice-transcribe")
  assert.ok(transcribe)
  const send = byKey(render().nodes, "voice-send")
  assert.ok(send)
  render().nodes.children.find((node) => node.key === "voice-mic").onPress()
  render().nodes.children.find((node) => node.key === "voice-transcribe").onPress()
  render().nodes.children.find((node) => node.key === "voice-send").onPress()
  assert.deepEqual(actions(events), [["discard"], ["focus"], ["finish", false], ["focus"], ["finish", true], ["focus"]])
})

test("another conversation hides finish and retry for audio it does not own", () => {
  const { render, state, events, route } = fixture()
  state.phase = "recording"
  state.target = "session:local:a"
  route("session:local:b")
  assert.equal(byKey(render().nodes, "voice-transcribe"), undefined)
  assert.equal(byKey(render().nodes, "voice-send"), undefined)
  byKey(render().nodes, "voice-mic").onPress()
  assert.deepEqual(actions(events), [["discard"], ["focus"]])

  state.phase = "error"
  state.pending = { audioBase64: "x", target: "session:local:a", submit: false, inserted: false }
  const mic = byKey(render().nodes, "voice-mic")
  assert.equal(mic.disabled, true)
  assert.equal(mic.label, "Volte à conversa original")
})

test("busy phases disable the action while progress is shown", () => {
  const { render, state } = fixture()
  for (const phase of ["starting", "transcribing", "sending"]) {
    state.phase = phase
    state.progress = "Preparando áudio…"
    const mic = byKey(render().nodes, "voice-mic")
    assert.equal(mic.disabled, true)
    assert.equal(mic.label, "Preparando áudio…")
    assert.equal(mic.onPress, undefined)
  }
})

test("retained audio exposes retry and discard", () => {
  const { render, state, events } = fixture()
  state.phase = "error"
  state.pending = { audioBase64: "x", target: "session:local:a", submit: false, inserted: false }
  assert.equal(byKey(render().nodes, "voice-mic").label, "Tentar novamente")
  assert.ok(byKey(render().nodes, "voice-discard"))
  byKey(render().nodes, "voice-mic").onPress()
  byKey(render().nodes, "voice-discard").onPress()
  assert.deepEqual(actions(events), [["retry"], ["focus"], ["discard"], ["focus"]])
})

test("disabled plugin or missing composer renders nothing", () => {
  const disabled = fixture({ enabled: false })
  assert.equal(disabled.render().nodes, null)
  const { route, render } = fixture()
  route("")
  assert.equal(render().nodes, null)
})

test("refreshComposer bumps composer epochs only when the toolbar changes", () => {
  const { rt, state, settings, events } = fixture()
  rt.refreshComposer()
  assert.equal(invalidations(events).length, 1)
  rt.refreshComposer()
  assert.equal(invalidations(events).length, 1, "same inputs must not churn the composer")
  state.phase = "recording"
  rt.refreshComposer()
  assert.equal(invalidations(events).length, 2)
  const before = events.length
  state.level = 0.5
  rt.refreshComposer()
  assert.equal(events.length, before, "level ticks are cosmetic and must not invalidate")
  settings.enabled = false
  rt.refreshComposer()
  assert.equal(invalidations(events).length, 3)
})
