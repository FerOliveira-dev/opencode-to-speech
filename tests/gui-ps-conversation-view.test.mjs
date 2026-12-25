import assert from "node:assert/strict"
import { test } from "node:test"
import { runCommonJs } from "./helpers/build-module.mjs"

// conversation-view pulls ui/core at module level; the drift maths is pure, so
// a stub ui is enough to import it.
const module = { exports: await runCommonJs({
  entryPoints: ["src/gui-ps/conversation-view.ts"],
  external: ["@opencode/plugin", "@opencode/ui"],
}, {
  require: (name) => {
    if (name === "@opencode/ui") return new Proxy({}, { get: (_t, key) => (...args) => ({ type: key, ...args[0] }) })
    if (name === "@opencode/plugin") return {}
    throw new Error(`unexpected require: ${name}`)
  },
}) }
const { orbCloudDrift } = module.exports

test("clouds wander on both axes with bounded, continuous motion", () => {
  let maxX = 0, maxY = 0, maxStep = 0
  let prev = null
  // Two minutes at finer-than-frame granularity: every sample must stay close
  // to its neighbour (no snap-back, no sawtooth reset) and inside the canvas.
  for (let t = 0; t < 120; t += 0.05) {
    const clouds = orbCloudDrift(t, 1)
    assert.equal(clouds.length, 2)
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i]
      maxX = Math.max(maxX, Math.abs(cloud.x))
      maxY = Math.max(maxY, Math.abs(cloud.y))
      if (prev) {
        maxStep = Math.max(maxStep, Math.hypot(cloud.x - prev[i].x, cloud.y - prev[i].y))
      }
    }
    prev = clouds.map((c) => ({ x: c.x, y: c.y }))
  }
  // Amplitudes sum to ~4.9/3.7 points per axis at full gain; the clouds live in
  // a 90px orb clipped at radius 45, so this range reads as drifting inside it.
  assert.ok(maxX > 2 && maxX < 6, `horizontal wander bounded and visible: ${maxX}`)
  assert.ok(maxY > 1.5 && maxY < 5, `vertical wander present: ${maxY}`)
  // Peak speed is amplitude × angular frequency ≈ 4 px/s; a 0.05 s sample must
  // never jump more than a fraction of a pixel, which rules out hard resets.
  assert.ok(maxStep < 0.5, `consecutive frames stay continuous: ${maxStep}`)
})

test("each cloud wanders on both axes, changing direction often", () => {
  // A Lissajous wander reverses direction many times a minute; a vertical bob
  // or a linear ramp would show almost no horizontal flips. This is what keeps
  // the motion reading as floating instead of pumping or scrolling.
  for (let ci = 0; ci < 2; ci++) {
    let maxX = 0, maxY = 0, flipsX = 0, flipsY = 0, prev = null
    for (let t = 0; t < 60; t += 0.1) {
      const c = orbCloudDrift(t, 0.8)[ci]
      maxX = Math.max(maxX, Math.abs(c.x))
      maxY = Math.max(maxY, Math.abs(c.y))
      if (prev) {
        if (Math.sign(c.x) !== Math.sign(prev.x)) flipsX++
        if (Math.sign(c.y) !== Math.sign(prev.y)) flipsY++
      }
      prev = c
    }
    assert.ok(maxX > 2, `cloud ${ci} travels horizontally: ${maxX}`)
    assert.ok(maxY > 1.5, `cloud ${ci} also travels vertically: ${maxY}`)
    assert.ok(flipsX >= 8 && flipsY >= 8, `cloud ${ci} keeps changing direction (${flipsX}x, ${flipsY}y per minute)`)
  }
})

test("audio level amplifies the wander without changing its shape", () => {
  for (let t = 0; t < 30; t += 0.21) {
    const quiet = orbCloudDrift(t, 0)
    const loud = orbCloudDrift(t, 1)
    for (let i = 0; i < 2; i++) {
      assert.ok(Math.abs(loud[i].x) >= Math.abs(quiet[i].x) - 1e-9, "louder audio never shrinks the drift")
      assert.ok(Math.abs(loud[i].rotate) >= Math.abs(quiet[i].rotate) - 1e-9)
    }
  }
  const quiet = orbCloudDrift(4.2, 0)[0]
  const loud = orbCloudDrift(4.2, 1)[0]
  assert.ok(Math.abs(loud.x / quiet.x - (0.8 + 0.4) / 0.8) < 0.01, "gain scales by level")
})

test("silence still leaves the clouds breathing", () => {
  const still = orbCloudDrift(0, 0)[0]
  const later = orbCloudDrift(2.5, 0)[0]
  assert.notEqual(still.x, later.x, "level 0 does not freeze the pose")
  assert.ok(Math.abs(still.y) + Math.abs(later.y) > 0.5, "there is motion even when quiet")
})
