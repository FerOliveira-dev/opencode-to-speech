import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "../helpers/build-module.mjs"

const prepared = await prepareCommonJs({ entryPoints: ["src/ui/entry.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })

test("Voice master switch hides header, composer, message footer and menu; settings can restore them", async () => {
  const slots = new Map(), menus = new Map(), pages = new Map()
  const saved = []
  let version = 0
  const ui = new Proxy({}, { get: (_, type) => (...args) => ({
    type, props: typeof args[0] === "object" ? args[0] : args[1] || {},
    children: args.slice(1).flat().filter((child) => child && typeof child === "object"),
  }) })
  const setup = prepared.run({
    AbortController,
    // Background recovery must not spin synchronously in the host double.
    task: { spawn() {}, wait: () => new Promise(() => {}) },
    require: (name) => name === "@opencode/plugin" ? { defineWindow: (fn) => fn } : ui,
  })
  const signal = { Connect: () => ({ Disconnect() {} }) }
  const ctx = {
    id: "voice",
    CreateSignal: () => ({ Version: () => version, Fire: () => { version++ } }),
    CreateEditor: (initial) => {
      let value = initial
      return { Changed: signal, Version: () => 0, Focused: () => false, Text: () => value, SetText: (next) => { value = next } }
    },
    AddCommand() {},
    AddSlot: (spec) => { slots.set(spec.id, spec); return { Refresh() {}, Withdraw() {} } },
    AddMenuItem: (spec) => menus.set(spec.id, spec),
    AddSettingsPage: (spec) => pages.set(spec.id, spec),
    AddComposerPill: () => ({ Withdraw() {} }),
    services: {
      Composer: { Text: () => "", Active: () => true },
      Sessions: { Routed: () => ({ id: "session" }) },
      Tabs: { List: () => [] },
      Commands: { Keybind: () => undefined },
      Server: {
        OnEvent: () => signal,
        RpcAsync: async (_plugin, method, value) => {
          assert.equal(method, "writeVoiceConfig")
          saved.push(value)
          return { ok: true }
        },
      },
    },
  }
  setup(ctx)
  const view = { Memo: (_key, _version, build) => build() }
  const render = (id) => slots.get(id).render(view, { messageId: "reply", sessionId: "session" })
  const findSwitch = () => {
    let found
    const walk = (node) => {
      if (!node?.type) return
      if (node.props.key === "switch-enabled") found = node
      for (const child of node.children) walk(child)
    }
    walk(pages.get("voice").render(view))
    return found
  }
  const context = { role: "assistant", text: "Uma resposta", sessionId: "session" }
  for (const id of ["auto-read-header", "composer-dictation", "message-read"]) assert.ok(render(id), id)
  assert.equal(menus.get("read-aloud").when("reply", context), true)
  findSwitch().props.onChange({ checked: false })
  for (let i = 0; i < 30; i++) await Promise.resolve()
  assert.equal(saved.at(-1).enabled, false)
  for (const id of ["auto-read-header", "composer-dictation", "message-read"]) assert.equal(render(id), null, id)
  assert.equal(menus.get("read-aloud").when("reply", context), false)
  assert.equal(findSwitch().props.checked, false)
  findSwitch().props.onChange({ checked: true })
  for (let i = 0; i < 30; i++) await Promise.resolve()
  assert.equal(saved.at(-1).enabled, true)
  for (const id of ["auto-read-header", "composer-dictation", "message-read"]) assert.ok(render(id), id)
  assert.equal(menus.get("read-aloud").when("reply", context), true)
})
