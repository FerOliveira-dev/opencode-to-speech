import assert from "node:assert/strict"
import { test } from "node:test"
import { runCommonJs } from "./helpers/build-module.mjs"

// Manual clock for the plugin VM's cooperative tasks: every task.wait parks a
// resolver the test releases by hand, so drift loops are pumped deterministically.
const taskHarness = { waits: [], spawned: 0, errors: [] }
async function pumpDrift(times = 1) {
  for (let index = 0; index < times; index++) {
    const resolve = taskHarness.waits.shift()
    if (!resolve) return false
    resolve(0)
    await new Promise((done) => setImmediate(done))
  }
  return true
}

const module = { exports: await runCommonJs({
  entryPoints: ["src/gui-ps/composer-controls.ts"],
  external: ["@opencode/plugin", "@opencode/ui"],
}, {
  require: (name) => {
    if (name === "@opencode/ui") return ui()
    if (name === "@opencode/plugin") return {}
    throw new Error(`unexpected require: ${name}`)
  },
  task: {
    spawn(fn) {
      taskHarness.spawned++
      Promise.resolve(fn()).catch((error) => taskHarness.errors.push(error))
    },
    wait(_seconds) {
      return new Promise((resolve) => taskHarness.waits.push(resolve))
    },
  },
}) }

function ui() {
  return {
    hex: value => value,
    loader: props => ({ type: "loader", ...props }),
    iconButton(props) {
      return { type: "button", key: props.key, ...props }
    },
    text: (text, props) => ({ type: "text", text, ...props }),
    keybind: props => ({ type: "keybind", ...props }),
    tooltip: (_props, children) => ({ ...children[0], tooltip: children[1] }),
    box: (props, children = []) => props.onHover
      ? ({ ...children[0], onTooltipHover: props.onHover })
      : ({ type: "box", ...props, children }),
    row(props, ...children) {
      const flat = []
      for (const child of children) {
        if (Array.isArray(child)) flat.push(...child.filter(Boolean))
        else if (child) flat.push(child)
      }
      return { type: "row", ...props, children: flat }
    },
    col(props, ...children) {
      const flat = []
      for (const child of children) {
        if (Array.isArray(child)) flat.push(...child.filter(Boolean))
        else if (child) flat.push(child)
      }
      return { type: "col", ...props, children: flat }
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
  const fires = []
  const state = { phase: "idle", level: 0, target: "", pending: null, progress: "" }
  let target = options.target ?? "session:local:a"
  let version = 1
  let slotSpec
  const slots = new Map()
  const reduced = options.reduced ?? { value: false }
  const motionCallbacks = []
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
    sig: { Version: () => version, Fire: () => { version++; fires.push(version) } },
    S: {
      Composer: { Focus: () => events.push(["focus"]) },
      App: {
        ReducedMotion: () => reduced.value,
        ReducedMotionChanged: {
          Connect(callback) { motionCallbacks.push(callback); return { Disconnect() {} } },
        },
      },
    },
    ctx: {
      id: "voice",
      AddComposerPill(spec) {
        events.push(["add", spec.id])
        return { Withdraw() { events.push(["withdraw", spec.id]) } }
      },
      AddSlot(spec) {
        slots.set(spec.id, spec)
        slotSpec = spec
        events.push(["add-slot", spec.id, spec.at, spec.order])
        return { Refresh() { events.push(["refresh-slot"]) }, Withdraw() { events.push(["withdraw-slot"]) } }
      },
    },
  }
  module.exports.installComposerControls(rt, dictate, options.reading, options.conversation)
  const render = (v = view()) => ({ nodes: slotSpec.render(v), memos: v.memos })
  return { rt, state, events, fires, dictate, settings, reduced, motionCallbacks, render,
    renderOrb: () => slots.get("voice-conversation-stage")?.render(view()),
    route: (next) => { target = next }, bumpVersion: () => { version++ } }
}

const buttonsOf = (nodes) => nodes.type === "row" ? nodes.children : [nodes].filter(Boolean)
const byKey = (nodes, key) => {
  if (!nodes) return undefined
  if (nodes.key === key) return nodes
  for (const child of nodes.children || []) {
    const found = byKey(child, key)
    if (found) return found
  }
}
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

test("conversation button toggles the conversation controller and reflects busy state", () => {
  let phase = "idle"
  const calls = []
  const conversation = {
    state: { get phase() { return phase } },
    active: () => phase === "listening",
    busy: () => phase === "starting" || phase === "stopping",
    toggle: () => {
      calls.push(phase === "listening" ? "stop" : "start")
      return Promise.resolve()
    },
    stop: () => { calls.push("stop"); return Promise.resolve() },
  }
  const { render } = fixture({ conversation })
  let button = byKey(render().nodes, "voice-conversation")
  assert.ok(button, "conversation button rendered")
  assert.equal(button.label, "Iniciar conversa por voz")
  assert.equal(button.icon, "icon-wave-audio")
  assert.equal(button.color, "#ffffff")
  assert.equal(button.tooltip.children[0].text, "Iniciar conversa por voz")
  assert.equal(typeof button.onTooltipHover, "function")
  assert.equal(byKey(render().nodes, "voice-conversation-circle").fill, "#2e65c9")
  button.onPress()
  assert.deepEqual(calls, ["start"])

  phase = "starting"
  button = byKey(render().nodes, "voice-conversation")
  assert.equal(button.disabled, false, "startup must always be cancellable")
  assert.equal(button.icon, "stop")
  assert.equal(byKey(render().nodes, "voice-conversation-loading").size, 26)

  phase = "stopping"
  button = byKey(render().nodes, "voice-conversation")
  assert.equal(button.disabled, false, "shutdown must allow forced cancellation")
  assert.equal(button.icon, "stop")
  assert.ok(byKey(render().nodes, "voice-conversation-loading"))

  phase = "listening"
  button = byKey(render().nodes, "voice-conversation")
  assert.equal(button.label, "Encerrar conversa por voz")
  assert.equal(button.disabled, false)
  assert.equal(byKey(render().nodes, "voice-conversation-loading"), undefined)
  button.onPress()
  assert.deepEqual(calls, ["start", "stop"])
})

test("active voice shows centered orb, mute and blue stop without a mode label", () => {
  let phase = "idle", muted = false, level = 0, transcript = ""
  const calls = []
  const conversation = {
    state: { get phase() { return phase }, get muted() { return muted }, get level() { return level }, get transcript() { return transcript } },
    active: () => phase === "listening",
    busy: () => false,
    toggleMuted: () => { muted = !muted; calls.push("mute") },
    stop: () => { phase = "idle"; calls.push("stop"); return Promise.resolve() },
  }
  const f = fixture({ conversation })
  assert.equal(f.renderOrb(), null)
  phase = "starting"
  assert.equal(f.renderOrb(), null, "orb must not appear before the conversation is loaded")
  phase = "stopping"
  assert.equal(f.renderOrb(), null, "orb must not appear while unloading")
  phase = "listening"
  const orb = byKey(f.renderOrb(), "voice-conversation-orb")
  assert.equal(orb.w, 90)
  assert.equal(orb.h, 90)
  assert.equal(orb.radius, 45)
  assert.equal(f.renderOrb().justify, "center")
  // Clouds move through their pinned layout positions and rotation, while the
  // shape stays constant and reduced motion returns them to the base pose.
  const shape = ["voice-orb-cloud-left", "voice-orb-cloud-right"].map((key) => {
    const cloud = byKey(f.renderOrb(), key)
    return [cloud.w, cloud.h]
  })
  level = 0.8
  for (const [index, key] of ["voice-orb-cloud-left", "voice-orb-cloud-right"].entries()) {
    const cloud = byKey(f.renderOrb(), key)
    assert.deepEqual([cloud.w, cloud.h], shape[index], `${key} keeps its size regardless of audio level`)
    assert.ok(Number.isFinite(cloud.pin.left ?? cloud.pin.right) && Number.isFinite(cloud.pin.bottom), `${key} is positioned on the orb`)
    assert.ok(Number.isFinite(cloud.rotate), `${key} sways subtly`)
  }
  const calm = fixture({ conversation, reduced: { value: true } })
  const calmPin = byKey(calm.renderOrb(), "voice-orb-cloud-left").pin
  assert.equal(calmPin.left, -10, "reduced motion settles the clouds")
  assert.equal(calmPin.bottom, -12, "reduced motion settles the clouds vertically")
  const controls = f.render().nodes
  assert.equal(byKey(controls, "voice-mic"), undefined)
  assert.equal(byKey(controls, "voice-conversation-mode"), undefined)
  assert.equal(byKey(controls, "voice-conversation").icon, "stop")
  assert.equal(byKey(controls, "voice-conversation").tooltip.children[0].text, "Encerrar conversa por voz")
  assert.equal(typeof byKey(controls, "voice-conversation").onTooltipHover, "function")
  assert.equal(byKey(controls, "voice-conversation-mute").tooltip.children[0].text, "Silenciar microfone da conversa")
  assert.equal(typeof byKey(controls, "voice-conversation-mute").onTooltipHover, "function")
  assert.equal(byKey(controls, "voice-conversation-circle").fill, "#2e65c9")
  byKey(controls, "voice-conversation-mute").onPress()
  assert.equal(byKey(f.render().nodes, "voice-conversation-mute").icon, "icon-mic-muted")
  assert.equal(byKey(f.renderOrb(), "voice-conversation-orb").opacity, 0.55)
  assert.equal(byKey(f.renderOrb(), "voice-conversation-transcript"), undefined, "no transcript line when empty")
  transcript = "em que posso te ajudar hoje?"
  assert.equal(byKey(f.renderOrb(), "voice-conversation-transcript"), undefined, "transcription stays in chat history, not above the orb")
  transcript = ""
  assert.equal(byKey(f.renderOrb(), "voice-conversation-transcript"), undefined)
  byKey(controls, "voice-conversation").onPress()
  assert.deepEqual(calls, ["mute", "stop"])
  assert.equal(f.renderOrb(), null)
})

test("cloud drift follows Libra playback and stays still without audio", () => {
  const originalNow = Date.now
  const fixedNow = 5000
  Date.now = () => fixedNow * 1000
  try {
    const makeConversation = (phase, level) => ({
      state: { phase, muted: false, level, transcript: "" },
      active: () => true,
      busy: () => false,
    })
    const pinOf = (fixture) => byKey(fixture.renderOrb(), "voice-orb-cloud-left").pin
    const displacement = (fixture) => {
      const pin = pinOf(fixture)
      return Math.hypot(pin.left - (-10), pin.bottom - (-12))
    }
    const playing = fixture({ conversation: makeConversation("speaking", 1) })
    const quiet = fixture({ conversation: makeConversation("listening", 0) })
    const textOnly = fixture({ conversation: makeConversation("speaking", 0) })
    assert.ok(displacement(playing) > displacement(quiet) * 10, "Libra playback drives the full cloud wander")
    assert.ok(displacement(quiet) < 1, "silence leaves the clouds nearly still")
    assert.ok(displacement(textOnly) < 1, "LLM speaking phase without audio does not animate the clouds")
    const soft = fixture({ conversation: makeConversation("speaking", 0.1) })
    assert.deepEqual(pinOf(soft), pinOf(playing), "audio amplitude does not scale the drift")
  } finally {
    Date.now = originalNow
  }
})

test("drifting clouds stay inside the orb circular clip", () => {
  const originalNow = Date.now
  try {
    const conversation = {
      state: { phase: "speaking", muted: false, level: 1, transcript: "" },
      active: () => true,
      busy: () => false,
    }
    const f = fixture({ conversation })
    for (let t = 0; t < 60; t += 0.25) {
      Date.now = () => t * 1000
      const left = byKey(f.renderOrb(), "voice-orb-cloud-left")
      const right = byKey(f.renderOrb(), "voice-orb-cloud-right")
      const centers = [
        [left.pin.left + left.w / 2, 90 - left.pin.bottom - left.h / 2],
        [90 - right.pin.right - right.w / 2, 90 - right.pin.bottom - right.h / 2],
      ]
      for (const [x, y] of centers) {
        assert.ok(Math.hypot(x - 45, y - 45) < 45, `cloud center (${x.toFixed(1)}, ${y.toFixed(1)}) stays visible at t=${t}`)
      }
    }
  } finally {
    Date.now = originalNow
  }
})

test("drift clock ticks while the conversation is active and winds down when it ends", async () => {
  taskHarness.waits.length = 0
  taskHarness.spawned = 0
  taskHarness.errors.length = 0
  let phase = "idle"
  const conversation = {
    state: { get phase() { return phase }, muted: false, level: 0, transcript: "" },
    active: () => phase === "listening",
    busy: () => false,
  }
  const f = fixture({ conversation })
  assert.equal(taskHarness.spawned, 0, "installing with an idle conversation spawns nothing")
  phase = "listening"
  f.rt.refreshComposer(true)
  assert.equal(taskHarness.spawned, 1, "the transition into listening starts the drift clock")
  // refreshComposer invalidates itself too, so measure only what the pump adds.
  const base = f.fires.length
  await pumpDrift()
  assert.equal(f.fires.length - base, 1, "each sampled tick invalidates once for a new orb pose")
  await pumpDrift(2)
  assert.equal(f.fires.length - base, 3, "ticks keep coming while the conversation listens")
  phase = "idle"
  f.rt.refreshComposer(true)
  const settled = f.fires.length
  await pumpDrift(3)
  assert.equal(f.fires.length, settled, "the clock stops when the conversation ends")
  assert.deepEqual(taskHarness.errors, [], "the drift loop must not throw")
})

test("reduced-motion preference settles the clouds and turning it back on resumes drift", async () => {
  taskHarness.waits.length = 0
  taskHarness.spawned = 0
  taskHarness.errors.length = 0
  let phase = "idle"
  const conversation = {
    state: { get phase() { return phase }, muted: false, level: 0, transcript: "" },
    active: () => phase === "listening",
    busy: () => false,
  }
  const f = fixture({ conversation })
  phase = "listening"
  f.rt.refreshComposer(true)
  assert.equal(taskHarness.spawned, 1)
  await pumpDrift()
  const base = f.fires.length
  // The host announces that the system now asks for calm UI.
  f.reduced.value = true
  f.motionCallbacks[0]()
  assert.equal(f.fires.length, base + 1, "the preference change settles the orb exactly once")
  await pumpDrift()
  assert.equal(f.fires.length, base + 1, "no further ticks under reduced motion")
  // And back off: a fresh clock resumes from the settled pose.
  f.reduced.value = false
  f.motionCallbacks[0]()
  assert.equal(taskHarness.spawned, 2)
  await pumpDrift()
  assert.ok(f.fires.length > base + 1, "drift resumes after the preference is turned back off")
  assert.deepEqual(taskHarness.errors, [])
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
