import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { CaptureRuntime } from "../contracts"

export async function nemotronRuntime(): Promise<CaptureRuntime> {
  const root = join(homedir(), ".local/share/opencode/voice-models")
  const program = join(root, "nemotron/.venv/bin/python")
  const model = join(root, "nemotron/sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11")
  if (!existsSync(program) || !existsSync(join(root, "nemotron/capture.json")) || !["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"].every(name => existsSync(join(model, name)))) {
    throw new Error("Instale ou atualize o Nemotron em STT para preparar a captura contínua compartilhada. Alternativa: setup.sh --stt nemotron.")
  }
  const script = fileURLToPath(new URL("../../../tools/nemotron-local/dictate.py", import.meta.url))
  const microphone = fileURLToPath(new URL("../../../tools/nemotron-local/microphone.py", import.meta.url))
  const revision = createHash("sha256").update(await readFile(script)).update(await readFile(microphone)).digest("hex")
  return { program, args: [script, model], resident: true, revision }
}
