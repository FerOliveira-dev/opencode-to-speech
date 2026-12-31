import { execFileSync, spawn, type SpawnOptionsWithoutStdio } from "node:child_process"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { associateDesktopProcess } from "./desktop-process.ts"

interface ProcessEntry {
  parent: number
  executable: string
  started: string
}

const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(.*?)\s+([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+\s+\d\d:\d\d:\d\d\s+\d{4})\s*$/

function processTable(): Map<number, ProcessEntry> {
  const table = new Map<number, ProcessEntry>()
  const output = execFileSync("/bin/ps", ["-eo", "pid=,ppid=,comm=,lstart="], { encoding: "utf8" })
  for (const line of output.split("\n")) {
    const match = PS_LINE.exec(line)
    if (!match) continue
    table.set(Number(match[1]), {
      parent: Number(match[2]),
      executable: match[3]!.trim(),
      started: match[4]!.trim(),
    })
  }
  return table
}

function collectOwners(): Array<[number, string]> {
  const table = processTable()
  const owners: Array<[number, string]> = []
  let pid = process.pid
  for (let depth = 0; depth < 12 && pid > 1; depth++) {
    const entry = table.get(pid)
    if (!entry) break
    const isService = pid === process.pid ||
      entry.executable.includes("OpenCode.app/Contents/MacOS/") ||
      (process.platform === "linux" && /(?:^|\/)opencode(?:-desktop)?$/i.test(entry.executable))
    if (isService) owners.push([pid, entry.started])
    pid = entry.parent
  }
  return owners
}

export function spawnOwned(command: string, args: string[], options: SpawnOptionsWithoutStdio) {
  if (!["darwin", "linux"].includes(process.platform)) return spawn(command, args, options)
  const owners = collectOwners()
  const script = fileURLToPath(new URL("../../tools/local-setup/owned-process.py", import.meta.url))
  const managedPython = join(homedir(), ".local/share/opencode/voice-setup/bin/python3.12")
  const python = existsSync(managedPython) ? managedPython : "/usr/bin/python3"
  const child = spawn(python, [script, JSON.stringify(owners), command, ...args], options)
  child.once("spawn", () => { void associateDesktopProcess(child.pid).catch(() => {}) })
  return child
}
