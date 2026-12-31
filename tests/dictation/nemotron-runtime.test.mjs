import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { nemotronArgs, nemotronEnvironment, nemotronRuntime } = await importBuild({ entryPoints: ["src/dictation/nemotron/runtime.ts"] })

function fixture(home, capture) {
  const root = join(home, ".local/share/opencode/voice-models")
  const directory = join(root, "nemotron")
  const model = join(directory, "nemotron-3.5-asr-streaming-0.6b")
  mkdirSync(join(directory, ".venv/bin"), { recursive: true })
  writeFileSync(join(directory, ".venv/bin/python"), "fixture")
  writeFileSync(join(directory, "capture.json"), JSON.stringify(capture))
  mkdirSync(model, { recursive: true })
  const files = ["config.json", "generation_config.json", "processor_config.json",
    "tokenizer.json", "tokenizer_config.json", "model.safetensors"]
  for (const name of files) writeFileSync(join(model, name), "fixture")
  const libraries = ["cublas", "cudnn"].map(name => join(directory, ".venv/lib/python3.12/site-packages/nvidia", name, "lib"))
  for (const library of libraries) mkdirSync(library, { recursive: true })
  return libraries
}

test("Linux Nemotron runtime rejects CPU metadata and notifies reinstall", async () => {
  if (process.platform !== "linux") return
  const home = mkdtempSync(join(tmpdir(), "nemotron-cpu-"))
  const previous = process.env.HOME
  try {
    fixture(home, { streaming: true })
    process.env.HOME = home
    await assert.rejects(nemotronRuntime(), /CUDA/)
  } finally {
    process.env.HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
})

test("Nemotron runtime passes CUDA libraries and the selected GPU to the worker", () => {
  const home = mkdtempSync(join(tmpdir(), "nemotron-runtime-"))
  try {
    const libraries = fixture(home, {
      streaming: true,
      cuda: true,
      runtime: "transformers",
      model: "nemotron-3.5-asr-streaming-0.6b",
    })
    const root = join(home, ".local/share/opencode/voice-models")
    const device = { index: 1, uuid: "GPU-11111111-1111-1111-1111-111111111111", name: "GPU One" }
    const env = nemotronEnvironment(root, device)
    assert.equal(env.CUDA_VISIBLE_DEVICES, "GPU-11111111-1111-1111-1111-111111111111")
    if (process.platform === "linux") {
      assert.equal(env.LD_LIBRARY_PATH, [...libraries].sort().join(":"))
    } else {
      assert.equal(env.LD_LIBRARY_PATH, undefined)
    }
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test("Nemotron runtime forwards the selected model language and defaults to auto", () => {
  assert.deepEqual(nemotronArgs("dictate.py", "model", "pt-BR"), ["dictate.py", "model", "pt-BR"])
  assert.deepEqual(nemotronArgs("dictate.py", "model"), ["dictate.py", "model", "auto"])
})
