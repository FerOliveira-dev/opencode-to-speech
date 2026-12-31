import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"

const desktopId = "ai.opencode.desktop"

export function desktopScopeArguments(pid: number): string[] {
  if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error("Invalid worker PID")
  return [
    "--user", "call", "org.freedesktop.systemd1", "/org/freedesktop/systemd1",
    "org.freedesktop.systemd1.Manager", "StartTransientUnit", "ssa(sv)a(sa(sv))",
    `app-gnome-${desktopId}-${pid}.scope`, "fail", "4",
    "Description", "s", "OpenCode voice worker",
    "Slice", "s", "app.slice",
    "PIDs", "au", "1", String(pid),
    "CollectMode", "s", "inactive-or-failed",
    "0",
  ]
}

// Process monitors associate Linux processes with desktop icons via cgroups.
// Move only the worker into an app scope, not the shared server or terminal.
// Its PID, parent, pipes and existing ownership watchdog remain unchanged.
export async function associateDesktopProcess(pid: number | undefined): Promise<boolean> {
  if (process.platform !== "linux" || !pid || !Number.isSafeInteger(pid) || pid <= 1) return false
  const directories = [
    join(homedir(), ".local/share/applications"),
    "/usr/local/share/applications", "/usr/share/applications",
  ]
  if (!directories.some((directory) => existsSync(join(directory, `${desktopId}.desktop`)))) return false
  try {
    const cgroup = await readFile(`/proc/${pid}/cgroup`, "utf8")
    if (/\/app-(?:gnome-)?ai\.opencode\.desktop-\d+\.scope(?:\n|$)/.test(cgroup)) return true
    return await new Promise<boolean>((resolve) => {
      execFile("busctl", desktopScopeArguments(pid), { timeout: 1000, windowsHide: true },
        (error) => resolve(!error))
    })
  } catch {
    // Cosmetic association is optional: no systemd/session bus or permission
    // must never prevent local model startup, capture or shutdown.
    return false
  }
}
