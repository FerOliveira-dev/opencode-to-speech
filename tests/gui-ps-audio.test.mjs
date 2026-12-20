import assert from "node:assert/strict"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import { build } from "esbuild"

const bundle = await build({
  entryPoints: ["src/gui-ps/core.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  external: ["@opencode/plugin", "@opencode/ui"],
  write: false,
})

function fixture(wait = async () => {}) {
  const module = { exports: {} }
  const calls = []
  runInNewContext(bundle.outputFiles[0].text, {
    module,
    exports: module.exports,
    require: () => ({}),
    task: { wait },
    btoa: (binary) => {
      assert.ok(binary.length <= 3072, "encoding must stay bounded on the UI thread")
      return btoa(binary)
    },
    atob: (text) => {
      calls.push(text.length)
      assert.ok(text.length <= 4096, "decoding must stay bounded on the UI thread")
      return atob(text)
    },
  })
  return { decode: module.exports.base64ToBytes, encode: module.exports.bytesToBase64, calls }
}

test("desktop audio decoding yields between bounded blocks and preserves every byte", async () => {
  for (const length of [0, 1, 2, 3, 3071, 3072, 3073, 1_000_000]) {
    let yields = 0
    const { decode, calls } = fixture(async () => { yields++ })
    const input = Buffer.alloc(length)
    for (let i = 0; i < length; i++) input[i] = i % 256
    const output = await decode(input.toString("base64"))
    assert.deepEqual(Buffer.from(output), input)
    assert.equal(yields, calls.length)
    if (length > 3072) assert.ok(yields > 1)
  }
})

test("stop interrupts desktop audio decoding before another block is processed", async () => {
  const controller = new AbortController()
  let yields = 0
  const { decode, calls } = fixture(async () => {
    if (++yields === 2) controller.abort(new Error("stopped"))
  })
  await assert.rejects(decode(Buffer.alloc(20_000).toString("base64"), controller.signal), /stopped/)
  assert.equal(calls.length, 1)
})

test("already cancelled audio never starts decoding", async () => {
  const controller = new AbortController()
  controller.abort(new Error("stopped"))
  const { decode, calls } = fixture()
  await assert.rejects(decode("AAAA", controller.signal), /stopped/)
  assert.equal(calls.length, 0)
})

test("capture encoding yields and preserves Base64 across block boundaries", async () => {
  for (const length of [0, 1, 2, 3, 3071, 3072, 3073, 1_000_000]) {
    let yields = 0
    const { encode } = fixture(async () => { yields++ })
    const input = Buffer.alloc(length)
    for (let i = 0; i < length; i++) input[i] = i % 256
    assert.equal(await encode(input), input.toString("base64"))
    assert.equal(yields, Math.ceil(length / 3072))
  }
})

test("disposal interrupts capture encoding before processing the next block", async () => {
  const controller = new AbortController()
  let yields = 0
  const { encode } = fixture(async () => {
    if (++yields === 2) controller.abort(new Error("disposed"))
  })
  await assert.rejects(encode(Buffer.alloc(20_000), controller.signal), /disposed/)
  assert.equal(yields, 2)
})
