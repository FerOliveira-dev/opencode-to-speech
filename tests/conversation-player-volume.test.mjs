import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import { test } from "node:test"

const managed = join(homedir(), ".local/share/opencode/voice-models/nemotron/.venv/bin/python")
const python = process.env.VOICE_NATIVE_PYTHON || (existsSync(managed) ? managed : "python3")
const available = spawnSync(python, ["-c", "import numpy"], { encoding: "utf8", timeout: 10000 }).status === 0

test("conversation player applies menu volume to actual PCM, including queued audio", {
  skip: available ? false : "Python with NumPy is required for offline PCM validation",
}, () => {
  const result = spawnSync(python, ["tests/fixtures/conversation-player-volume.py"], {
    encoding: "utf8", timeout: 15000,
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  assert.match(result.stdout, /live buffered changes.*passed/)
})
