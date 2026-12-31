import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { runCommonJs } from "../helpers/build-module.mjs"

const remote = await runCommonJs({ entryPoints: ["src/ui/remote.ts"] })

const services = (overrides = {}) => ({
  Sessions: { Routed: () => overrides.routed },
  Tabs: { List: () => overrides.tabs ?? [] },
  ...(overrides.servers ? { Servers: overrides.servers } : {}),
})
const REMOTE = "http://dev.example:4096"

test("the app's own server keys are never remote", () => {
  for (const id of [undefined, "", "  ", "local", "sidecar"]) {
    assert.equal(remote.isServerRemote(services(), id), false, String(id))
  }
})

test("a listed server decides by its local flag", () => {
  const S = services({ servers: { get: (id) => (id === REMOTE ? { local: false } : { local: true }) } })
  assert.equal(remote.isServerRemote(S, REMOTE), true)
  assert.equal(remote.isServerRemote(S, "http://127.0.0.1:4096"), false)
})

test("without the Servers service, any other id is treated as remote", () => {
  assert.equal(remote.isServerRemote(services(), REMOTE), true)
})

test("the routed session decides first, then the active tab", () => {
  assert.equal(remote.currentServerID(services({ routed: { id: "s1", serverId: REMOTE } })), REMOTE)
  assert.equal(remote.isRemoteSession(services({ routed: { id: "s1", serverId: "local" } })), false)
  assert.equal(remote.isRemoteSession(services({ routed: { id: "s1", serverId: REMOTE } })), true)
  const tabs = [{ active: true, server: REMOTE }]
  assert.equal(remote.isRemoteSession(services({ tabs })), true)
  assert.equal(remote.isRemoteSession({}), false, "a host without these services stays local")
})

test("rpcReachesRemote prefers the explicit target over the window", () => {
  const onRemote = services({ routed: { id: "s1", serverId: REMOTE } })
  const onLocal = services({ routed: { id: "s1", serverId: "local" } })
  assert.equal(remote.rpcReachesRemote(onRemote), true)
  assert.equal(remote.rpcReachesRemote(onRemote, { server: "local" }), false)
  assert.equal(remote.rpcReachesRemote(onLocal, { server: REMOTE }), true)
  assert.equal(remote.rpcReachesRemote(onLocal), false)
})

test("event subscriptions narrow their scope when the wildcard is rejected", () => {
  const scopes = []
  const narrow = { Disconnect() { scopes.push("narrow-disconnect") } }
  const S = {
    Server: {
      OnEvent: (prefix, options) => {
        if (options?.server === "*") throw new Error("Remote plugin cannot subscribe to events from another server")
        scopes.push(prefix)
        return { Connect: () => narrow }
      },
    },
  }
  assert.equal(remote.onServerEvents(S, "session.text.", () => {}), narrow)
  assert.deepEqual(scopes, ["session.text."])

  const rejecting = {
    Server: {
      OnEvent: () => {
        throw new Error("no events here")
      },
    },
  }
  assert.equal(remote.onServerEvents(rejecting, "session.text.", () => {}), null)
  assert.equal(remote.onServerEvents({}, "session.text.", () => {}), null)
})

test("the runtime refuses RPC toward a remote server with a clear localized message", async () => {
  const en = JSON.parse(readFileSync("gui/locales/en.json", "utf8"))
  const core = await runCommonJs({ entryPoints: ["src/ui/runtime.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, { require: () => ({}) })
  const calls = []
  const ctx = {
    services: {
      I18n: { locale: () => "en", T: (key) => en[key] ?? key },
      Sessions: { Routed: () => ({ id: "s1", serverId: REMOTE }) },
      Tabs: { List: () => [] },
      Server: { RpcAsync: async (...args) => { calls.push(args); return { ok: true, json: { output: {} } } } },
    },
    CreateSignal: () => ({ Version: () => 0, Fire() {} }),
  }
  const rt = core.createRuntime(ctx)
  await assert.rejects(() => rt.rpc("readVoiceConfig"), /remote session/i)
  assert.equal(calls.length, 0, "the remote server is never called")
  await rt.rpc("assistantTurn", {}, { server: "local" })
  assert.equal(calls.length, 1, "an explicit local target still reaches the local server")
})

test("the read-aloud shortcut stands down on a remote session", async () => {
  const controls = await runCommonJs({ entryPoints: ["src/ui/reading/controls.ts"], external: ["@opencode/plugin", "@opencode/ui"] }, {
    require: (name) => (name === "@opencode/ui"
      ? {
          row: (props, children) => ({ ...props, children }),
          iconButton: (props) => props,
          text: (text, props) => ({ text, ...props }),
          keybind: (props) => props,
          tooltip: (_props, children) => ({ ...children[0], tooltip: children[1] }),
        }
      : {}),
  })
  let command
  const rt = {
    i18n: { t: (key) => key },
    ctx: { AddCommand: (spec) => { command = spec } },
    sig: { Version() {} },
    settings: { enabled: true },
    S: { Sessions: { Routed: () => ({ id: "s1", serverId: REMOTE }) }, Tabs: { List: () => [] } },
  }
  controls.installReadingShortcut(rt, { state: { phase: "idle" }, active: () => false }, { state: { active: undefined, waiting: [] } }, () => {})
  assert.equal(command.enabled(), false)
  rt.S.Sessions.Routed = () => ({ id: "s1", serverId: "local" })
  assert.equal(command.enabled(), true)
})