import assert from "node:assert/strict"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"

const { loadSettings } = await importBuild({ entryPoints: ["src/settings/storage.ts"] })

test("plugin settings default to local-only engines and preserve saved values", async () => {
  const fresh = { storage: { get: async () => null, set: async () => {} } }
  const existing = {
    storage: {
      get: async () => ({ enabled: false, stt: { nemotronLanguage: "pt-BR", nemotronGpu: 1 }, tts: { volume: 42 } }),
      set: async () => {},
    },
  }
  const defaults = await loadSettings(fresh)
  assert.equal(defaults.enabled, true)
  assert.equal(defaults.stt.nemotronGpu, null)
  assert.equal(defaults.stt.nemotronLanguage, "auto")
  assert.equal("provider" in defaults.stt, false)
  const saved = await loadSettings(existing)
  assert.equal(saved.enabled, false)
  assert.equal(saved.stt.nemotronLanguage, "pt-BR")
  assert.equal(saved.stt.nemotronGpu, 1)
  assert.equal(saved.tts.volume, 42)
})
