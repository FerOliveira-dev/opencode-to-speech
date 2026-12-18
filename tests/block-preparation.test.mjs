import assert from "node:assert/strict"
import { createServer } from "node:http"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { build } from "esbuild"
import ts from "typescript"

const bundle = await build({ entryPoints: ["src/tts.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { cleanForSpeech } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`)

test("the server normalizes a raw block once, skips silent Markdown and streams only prepared text", async () => {
  const state = { normalized: [], synthesized: [], formats: [], handlers: undefined }
  globalThis.__blockPreparation = {
    createServer, randomUUID,
    cleanForSpeech: (text, language) => { state.normalized.push(text); return cleanForSpeech(text, language) },
    streamPreparedSpeech: async (text, _settings, write, _signal, format) => {
      state.synthesized.push(text)
      state.formats.push(format)
      const frame = Buffer.alloc(10)
      frame.writeUInt32LE(2)
      write(frame)
    },
  }
  let cleanup
  try {
    const raw = await readFile(new URL("../src/index.ts", import.meta.url), "utf8")
    const helpers = `
      const { createServer, randomUUID, cleanForSpeech, streamPreparedSpeech } = globalThis.__blockPreparation;
      const Plugin = { define: (definition) => definition };
      const Voice = {};
      const retainPocket = () => {};
      const releasePocket = async () => {};
      const stopWhisper = async () => {};
      const warmLibra = async () => {};
      const loadSettings = async () => ({enabled:true,tts:{engine:"libra",libraLanguage:"pt"},stt:{provider:"local"}});
    `
    const output = ts.transpileModule(helpers + raw.replace(/^import[^\r\n]*[\r\n]+/gm, ""), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
    const { default: plugin } = await import(`data:text/javascript;base64,${Buffer.from(output).toString("base64")}`)
    cleanup = await plugin.setup({
      options: {}, session: { hook: async () => ({ dispose: async () => {} }) },
      rpc: { register: async (_contract, handlers) => { state.handlers = handlers } },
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
  } finally { await cleanup?.(); delete globalThis.__blockPreparation }
})
