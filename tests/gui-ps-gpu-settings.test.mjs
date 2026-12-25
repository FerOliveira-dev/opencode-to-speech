import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"
import { normalizeSettings } from "../src/settings.ts"

const prepared = await prepareCommonJs({
  entryPoints: ["src/gui-ps/settings-view.ts"],
  external: ["@opencode/plugin", "@opencode/ui"],
})
const ui = new Proxy({}, { get: (_, type) => (...args) => {
  const props = typeof args[0] === "object" ? args[0] : args[1] || {}
  return { type, props, children: args.slice(1).flat().filter(child => child && typeof child === "object") }
} })
const TWO_GPUS = [
  { index: 0, name: "NVIDIA GeForce RTX 4090", memoryMb: 24576 },
  { index: 1, name: "NVIDIA GeForce RTX 3090", memoryMb: 24576 },
]

function walk(node, visit) {
  if (!node || !node.type) return
  visit(node)
  for (const child of node.children) walk(child, visit)
}

function find(tree, key) {
  let found
  walk(tree, node => { if (node.props.key === key) found = node })
  return found
}

async function fixture(provider, gpus, options = {}) {
  const changes = []
  const tasks = []
  const rt = {
    settings: normalizeSettings({ stt: { provider } }),
    S: {}, sig: { Version: () => 1 }, refresh() {},
    patch: patch => {
      changes.push(patch)
      rt.settings = normalizeSettings({
        ...rt.settings, ...patch,
        stt: { ...rt.settings.stt, ...patch.stt },
        tts: { ...rt.settings.tts, ...patch.tts },
      })
    },
    rpc: async (method) => {
      if (method === "listGpus") return { gpus }
      if (method === "listModels") return { models: [] }
      if (method === "listVoices") return { voices: [] }
      throw new Error(`unexpected RPC: ${method}`)
    },
  }
  if (options.rpc === false) delete rt.rpc
  const ctx = { CreateEditor(initial) {
    let value = initial
    return {
      Changed: { Connect() {} }, Version: () => 1, Focused: () => false,
      Text: () => value, SetText: next => { value = next },
    }
  } }
  const page = prepared.run({
    task: { spawn(fn) { tasks.push(fn) } },
    require: name => name === "@opencode/ui" ? ui : {},
  }).createSettingsPage(ctx, rt)
  const render = () => page.render({ Memo: (_key, _version, build) => build() })
  render()
  while (tasks.length) await tasks.shift()()
  return { tree: render(), render, rt, changes }
}

test("two GPUs expose separate Whisper and Libra selectors with automatic default", async () => {
  const { tree, render, changes } = await fixture("whisper", TWO_GPUS)
  const whisper = find(tree, "stt-gpu-select")
  const libra = find(tree, "tts-gpu-select")
  assert.ok(whisper)
  assert.ok(libra)
  for (const select of [whisper, libra]) {
    assert.deepEqual(Array.from(select.props.options, option => option.value), ["", "0", "1"])
    assert.equal(select.props.value, "")
    assert.match(select.props.options[0].label, /Automática/)
    assert.equal(select.props.options[1].label, "0 · NVIDIA GeForce RTX 4090")
    assert.equal(select.props.options[2].label, "1 · NVIDIA GeForce RTX 3090")
  }

  whisper.props.onChange({ value: "1" })
  assert.equal(changes.at(-1).stt.whisperGpu, 1)
  assert.equal(changes.at(-1).tts, undefined)
  libra.props.onChange({ value: "0" })
  assert.equal(changes.at(-1).tts.libraGpu, 0)

  const updated = render()
  assert.equal(find(updated, "stt-gpu-select").props.value, "1")
  assert.equal(find(updated, "tts-gpu-select").props.value, "0")
  find(updated, "stt-gpu-select").props.onChange({ value: "" })
  assert.equal(changes.at(-1).stt.whisperGpu, null)
})

test("one or zero GPUs hide both selectors", async () => {
  for (const gpus of [[], [TWO_GPUS[0]]]) {
    const { tree } = await fixture("whisper", gpus)
    assert.equal(find(tree, "stt-gpu-select"), undefined)
    assert.equal(find(tree, "tts-gpu-select"), undefined)
  }
})

test("GPU labels show a compact nvidia-smi index before the model name", async () => {
  const { tree } = await fixture("whisper", TWO_GPUS)
  const select = find(tree, "stt-gpu-select")
  assert.deepEqual(Array.from(select.props.options, option => option.value), ["", "0", "1"])
  assert.deepEqual(Array.from(select.props.options, option => option.label), [
    "Automática",
    "0 · NVIDIA GeForce RTX 4090",
    "1 · NVIDIA GeForce RTX 3090",
  ])
})

test("Nemotron exposes its own selector while remote or local STT engines hide it", async () => {
  const { tree, render, changes } = await fixture("nemotron", TWO_GPUS)
  const select = find(tree, "stt-gpu-select")
  assert.ok(select)
  assert.deepEqual(Array.from(select.props.options, option => option.value), ["", "0", "1"])
  assert.equal(select.props.value, "")
  select.props.onChange({ value: "1" })
  assert.equal(changes.at(-1).stt.nemotronGpu, 1)
  assert.equal(changes.at(-1).stt.whisperGpu, null)
  assert.equal(find(render(), "stt-gpu-select").props.value, "1")
  for (const provider of ["openrouter", "groq", "local"]) {
    const { tree } = await fixture(provider, TWO_GPUS)
    assert.equal(find(tree, "stt-gpu-select"), undefined, provider)
    assert.ok(find(tree, "tts-gpu-select"), provider)
  }
})

test("settings tolerate an unavailable GPU RPC and keep the selectors hidden", async () => {
  const { tree } = await fixture("whisper", TWO_GPUS, { rpc: false })
  assert.equal(find(tree, "stt-gpu-select"), undefined)
  assert.equal(find(tree, "tts-gpu-select"), undefined)
})
