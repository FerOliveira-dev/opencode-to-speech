import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"

const prepared = await prepareCommonJs({ entryPoints: ["src/gui-ps/model-install.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })
const flush = () => new Promise(setImmediate)

function fixture() {
  const tasks = []
  const calls = []
  let refreshes = 0
  let status = {
    setup: { supported: true, libraReady: false, whisperReady: true, nemotronReady: false },
    nemotronSupported: true,
    job: { component: "", phase: "idle", message: "", details: "" },
  }
  const module = { exports: {} }
  const ui = new Proxy({}, { get: (_, type) => (props, children) => ({ type, props, children: [children].flat().filter(Boolean) }) })
  module.exports = prepared.run({
    task: { spawn(fn) { tasks.push(fn) }, wait: async () => {} },
    require: name => name === "@opencode/ui" ? ui : {},
  })
  const controls = module.exports.createModelInstallControls({
    refresh() { refreshes++ },
    rpc: async (method, input) => {
      calls.push({ method, input })
      if (method === "localModelInstall") status.job = { component: input.component, phase: "running", message: "Baixando modelo: 50%", details: "download" }
      if (method === "localModelInstallCancel") status.job.phase = "cancelling"
      return structuredClone(status)
    },
  })
  function button(component, suffix, use) {
    const found = []
    function walk(node) {
      if (!node) return
      if (node.props?.key === `model-${component}-${suffix}`) found.push(node)
      for (const child of node.children || []) walk(child)
    }
    walk(controls.render(component, use))
    assert.equal(found.length, 1)
    return found[0].props
  }
  return { controls, tasks, calls, button, status, refreshes: () => refreshes }
}

test("settings installation is explicit, installs only the clicked component and prevents double clicks", async () => {
  const fx = fixture()
  assert.equal(fx.calls.length, 0)
  await fx.tasks.shift()()
  assert.equal(fx.calls[0].method, "localModelInstallStatus")
  const install = fx.button("nemotron", "install")
  assert.equal(install.text, "Instalar modelo")
  install.onPress()
  install.onPress()
  await flush()
  assert.equal(fx.calls.filter(call => call.method === "localModelInstall").length, 1)
  assert.equal(fx.calls.at(-1).input.component, "nemotron")
  assert.equal(fx.button("libra", "install").disabled, true)
  assert.equal(fx.button("nemotron", "cancel").text, "Cancelar")
  fx.button("nemotron", "cancel").onPress()
  await flush()
  assert.equal(fx.calls.at(-1).method, "localModelInstallCancel")
  assert.equal(fx.button("nemotron", "cancel").disabled, true)
  fx.controls.dispose()
})

test("using an installed dictation engine is separate from installing it", async () => {
  const fx = fixture()
  await fx.tasks.shift()()
  let uses = 0
  const use = fx.button("whisper", "install", () => { uses++ })
  assert.equal(use.text, "Usar")
  use.onPress()
  assert.equal(uses, 1)
  assert.equal(fx.calls.length, 1)
  assert.equal(fx.button("whisper", "install").text, "Instalado")
  assert.equal(fx.button("whisper", "install").disabled, true)
  fx.controls.dispose()
})

test("unsupported models stay disabled and disposing settings stops UI updates", async () => {
  const fx = fixture()
  fx.status.nemotronSupported = false
  await fx.tasks.shift()()
  assert.equal(fx.button("nemotron", "install").disabled, true)
  const count = fx.refreshes()
  fx.controls.dispose()
  for (const task of fx.tasks) await task()
  assert.equal(fx.refreshes(), count)
})
