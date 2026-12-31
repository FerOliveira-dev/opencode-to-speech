import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { SttSettings } from "../../settings/schema.ts"
import { cudaDeviceEnv, resolveGpu, type GpuInfo } from "../../platform/gpus.ts"
import type { CaptureRuntime } from "../contracts.ts"

function cudaLibraryPath(root: string): string {
  const libraries: string[] = []
  try {
    for (const python of readdirSync(join(root, "nemotron/.venv/lib"), { withFileTypes: true })) {
      if (!python.isDirectory() || !python.name.startsWith("python")) continue
      const nvidia = join(root, "nemotron/.venv/lib", python.name, "site-packages/nvidia")
      for (const packageDir of readdirSync(nvidia, { withFileTypes: true })) {
        if (!packageDir.isDirectory()) continue
        const lib = join(nvidia, packageDir.name, "lib")
        if (existsSync(lib)) libraries.push(lib)
      }
    }
  } catch { /* Missing CUDA libraries are reported by the worker before capture. */ }
  return [...new Set(libraries)].sort().join(":")
}

export function nemotronEnvironment(root: string, device?: GpuInfo): Record<string, string> {
  const env: Record<string, string> = {}
  const libraries = cudaLibraryPath(root)
  if (process.platform === "linux" && libraries) env.LD_LIBRARY_PATH = libraries
  if (device) Object.assign(env, cudaDeviceEnv(device))
  return env
}

export function nemotronArgs(script: string, model: string, language?: string): string[] {
  return [script, model, language || "auto"]
}

export async function nemotronRuntime(settings?: SttSettings): Promise<CaptureRuntime> {
  const root = join(homedir(), ".local/share/opencode/voice-models")
  const program = join(root, "nemotron/.venv/bin/python")
  const cuda = process.platform === "linux"
  const modelName = "nemotron-3.5-asr-streaming-0.6b"
  const modelFiles = ["config.json", "generation_config.json", "processor_config.json",
    "tokenizer.json", "tokenizer_config.json", "model.safetensors"]
  const model = join(root, "nemotron", modelName)
  const capturePath = join(root, "nemotron/capture.json")
  if (!existsSync(program) || !existsSync(capturePath) ||
      !modelFiles.every(name => existsSync(join(model, name)))) {
    throw new Error("Instale ou atualize o Nemotron em STT para preparar a captura contínua compartilhada. Alternativa: ./setup.sh --component nemotron.")
  }
  let metadata: Record<string, unknown> = {}
  try { metadata = JSON.parse(readFileSync(capturePath, "utf8")) } catch { /* Invalid metadata is rejected. */ }
  const validated = metadata.runtime === "transformers" &&
    metadata.model === modelName &&
    (!cuda || metadata.cuda === true)
  if (!validated) {
    throw new Error("O Nemotron oficial (Transformers) não foi validado com CUDA. Reinstale o Nemotron pelo setup; fallback para CPU não será aceito.")
  }
  const script = fileURLToPath(new URL("../../../tools/nemotron-local/dictate.py", import.meta.url))
  const microphone = fileURLToPath(new URL("../../../tools/nemotron-local/microphone.py", import.meta.url))
  const officialStreaming = fileURLToPath(new URL("../../../tools/nemotron-local/official_streaming.py", import.meta.url))
  const revision = createHash("sha256")
    .update(await readFile(script))
    .update(await readFile(microphone))
    .update(await readFile(officialStreaming))
    .digest("hex")
  const device = await resolveGpu(settings?.nemotronGpu)
  const env = nemotronEnvironment(root, device)
  return {
    program,
    args: nemotronArgs(script, model, settings?.nemotronLanguage),
    ...(Object.keys(env).length ? { env } : {}),
    resident: true,
    revision,
  }
}
