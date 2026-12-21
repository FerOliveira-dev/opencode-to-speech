import { execFile } from "node:child_process"
import { mkdtemp, mkdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

let ready: Promise<{ program: string; args: string[] }> | undefined
export async function nativeCaptureRuntime() {
  if (process.platform !== "darwin") throw new Error("Este experimento de captura contínua é exclusivo do macOS.")
  const capture = await (ready ??= (async () => {
    const root = join(tmpdir(), "opencode")
    await mkdir(root, { recursive: true })
    const directory = await mkdtemp(join(root, "voice-capture-"))
    const program = join(directory, "voice-capture")
    const source = fileURLToPath(new URL("../../tools/capture-local/capture.swift", import.meta.url))
    const plist = fileURLToPath(new URL("../../tools/capture-local/Info.plist", import.meta.url))
    await promisify(execFile)("/usr/bin/arch", ["-arm64", "/usr/bin/xcrun", "swiftc", source, "-o", program,
      "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plist], { timeout: 60_000 })
    return { program, args: [] }
  })().catch((error) => { ready = undefined; throw error }))
  return capture
}

