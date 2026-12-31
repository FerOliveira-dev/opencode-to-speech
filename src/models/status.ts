// Validated local model availability.
import { readFileSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export const NEMOTRON_MODEL_NAME = "nemotron-3.5-asr-streaming-0.6b"

const NEMOTRON_FILES = [
  "config.json", "generation_config.json", "processor_config.json",
  "tokenizer.json", "tokenizer_config.json", "model.safetensors",
]

const LIBRA_FILES = [
  "libra-tts/.venv/bin/python",
  "libra-tts/source/libra_tts/api.py",
  "libra-tts/model/config.json",
  "libra-tts/model/tokenizer.json",
  "libra-tts/model/model.safetensors",
  "libra-tts/model/codec.safetensors",
  "libra-tts/model/frontend/en_lexicon.tsv",
  "libra-tts/model/frontend/en_acronyms.txt",
  "libra-tts/model/frontend/zh_rare_tokens.json",
]

function fileAvailable(path: string): boolean {
  try {
    const stat = statSync(path)
    return stat.isFile() && stat.size > 0
  } catch {
    return false
  }
}

/** The official Nemotron checkpoint must be validated with CUDA on Linux. */
function nemotronCaptureReady(path: string): boolean {
  if (!fileAvailable(path)) return false
  try {
    const metadata = JSON.parse(readFileSync(path, "utf8"))
    return metadata?.runtime === "transformers" &&
      metadata?.model === NEMOTRON_MODEL_NAME &&
      (process.platform !== "linux" || metadata?.cuda === true)
  } catch {
    return false
  }
}

export interface SetupStatus {
  supported: boolean
  libraReady: boolean
  nemotronReady: boolean
}

export function modelsRoot(root = join(homedir(), ".local/share/opencode/voice-models")): string {
  return root
}

export function setupSupported(platform: string, arch: string): boolean {
  return (platform === "darwin" && arch === "arm64") || (platform === "linux" && arch === "x64")
}

export function setupStatus(root = join(homedir(), ".local/share/opencode/voice-models")): SetupStatus {
  return {
    supported: setupSupported(process.platform, process.arch),
    libraReady: LIBRA_FILES.every((path) => fileAvailable(join(root, path))),
    nemotronReady:
      fileAvailable(join(root, "nemotron/.venv/bin/python")) &&
      nemotronCaptureReady(join(root, "nemotron/capture.json")) &&
      NEMOTRON_FILES.every((name) => fileAvailable(join(root, "nemotron", NEMOTRON_MODEL_NAME, name))),
  }
}
