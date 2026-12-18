import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/overlay.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["@opencode/plugin", "@opencode/ui"],
  write: false,
})
const ui = new Proxy({}, {
  get: (_, type) => {
    if (type === "hex") return (value) => value
    if (type === "icon") return (name, props) => ({ type, name, props, children: [] })
    if (type === "text") return (text, props) => ({ type, text, props, children: [] })
    return (props, children = []) => {
      if (props.grow !== undefined) assert.equal(typeof props.grow, "number", "grow must be numeric")
      return { type, props, children }
    }
  },
})
const module = { exports: {} }
runInNewContext(bundle.outputFiles[0].text, {
  module,
  exports: module.exports,
  require: (name) => {
    if (name === "@opencode/ui") return ui
    if (name === "@opencode/plugin") return {}
    throw new Error(`Unexpected module: ${name}`)
  },
})
const { renderOverlay, slideProgress } = module.exports

function find(node, key) {
  if (!node) return undefined
  if (node.props.key === key) return node
  for (const child of node.children) {
    const result = find(child, key)
    if (result) return result
  }
}

function recordingFixture(level, reducedMotion = false) {
  const calls = []
  const rt = {
    viewport: { width: 1280, height: 844 }, settingsOpenUntil: 0,
    sig: { Version: () => 1 },
    S: {
      Sessions: { Routed: () => ({ id: "session" }) }, Tabs: { List: () => [] },
      Composer: { Active: () => true, Delivery: () => "send", Text: () => "" },
      App: { ReducedMotion: () => reducedMotion },
    },
  }
  const tree = renderOverlay(rt, {
    state: { phase: "recording", level, startedAt: 0 },
    discard: () => calls.push("discard"),
    finish: (submit) => calls.push(submit ? "send" : "transcribe"),
  })({ Memo: (_key, _version, render) => render() })
  return { tree, calls }
}

test("recording restores the original circular red mic, white check and blue send", () => {
  const { tree, calls } = recordingFixture(0.5)
  const mic = find(tree, "voice-mic")
  assert.equal(mic.props.fill, "#c93740")
  assert.equal(mic.props.radius, 15)
  assert.equal(mic.props.w, 30)
  assert.equal(mic.children[0].name, "voice-mic-original")
  assert.equal(find(tree, "voice-transcribe").props.fill, "#ffffff")
  assert.equal(find(tree, "voice-send").props.fill, "#2563eb")
  assert.equal(find(tree, "voice-controls").props.layout, true, "controls slide as the row expands")
  const transcribe = find(tree, "voice-transcribe")
  const send = find(tree, "voice-send")
  assert.match(transcribe.props.exit, /fade scale/, "closing keeps the original fade-and-scale exit")
  assert.match(send.props.exit, /fade scale/)
  assert.equal(transcribe.props.enter, undefined, "opening is driven by our own clock; the host never fired enter here")
  assert.equal(transcribe.props.opacity, undefined, "settled buttons carry no entry styling")
  assert.equal(send.props.offset, undefined)
  assert.equal(find(tree, "voice-status-wrap"), undefined, "no added recording timer")
  assert.equal(find(tree, "voice-level"), undefined, "no separate volume dot")
  mic.props.onPress()
  find(tree, "voice-transcribe").props.onPress()
  find(tree, "voice-send").props.onPress()
  assert.deepEqual(calls, ["discard", "transcribe", "send"])
})

test("entry spring hides each button until its stagger, overshoots, and settles at one", () => {
  assert.equal(slideProgress(0, 12345, 0), 1, "without an animation start everything is settled")
  const start = 1000
  assert.equal(slideProgress(start, start, 0), 0, "hidden at the instant the entry begins")
  assert.ok(slideProgress(start, start + 30, 0) > 0.4, "the mic starts moving right away")
  assert.equal(slideProgress(start, start + 30, 1), 0, "the check waits for its stagger")
  assert.equal(slideProgress(start, start + 50, 2), 0, "send waits longest")
  let peak = 0
  for (let elapsed = 0; elapsed <= 500; elapsed += 5) {
    peak = Math.max(peak, slideProgress(start, start + elapsed, 0))
  }
  assert.ok(peak > 1.02 && peak < 1.3, `the spring overshoots a little (peak ${peak})`)
  assert.equal(slideProgress(start, start + 500, 0), 1, "and settles exactly at one")
  assert.equal(slideProgress(start, start + 300, 2), 1, "staggered buttons settle too")
})

test("recording halo and scale follow the voice level, not a fake timer pulse", () => {
  const quiet = find(recordingFixture(0).tree, "voice-mic")
  const loud = find(recordingFixture(1).tree, "voice-mic")
  assert.equal(quiet.props.scale, 1)
  assert.equal(quiet.props.outlineWidth, 0)
  assert.equal(loud.props.scale, 1.1)
  assert.equal(loud.props.outlineWidth, 3)
})

test("reduced motion preserves recording colors but disables the halo and scale", () => {
  const mic = find(recordingFixture(1, true).tree, "voice-mic")
  assert.equal(mic.props.fill, "#c93740")
  assert.equal(mic.props.scale, 1)
  assert.equal(mic.props.outlineWidth, 0)
})

function busyRig(phase, progress) {
  const announced = []
  const rt = {
    viewport: { width: 1280, height: 844 }, settingsOpenUntil: 0,
    sig: { Version: () => 1 },
    S: {
      Sessions: { Routed: () => ({ id: "session" }) }, Tabs: { List: () => [] },
      Composer: { Active: () => true, Delivery: () => "send", Text: () => "" },
      App: { ReducedMotion: () => false, Announce: (message, politeness) => announced.push([message, politeness]) },
    },
  }
  const state = { phase, progress }
  const dictate = { state, pending: null, discard() {}, finish() {} }
  const render = () => renderOverlay(rt, dictate)({ Memo: (_key, _version, run) => run() })
  return { announced, state, render }
}

test("transcribing progress is announced to screen readers, never painted next to the buttons", () => {
  const rig = busyRig("transcribing", "Transcrevendo…")
  let tree = rig.render()
  assert.equal(find(tree, "voice-status-wrap"), undefined, "the original status text stays visually hidden")
  assert.deepEqual(rig.announced, [["Transcrevendo…", "polite"]])
  tree = rig.render()
  assert.deepEqual(rig.announced, [["Transcrevendo…", "polite"]], "an unchanged status is not re-announced")
  rig.state.phase = "sending"
  rig.state.progress = "Enviando…"
  tree = rig.render()
  assert.deepEqual(rig.announced, [["Transcrevendo…", "polite"], ["Enviando…", "polite"]])
})

test("working shows the original spinner circle for the pending action, never painted progress text", () => {
  const rig = busyRig("transcribing", "Transcrevendo…")
  rig.state.pending = { submit: false }
  let tree = rig.render()
  const spin = find(tree, "voice-transcribe")
  assert.ok(spin, "the check button stays visible as a spinner while transcribing")
  assert.equal(spin.props.disabled, true)
  assert.equal(spin.children[0].type, "loader")
  assert.equal(find(tree, "voice-mic"), undefined, "the mic hides during work, as the original does")
  rig.state.phase = "sending"
  rig.state.pending.submit = true
  tree = rig.render()
  const sendSpin = find(tree, "voice-send")
  assert.ok(sendSpin)
  assert.equal(sendSpin.children[0].type, "loader")
  assert.equal(find(tree, "voice-transcribe"), undefined)
})

test("starting keeps the red mic circle with a spinner so the click is never ignored", () => {
  const rig = busyRig("starting", "")
  const tree = rig.render()
  const mic = find(tree, "voice-mic")
  assert.ok(mic, "the mic stays visible while the capture opens")
  assert.equal(mic.props.disabled, true)
  assert.equal(mic.children[0].type, "loader")
  assert.equal(mic.props.fill, "#c93740", "the same red circle it becomes when recording")
  assert.equal(find(tree, "voice-status-wrap"), undefined, "status is announced, never painted")
  assert.deepEqual(rig.announced, [["Preparando microfone…", "polite"]])
})

for (const session of [true, false]) {
  test(`desktop ${session ? "session" : "draft"} overlay keeps the mic without a floating read-aloud bar`, () => {
    const rt = {
      viewport: { width: 1280, height: 844 },
      settingsOpenUntil: 0,
      sig: { Version: () => 1 },
      S: {
        Sessions: { Routed: () => session ? ({ id: "session" }) : null },
        Tabs: { List: () => session ? [] : [{ active: true, kind: "draft" }] },
        Composer: { Active: () => true, Delivery: () => ({}), Text: () => "" },
      },
    }
    const tree = renderOverlay(rt, { state: { phase: "idle" } })({
      Memo: (_key, _version, render) => render(),
    })
    assert.equal(find(tree, "voice-player"), undefined)
    assert.equal(find(tree, "wave"), undefined)
    assert.ok(find(tree, "voice-mic"), "original composer mic remains visible")
  })
}
