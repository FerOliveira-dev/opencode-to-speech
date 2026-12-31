import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "../helpers/build-module.mjs"

const prepared = await prepareCommonJs({ entryPoints: ["src/ui/settings/model-install.ts"], external: ["@opencode/plugin", "@opencode/ui"] })
const flush = () => new Promise(setImmediate)
const english = {
  "models.refresh": "Refresh", "models.cancel": "Cancel", "models.cancelling": "Cancelling…",
  "models.retry": "Try again", "models.use": "Use", "models.installed": "Installed", "models.install": "Install model",
  "models.details": "Details", "models.hideDetails": "Hide details",
  "models.notInstalled": "Not installed.", "models.checking": "Checking installation…",
  "models.unsupported": "Installation is available on Apple Silicon Mac and Linux x64.",
  "models.otherInstalling": "Wait for the installation in progress.",
  "models.otherInstallingReady": "Installed. Another installation is in progress.",
  "models.libra.title": "Libra TTS model",
  "models.libra.description": "Read-aloud with eight voices.",
  "models.nemotron.title": "Nemotron model",
  "models.nemotron.description": "Official NVIDIA checkpoint.",
}

function fixture() {
  const tasks = [], calls = []
  let refreshes = 0
  let status = {
    setup: { supported: true, libraReady: false, nemotronReady: false },
    nemotronSupported: true,
    job: { component: "", phase: "idle", message: "", details: "" },
  }
  const ui = new Proxy({}, { get: (_, type) => (props, children) => ({ type, props, children: [children].flat().filter(Boolean) }) })
  const controls = prepared.run({ task: { spawn(fn) { tasks.push(fn) }, wait: async () => {} }, require: name => name === "@opencode/ui" ? ui : {} })
    .createModelInstallControls({
      i18n: { t: key => english[key] ?? key },
      refresh() { refreshes++ },
      rpc: async (method, input) => {
        calls.push({ method, input })
        if (method === "localModelInstall") status.job = { component: input.component, phase: "running", message: "Downloading model: 50%", details: "download" }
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
  assert.equal(install.text, "Install model")
  install.onPress()
  install.onPress()
  await flush()
  assert.equal(fx.calls.filter(call => call.method === "localModelInstall").length, 1)
  assert.equal(fx.calls.at(-1).input.component, "nemotron")
  assert.equal(fx.button("libra", "install").disabled, true)
  assert.equal(fx.button("nemotron", "cancel").text, "Cancel")
  fx.button("nemotron", "cancel").onPress()
  await flush()
  assert.equal(fx.calls.at(-1).method, "localModelInstallCancel")
  assert.equal(fx.button("nemotron", "cancel").disabled, true)
  fx.controls.dispose()
})

test("using an installed model is separate from installing it", async () => {
  const fx = fixture()
  fx.status.setup.nemotronReady = true
  await fx.tasks.shift()()
  let uses = 0
  const use = fx.button("nemotron", "install", () => { uses++ })
  assert.equal(use.text, "Use")
  use.onPress()
  assert.equal(uses, 1)
  assert.equal(fx.calls.length, 1)
  assert.equal(fx.button("nemotron", "install").text, "Installed")
  assert.equal(fx.button("nemotron", "install").disabled, true)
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

test("installation controls follow the supplied interface language without changing actions", async () => {
  const options = { entryPoints: ["src/ui/settings/model-install.ts"], external: ["@opencode/plugin", "@opencode/ui"] }
  const translated = await prepareCommonJs(options)
  const tasks = []
  const ui = new Proxy({}, { get: (_, type) => (props, children) => ({ type, props, children: [children].flat().filter(Boolean) }) })
  const controls = translated.run({ task: { spawn(fn) { tasks.push(fn) }, wait: async () => {} }, require: name => name === "@opencode/ui" ? ui : {} })
    .createModelInstallControls({ refresh() {}, rpc: async () => { throw new Error("not called") } }, (key) => english[key] ?? key)
  await tasks.shift()()
  const row = []
  function walk(node) { if (!node) return; if (node.type === "settingsRow") row.push(node); for (const child of node.children || []) walk(child) }
  walk(controls.render("nemotron"))
  assert.equal(row.at(-1).props.title, "Nemotron model")
  assert.ok(row.at(-1).props.description.startsWith(english["models.nemotron.description"]))
  controls.dispose()
})
