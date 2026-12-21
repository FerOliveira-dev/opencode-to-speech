import assert from "node:assert/strict"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { importBuild } from "./helpers/build-module.mjs"
import { loadServer } from "./helpers/server-module.mjs"

const { cleanForSpeech } = await importBuild({ entryPoints: ["src/tts.ts"] })

test("the server normalizes a raw block once, skips silent Markdown and streams only prepared text", async () => {
  const state = { normalized: [], synthesized: [], formats: [], handlers: undefined }
  const { plugin } = await loadServer({
    createServer, randomUUID,
    cleanForSpeech: (text, language) => { state.normalized.push(text); return cleanForSpeech(text, language) },
    streamPreparedSpeech: async (text, _settings, write, _signal, format) => {
      state.synthesized.push(text)
      state.formats.push(format)
      const frame = Buffer.alloc(10)
      frame.writeUInt32LE(2)
      write(frame)
    },
  })
  let cleanup
  try {
    cleanup = await plugin.setup({
      options: {}, session: { hook: async () => ({ dispose: async () => {} }) },
      rpc: { register: async (_contract, handlers) => { state.handlers = handlers } },
      client: {},
    })
    const call = { error: (_code, message) => { throw new Error(message) } }
    const empty = await state.handlers.speakPrepare({ text: "```js\nconst secret = 1\n```" }, call)
    assert.deepEqual(empty, { id: "", url: "", empty: true })
    assert.deepEqual(state.synthesized, [])
    const prepared = await state.handlers.speakPrepare({ text: "p.s." }, call)
    const response = await fetch(prepared.url)
    assert.equal(response.status, 200)
    assert.equal((await response.arrayBuffer()).byteLength, 10)
    assert.deepEqual(state.normalized, ["```js\nconst secret = 1\n```", "p.s."])
    assert.deepEqual(state.synthesized, ["post scriptum"])
    await state.handlers.speakCancel({ id: prepared.id })
    const native = await state.handlers.speakPrepare({ text: "Teste nativo.", format: "wav" }, call)
    const nativeResponse = await fetch(native.url)
    assert.equal(nativeResponse.headers.get("content-type"), "audio/wav")
    await nativeResponse.arrayBuffer()
    assert.equal(state.formats.at(-1), "wav")
    await state.handlers.speakCancel({ id: native.id })
    for (const [text, expected] of [
      ["## Título", "Título."],
      ["2req/h e 2mensagens/s.", "duas requisições por hora e duas mensagens por segundo."],
    ]) {
      const before = state.normalized.length
      const block = await state.handlers.speakPrepare({ text }, call)
      const audio = await fetch(block.url)
      assert.equal(audio.status, 200)
      await audio.arrayBuffer()
      assert.equal(state.normalized.length, before + 1)
      assert.equal(state.synthesized.at(-1), expected)
      await state.handlers.speakCancel({ id: block.id })
    }
  } finally {
    await cleanup?.()
    delete globalThis.__serverTest
  }
})
