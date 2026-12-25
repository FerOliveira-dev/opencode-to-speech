import assert from "node:assert/strict"
import { test } from "node:test"
import { conversationModels, filterConversationModels, loadConversationModels } from "../src/gui-ps/conversation-model.ts"

test("voice model options include every enabled chat model, including local providers without variants", () => {
  const models = [
    { id: "toggle", providerID: "p", name: "Toggle", enabled: true, variants: [{ id: "none" }, { id: "high" }] },
    { id: "plain", providerID: "p", enabled: true, capabilities: { reasoning: false } },
    { id: "thinking", providerID: "p", enabled: true, variants: [{ id: "low" }] },
    { id: "unknown", providerID: "p", enabled: true, variants: [] },
    // llama-swap / llama.cpp via @ai-sdk/openai-compatible: no variants,
    // no capabilities.reasoning, no type.
    { id: "Qwen4-35b-a3b-IQ4", providerID: "llama-swap", name: "Qwen 4 35B a3b IQ4", enabled: true, capabilities: { tools: true, input: ["text", "image"], output: ["text"] } },
    { id: "Gemma4-12B-IQ4_XS-uncensored", providerID: "llama-cpp", name: "Gemma 4 12B Uncensored IQ4 XS", enabled: true },
    { id: "disabled", providerID: "p", enabled: false, variants: [{ id: "none" }] },
    { id: "image", providerID: "p", enabled: true, type: "image", variants: [{ id: "none" }] },
    { id: "no-provider", enabled: true },
  ]
  const options = conversationModels(models)
  assert.deepEqual(options.map((option) => option.value), [
    "p/toggle", "p/plain", "p/thinking", "p/unknown",
    "llama-swap/Qwen4-35b-a3b-IQ4", "llama-cpp/Gemma4-12B-IQ4_XS-uncensored",
  ])
  assert.deepEqual(options[0].model, { providerID: "p", modelID: "toggle", variant: "none" })
  assert.deepEqual(options[1].model, { providerID: "p", modelID: "plain" })
  assert.deepEqual(options[4].model, { providerID: "llama-swap", modelID: "Qwen4-35b-a3b-IQ4" })
  assert.deepEqual(options[5].model, { providerID: "llama-cpp", modelID: "Gemma4-12B-IQ4_XS-uncensored" })
})

test("voice model discovery uses the current session's server and directory", async () => {
  const calls = []
  const options = await loadConversationModels({
    Sessions: { Routed: () => ({ id: "current", serverId: "remote", directory: "/project" }) },
    Composer: {},
    Server: { RequestAsync: async (...args) => {
      calls.push(args)
      return { ok: true, json: { data: [] } }
    } },
  })
  assert.deepEqual(options, [])
  assert.equal(calls[0][0], "GET")
  assert.equal(calls[0][1], "/api/model")
  assert.deepEqual(calls[0][3], { timeout: 30, server: "remote", directory: "/project" })
  // Empty catalogs from a routed location fall back to the local catalog.
  assert.equal(calls[1][1], "local:/api/model")
  assert.deepEqual(calls[1][3], { timeout: 30 })
})

test("voice model discovery falls back when the routed location returns no models", async () => {
  const calls = []
  const options = await loadConversationModels({
    Sessions: { Routed: () => ({ id: "current", serverId: "local", directory: "/project" }) },
    Composer: {},
    Server: { RequestAsync: async (_method, url, _body, opts) => {
      calls.push([url, opts])
      if (url === "local:/api/model" && opts.directory) return { ok: true, json: { data: [] } }
      return { ok: true, json: { data: [{ id: "Gemma4-12B-IQ4_XS-think-off", providerID: "llama-cpp", name: "Gemma 4 12B", enabled: true }] } }
    } },
  })
  assert.deepEqual(options.map((option) => option.value), ["llama-cpp/Gemma4-12B-IQ4_XS-think-off"])
  assert.equal(calls.length, 2)
})

test("voice model filter matches names, providers and multiple terms without case or accents", () => {
  const options = [
    { value: "llama-cpp/Gemma4-26B-A4B", label: "Gemma 4 26B A4B · llama-cpp" },
    { value: "github-copilot/claude-opus-5.6", label: "Claude Opus 5.6 · github-copilot" },
    { value: "openrouter/claude-sonnet-5.6", label: "Claude Sonnet 5.6 · openrouter" },
    { value: "openrouter/hy4.1-flash", label: "Hy4.1 flash · openrouter" },
  ]
  assert.equal(filterConversationModels(options, ""), options)
  assert.equal(filterConversationModels(options, "   "), options)
  assert.deepEqual(
    filterConversationModels(options, "claude").map((option) => option.value),
    ["github-copilot/claude-opus-5.6", "openrouter/claude-sonnet-5.6"],
  )
  assert.deepEqual(
    filterConversationModels(options, "CLAUDE sonnet").map((option) => option.value),
    ["openrouter/claude-sonnet-5.6"],
  )
  assert.deepEqual(
    filterConversationModels(options, "gemma4-26b").map((option) => option.value),
    ["llama-cpp/Gemma4-26B-A4B"],
  )
  assert.deepEqual(
    filterConversationModels(options, "llama cpp").map((option) => option.value),
    ["llama-cpp/Gemma4-26B-A4B"],
  )
  assert.deepEqual(filterConversationModels(options, "nao-existe"), [])
})

test("voice model options tolerate missing enabled flags, modelID aliases and bare arrays", () => {
  const options = conversationModels([
    { modelID: "Qwen4-35b-a3b-IQ4", providerId: "llama-swap", name: "Qwen 4 35B" },
    { id: "plain", providerID: "p", enabled: true, variants: { none: {}, high: {} } },
  ])
  assert.deepEqual(options.map((option) => option.value), ["llama-swap/Qwen4-35b-a3b-IQ4", "p/plain"])
  assert.deepEqual(options[1].model, { providerID: "p", modelID: "plain", variant: "none" })
})
