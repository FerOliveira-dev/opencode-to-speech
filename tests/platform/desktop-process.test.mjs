import assert from "node:assert/strict"
import { test } from "node:test"
import { createRequire } from "node:module"
import { prepareCommonJs } from "../helpers/build-module.mjs"

const require = createRequire(import.meta.url)
const prepared = await prepareCommonJs({ entryPoints: ["src/platform/desktop-process.ts"] })

function fixture({ platform = "linux", installed = true, cgroup = "0::/app.slice/terminal.scope\n", error, missingProc = false } = {}) {
  const calls = []
  const module = prepared.run({
    process: { platform },
    require(name) {
      if (name === "node:fs") return { existsSync: () => installed }
      if (name === "node:fs/promises") return { readFile: async (path) => {
        calls.push(["read", path])
        if (missingProc) throw new Error("exited")
        return cgroup
      } }
      if (name === "node:os") return { homedir: () => "/home/test" }
      if (name === "node:child_process") return { execFile(program, args, options, callback) {
        calls.push(["exec", program, args, options])
        callback(error)
      } }
      return require(name)
    },
  })
  return { ...module, calls }
}

test("desktop association registers only the worker PID in an OpenCode application scope", async () => {
  const f = fixture()
  assert.equal(await f.associateDesktopProcess(12345), true)
  const [_, command, args, options] = f.calls.find(([kind]) => kind === "exec")
  assert.equal(command, "busctl")
  assert.deepEqual(Array.from(args), [
    "--user", "call", "org.freedesktop.systemd1", "/org/freedesktop/systemd1",
    "org.freedesktop.systemd1.Manager", "StartTransientUnit", "ssa(sv)a(sa(sv))",
    "app-gnome-ai.opencode.desktop-12345.scope", "fail", "4",
    "Description", "s", "OpenCode voice worker",
    "Slice", "s", "app.slice", "PIDs", "au", "1", "12345",
    "CollectMode", "s", "inactive-or-failed", "0",
  ])
  assert.equal(options.timeout, 1000)
  assert.equal("shell" in options, false)
})

test("existing OpenCode association is preserved without creating another scope", async () => {
  for (const launcher of ["gnome-", ""]) {
    const f = fixture({ cgroup: `0::/user.slice/app.slice/app-${launcher}ai.opencode.desktop-12345.scope\n` })
    assert.equal(await f.associateDesktopProcess(12345), true)
    assert.equal(f.calls.some(([kind]) => kind === "exec"), false)
  }
})

test("unsupported desktops, missing session buses and exited workers do not fail startup", async () => {
  for (const options of [
    { platform: "darwin" }, { platform: "win32" }, { installed: false },
    { missingProc: true }, { error: new Error("no user bus or permission") },
  ]) {
    const f = fixture(options)
    assert.equal(await f.associateDesktopProcess(12345), false)
  }
})

test("desktop association rejects invalid PIDs before invoking systemd", async () => {
  const f = fixture()
  for (const pid of [undefined, 0, 1, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(await f.associateDesktopProcess(pid), false)
    assert.throws(() => f.desktopScopeArguments(pid), /Invalid worker PID/)
  }
  assert.equal(f.calls.length, 0)
})
