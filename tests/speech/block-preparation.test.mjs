import assert from "node:assert/strict"
import { createServer as createHttpServer } from "node:http"
import { randomUUID as createID } from "node:crypto"
import { test } from "node:test"
import { importBuild } from "../helpers/build-module.mjs"
import { loadServer } from "../helpers/server-module.mjs"

const { cleanForSpeech } = await importBuild({ entryPoints: ["src/reading/synthesis.ts"] })

test("the server normalizes a raw block once, skips silent Markdown and streams only prepared text", async () => {
  const state = { normalized: [], synthesized: [], formats: [], handlers: undefined }
  const { plugin } = await loadServer({
    createServer: createHttpServer, randomUUID: createID,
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
    const empty = await state.handlers.openReplyStream({ content: "```js\nconst secret = 1\n```" }, call)
    assert.deepEqual(empty, { streamID: "", streamURL: "", empty: true })
    assert.deepEqual(state.synthesized, [])
    const prepared = await state.handlers.openReplyStream({ content: "p.s." }, call)
    const response = await fetch(prepared.streamURL)
    assert.equal(response.status, 200)
    assert.equal((await response.arrayBuffer()).byteLength, 10)
    assert.deepEqual(state.normalized, ["```js\nconst secret = 1\n```", "p.s."])
    assert.deepEqual(state.synthesized, ["post scriptum"])
    await state.handlers.closeReplyStream({ streamID: prepared.streamID })
    const native = await state.handlers.openReplyStream({ content: "Teste nativo.", container: "wav" }, call)
    const nativeResponse = await fetch(native.streamURL)
    assert.equal(nativeResponse.headers.get("content-type"), "audio/wav")
    await nativeResponse.arrayBuffer()
    assert.equal(state.formats.at(-1), "wav")
    await state.handlers.closeReplyStream({ streamID: native.streamID })
    for (const [text, expected] of [
      ["## Título", "Título."],
      ["2req/h e 2mensagens/s.", "duas requisições por hora e duas mensagens por segundo."],
    ]) {
      const before = state.normalized.length
      const block = await state.handlers.openReplyStream({ content: text }, call)
      const audio = await fetch(block.streamURL)
      assert.equal(audio.status, 200)
      await audio.arrayBuffer()
      assert.equal(state.normalized.length, before + 1)
      assert.equal(state.synthesized.at(-1), expected)
      await state.handlers.closeReplyStream({ streamID: block.streamID })
    }
  } finally {
    await cleanup?.()
    delete globalThis.__serverTest
  }
})
