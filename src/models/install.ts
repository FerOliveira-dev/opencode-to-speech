// Installation job lifecycle for local voice models.
import { spawn, type ChildProcess } from "node:child_process"
import { homedir } from "node:os"
import { fileURLToPath } from "node:url"
import { setupSupported, setupStatus, type SetupStatus } from "./status.ts"

export type LocalModel = "libra" | "nemotron"

export interface InstallJob {
  component: string
  phase: "idle" | "running" | "cancelling" | "completed" | "failed" | "cancelled"
  message: string
  details: string
}

export interface ModelInstallStatus {
  setup: SetupStatus
  nemotronSupported: boolean
  job: InstallJob
}

const NETWORK_KEYS = [
  "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
  "http_proxy", "https_proxy", "all_proxy", "no_proxy",
  "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE", "PIP_CERT",
  "GIT_SSL_CAINFO", "GIT_SSL_CAPATH",
]

const INSTALL_TIMEOUT_MS = 60 * 60 * 1000

/**
 * Supervises the local model installer (setup.sh --installed --component ...).
 * One job at a time; output lines are kept bounded for the GUI log widget.
 */
export function createLocalModelInstaller(options: {
  spawn?: typeof spawn
  platform?: string
  arch?: string
  status?: typeof setupStatus
} = {}) {
  const launch = options.spawn ?? spawn
  const platform = options.platform ?? process.platform
  const arch = options.arch ?? process.arch
  const status = options.status ?? setupStatus
  let child: ChildProcess | undefined
  let killTimer: ReturnType<typeof setTimeout> | undefined
  let watchdog: ReturnType<typeof setTimeout> | undefined
  let disposed = false
  let job: InstallJob = { component: "", phase: "idle", message: "", details: "" }
  let lines: string[] = []
  let tail = ""

  function snapshot(): ModelInstallStatus {
    return {
      setup: status(),
      nemotronSupported: setupSupported(platform, arch),
      job: { ...job },
    }
  }

  function output(chunk: Buffer | string): void {
    // Keep native widget text and memory bounded, including unterminated output.
    const text = (tail + chunk.toString()).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    const parts = text.split(/[\r\n]+/)
    tail = (parts.pop() ?? "").slice(-1000)
    for (const part of parts) if (part.trim()) lines.push(part.trim().slice(-1000))
    lines = lines.slice(-12)
    job.details = [...lines, ...(tail.trim() ? [tail.trim()] : [])].join("\n").slice(-4000)
    const latest = tail.trim() || lines.at(-1)
    if (latest && job.phase === "running") job.message = latest.slice(-240)
  }

  function kill(signal: NodeJS.Signals): void {
    if (!child) return
    try {
      // setup, pip and inference children inherit this dedicated process group.
      if (child.pid) process.kill(-child.pid, signal)
      else child.kill(signal)
    } catch {
      try { child.kill(signal) } catch { /* Already exited. */ }
    }
  }

  function onExit(): void { kill("SIGKILL") }

  function start(component: unknown): ModelInstallStatus {
    if (disposed) throw new Error("O instalador foi encerrado.")
    if (component !== "libra" && component !== "nemotron") throw new Error("Modelo local inválido.")
    if (child) throw new Error("Já existe uma instalação em andamento. Aguarde ou cancele antes de iniciar outra.")
    if (!setupSupported(platform, arch)) throw new Error("Instalação não suportada nesta plataforma.")
    const env: NodeJS.ProcessEnv = {
      HOME: homedir(),
      PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
      LANG: process.env.LANG || "C",
    }
    for (const key of ["TMPDIR", "XDG_RUNTIME_DIR", ...NETWORK_KEYS]) {
      if (process.env[key] !== undefined) env[key] = process.env[key]
    }
    lines = []
    tail = ""
    job = { component, phase: "running", message: "Preparando instalação local…", details: "" }
    const script = fileURLToPath(new URL("../../setup.sh", import.meta.url))
    try {
      const current = launch("/bin/sh", [script, "--installed", "--component", component, "--confirm"], {
        env, detached: true, stdio: ["ignore", "pipe", "pipe"],
      })
      child = current
      process.once("exit", onExit)
      watchdog = setTimeout(() => {
        if (child === current && job.phase === "running") {
          job.phase = "failed"
          job.message = "A instalação excedeu uma hora e foi interrompida."
          kill("SIGTERM")
        }
      }, INSTALL_TIMEOUT_MS)
      watchdog.unref()
      current.stdout?.on("data", output)
      current.stderr?.on("data", output)
      current.once("error", (error) => {
        job.phase = "failed"
        job.message = error.message
      })
      current.once("close", (code) => {
        if (child !== current) return
        clearTimeout(killTimer)
        clearTimeout(watchdog)
        process.removeListener("exit", onExit)
        child = undefined
        if (job.phase === "cancelling") {
          job.phase = "cancelled"
          job.message = "Instalação cancelada. Downloads parciais poderão ser retomados."
        } else if (job.phase !== "failed") {
          job.phase = code === 0 ? "completed" : "failed"
          job.message = code === 0 ? "Instalação e validação concluídas." : tail.trim() || lines.at(-1) || `O instalador terminou com código ${code}.`
        }
      })
    } catch (error) {
      job.phase = "failed"
      job.message = error instanceof Error ? error.message : String(error)
      throw error
    }
    return snapshot()
  }

  function cancel(): ModelInstallStatus {
    if (child && job.phase !== "cancelling") {
      job.phase = "cancelling"
      job.message = "Cancelando instalação…"
      kill("SIGTERM")
      killTimer = setTimeout(() => kill("SIGKILL"), 2000)
      killTimer.unref()
    }
    return snapshot()
  }

  function dispose(): void {
    disposed = true
    clearTimeout(killTimer)
    clearTimeout(watchdog)
    kill("SIGKILL")
    process.removeListener("exit", onExit)
    child = undefined
  }

  return { snapshot, start, cancel, dispose }
}
