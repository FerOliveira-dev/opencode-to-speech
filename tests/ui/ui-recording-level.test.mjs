import assert from "node:assert/strict"
import { test } from "node:test"
import { recordingLevel } from "../../src/ui/settings/recording-level.ts"

test("the original microphone feedback has a noise floor and fast attack", () => {
  assert.equal(recordingLevel(0, 0.005), 0)
  assert.equal(recordingLevel(0, 1), 0.45)
  assert.equal(recordingLevel(0.45, 1), 0.6975)
})

test("the original microphone feedback releases slowly and stays bounded", () => {
  assert.equal(recordingLevel(1, 0), 0.85)
  let level = 0
  for (let index = 0; index < 100; index++) {
    level = recordingLevel(level, 10)
    assert.ok(level >= 0 && level <= 1)
  }
})
