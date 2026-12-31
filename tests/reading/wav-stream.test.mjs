import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const raw = await readFile(new URL("../../src/reading/synthesis.ts", import.meta.url), "utf8")
const source = raw.slice(raw.indexOf("export async function streamPreparedSpeech"), raw.indexOf("export function ttsMimeType"))
const code = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText

function fixture() {
  const writes = []
  let emit
  let finish
  const module = { exports: {} }
  runInNewContext(code, {
    module, exports: module.exports, Buffer,
    synthesizeLibra: (_chunks, _signal, options) => {
      emit = options.onAudio
      return new Promise((resolve) => { finish = resolve })
    },
  })
  return {
    writes,
    start: (format) => module.exports.streamPreparedSpeech("Já normalizado.", {}, (chunk) => writes.push(chunk), undefined, format),
    emit: (pcm) => emit(pcm), finish: () => finish(),
  }
}

test("native WAV transport sends its header and PCM before synthesis finishes", async () => {
  const { writes, start, emit, finish } = fixture()
  let done = false
  const streaming = start("wav").then(() => { done = true })
  const first = Buffer.from([1, 2, 3, 4])
  emit(first)
  assert.equal(done, false)
  assert.equal(writes.length, 2)
  const header = writes[0]
  assert.equal(header.length, 44)
  assert.equal(header.toString("ascii", 0, 4), "RIFF")
  assert.equal(header.readUInt32LE(4), 0xffffffff)
  assert.equal(header.readUInt32LE(24), 24000)
  assert.equal(header.toString("ascii", 36, 40), "data")
  assert.deepEqual(writes[1], first)
  const second = Buffer.from([5, 6])
  emit(second)
  finish()
  await streaming
  assert.deepEqual(Buffer.concat(writes.slice(1)), Buffer.concat([first, second]))
})

test("clients retain the framed PCM transport and terminal marker", async () => {
  const { writes, start, emit, finish } = fixture()
  const streaming = start()
  const pcm = Buffer.from([1, 2, 3, 4])
  emit(pcm)
  finish()
  await streaming
  assert.equal(writes[0].readUInt32LE(), pcm.length)
  assert.deepEqual(writes[0].subarray(4), pcm)
  assert.deepEqual(writes[1], Buffer.alloc(4))
})
