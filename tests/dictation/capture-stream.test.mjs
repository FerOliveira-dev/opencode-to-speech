import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"

test("continuous microphone capture and live recognition preserve a single stream without recorded snapshots", () => {
  const result = spawnSync(process.env.TEST_PYTHON || "python3", [
    "-m", "unittest", "discover", "-s", "tests/dictation", "-p", "capture_stream_test.py",
  ], {
    encoding: "utf8", timeout: 20_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  })
  assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error))
})
