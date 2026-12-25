// Run explicitly with a native OpenCode binary, never as a mocked UI test.
// OPENCODE_NATIVE_BINARY=/usr/bin/opencode node tests/gui-ps-native.mjs
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { cp, mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { createInterface } from "node:readline"
import { build } from "esbuild"

const dir = await mkdtemp("/tmp/opencode/voice-native-")
const pluginDir = `${dir}/plugin`
await mkdir(pluginDir)
await mkdir(`${dir}/config`)
await mkdir(`${dir}/data`)
await cp("gui/icons", `${pluginDir}/icons`, { recursive: true })
await writeFile(`${pluginDir}/plugin.toml`, [
  'id = "voice-native-test"', 'name = "Voice native test"', 'version = "0.0.0"',
  'contract = "1.22"', 'entry = "init.js"', 'capabilities = ["microphone", "server-write"]', "",
].join("\n"))
await build({
  entryPoints: ["tests/fixtures/gui-ps-native.ts"], bundle: true, format: "cjs",
  target: "es2021", external: ["@opencode/*", "@rune/*"], outfile: `${pluginDir}/init.js`,
  logLevel: "silent",
})
const scene = process.env.NATIVE_SCENE || "session"
const child = spawn(process.env.OPENCODE_NATIVE_BINARY || "/usr/bin/opencode", [
  "--scene", scene, "--plugin-dir", pluginDir, "--realtime", "--duration", "180",
  "--inspect-socket", "stdin", "--size", process.env.NATIVE_SIZE || "1280x844", "--scale", "1",
], {
  cwd: dir,
  env: { ...process.env, OPENCODE_CONFIG_DIR: `${dir}/config`, XDG_DATA_HOME: `${dir}/data` },
  stdio: ["pipe", "pipe", "pipe"],
})
const pending = new Map()
let next = 0
let stderr = ""
child.stderr.on("data", (chunk) => { stderr += chunk })
createInterface({ input: child.stdout }).on("line", (line) => {
  if (!line.startsWith("{")) return
  const response = JSON.parse(line)
  const waiter = pending.get(response.id)
  if (!waiter) return
  pending.delete(response.id)
  clearTimeout(waiter.timer)
  if (response.error) waiter.reject(new Error(`${waiter.method}: ${JSON.stringify(response.error)}`))
  else waiter.resolve(response.result)
})
child.on("exit", (code) => {
  for (const waiter of pending.values()) {
    clearTimeout(waiter.timer)
    waiter.reject(new Error(`Native process exited (${code}): ${stderr}`))
  }
  pending.clear()
})
function rpc(method, params = {}) {
  const id = ++next
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`Timed out: ${method}; ${stderr}`))
    }, 30_000)
    pending.set(id, { resolve, reject, timer, method: `${method} ${JSON.stringify(params)}` })
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
  })
}
const labels = {
  "voice-mic": ["Ditar", "Cancelar gravação"],
  "voice-transcribe": ["Só transcrever"],
  "voice-send": ["Transcrever e enviar mensagem (Enter)", "Transcrever e enviar"],
  "voice-retry": ["Tentar novamente"],
  "voice-discard": ["Descartar áudio"],
  "voice-conversation": ["Iniciar conversa por voz", "Encerrar conversa por voz"],
}
const tree = async () => (await rpc("tree")).tree.elements.map((node) => {
  if (node.role !== "button") return node
  const alias = Object.keys(labels).find((key) => labels[key].includes(node.label))
  if (alias) return { ...node, nativeKey: node.key, key: alias }
  return node
})
const input = (event) => rpc("input", { event, paced: true })
const tap = async (key) => {
  const nodes = await tree()
  const node = nodes.find((node) => node.key === key)
    || nodes.find((node) => node.role === "button" && node.label === key)
  assert.ok(node, key)
  return input({ type: "tap", key: node.path })
}
const wait = (key) => rpc("wait", { text: labels[key]?.[0] || key, timeout: 20 })
const waitText = async (text) => {
  const expected = nodesFindPrompt(text)
  for (let attempt = 0; attempt < 80; attempt++) {
    const nodes = await tree()
    if (expected(nodes)) return nodes
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for prompt text: ${text}`)
}
const nodesFindPrompt = (text) => (nodes) => Boolean(nodes.find((node) => node.key === "prompt")?.text?.includes(text))
const status = (nodes) => nodes.find((node) => node.role === "button" && node.label?.startsWith("phase="))?.label
async function assertPhase(phase) {
  const draft = (await tree()).find((node) => node.key === "prompt")?.path.includes("/draft/")
  await rpc("wait", { text: draft ? ({ idle: "Ditar", recording: "Só transcrever", error: "Tentar novamente" })[phase] : `phase=${phase};`, timeout: 20 })
  await rpc("wait", { idle: true, timeout: 5 })
  const nodes = await tree()
  if (!draft) assert.ok(status(nodes)?.includes(`phase=${phase};`), status(nodes))
  return nodes
}
async function assertRecording() {
  await wait("voice-transcribe")
  const nodes = await assertPhase("recording")
  for (const key of ["voice-mic", "voice-transcribe", "voice-send"]) {
    const node = nodes.find((node) => node.key === key)
    assert.ok(node, `${key} mounted`)
    assert.ok(node.path.includes("composer-toolbar-items") && node.path.includes("slot:composer.toolbar:composer-dictation"), `${key} is inside the composer toolbar`)
    assert.ok(node.rect[3] <= 32, "controls fit the composer instead of overflowing it")
    assert.ok(node.rect[0] >= 0 && node.rect[0] + node.rect[2] <= Number((process.env.NATIVE_SIZE || "1280x844").split("x")[0]))
  }
  assert.ok(nodes.find((node) => node.key === "prompt").focused, "Enter still targets the composer")
  return nodes
}
try {
  await rpc("hello")
  await wait("voice-mic")
  let nodes
  nodes = await tree()
  const micIdle = nodes.find((node) => node.key === "voice-mic")
  const conversation = nodes.find((node) => node.key === "voice-conversation")
  assert.ok(conversation, "conversation wave button mounted")
  assert.ok(conversation.rect[0] > micIdle.rect[0], "conversation button is to the right of dictation")
  assert.ok(Math.abs(conversation.rect[1] - micIdle.rect[1]) < 2, "conversation and dictation share the toolbar row")
  await tap("voice-conversation")
  await rpc("wait", { text: "Encerrar conversa por voz", timeout: 10 })
  nodes = await tree()
  assert.ok(status(nodes).includes("conversation=listening"), status(nodes))
  await rpc("wait", { text: "Silenciar microfone da conversa", timeout: 10 })
  await rpc("wait", { idle: true, timeout: 5 })
  await rpc("snap", { path: `${dir}/conversation-active.png` })
  await tap("Simulate voice audio")
  await rpc("wait", { text: "level=0.875", timeout: 10 })
  await rpc("wait", { idle: true, timeout: 5 })
  await rpc("snap", { path: `${dir}/conversation-speaking.png` })
  await tap("Silenciar microfone da conversa")
  await rpc("wait", { text: "Ativar microfone da conversa", timeout: 10 })
  await rpc("wait", { idle: true, timeout: 5 })
  await rpc("snap", { path: `${dir}/conversation-muted.png` })
  await tap("Ativar microfone da conversa")
  await tap("voice-conversation")
  await rpc("wait", { text: "Iniciar conversa por voz", timeout: 10 })
  nodes = await tree()
  assert.ok(status(nodes).includes("conversation=idle"), status(nodes))
  if (scene !== "draft") {
    const read = (await tree()).find(node => node.key === "voice-read-last")
    await input({ type: "move", x: read.rect[0] + 12, y: read.rect[1] + 12 })
    await rpc("wait", { text: "CTRL", timeout: 5 })
    await rpc("snap", { path: `${dir}/reading-shortcut-tooltip.png` })
  }
  // Playback state is deterministic here; the toolbar/cache and clicks are real.
  if (scene === "draft") await tap("Simulate reading")
  else await tap("voice-read-last")
  await rpc("wait", { text: "Parar toda a leitura", timeout: 10 })
  await tap("Next reading step")
  nodes = await tree()
  const mic = nodes.find(node => node.key === "voice-mic")
  const stopReading = nodes.find(node => node.key === "voice-stop-reading")
  assert.ok(stopReading, "intermediate steps must not lose the reading stop")
  assert.ok(stopReading.rect[0] < mic.rect[0], "reading stop is left of the microphone")
  assert.ok(Math.abs(stopReading.rect[1] - mic.rect[1]) < 2, "same toolbar row")
  await input({ type: "move", x: stopReading.rect[0] + 12, y: stopReading.rect[1] + 12 })
  await rpc("wait", { text: "CTRL", timeout: 5 })
  await rpc("snap", { path: `${dir}/stop-shortcut-tooltip.png` })
  await input({ type: "move", x: mic.rect[0] + 12, y: mic.rect[1] + 12 })
  await rpc("wait", { text: "CTRL", timeout: 5 })
  await rpc("snap", { path: `${dir}/dictation-shortcut-tooltip.png` })
  await rpc("snap", { path: `${dir}/reading-stop.png` })
  await tap("voice-stop-reading")
  nodes = await tree()
  assert.equal(nodes.some(node => node.key === "voice-stop-reading" && !node.exiting), false)
  assert.ok(nodes.some(node => node.key === "voice-read-last" && !node.exiting), "stop returns to a speaker")
  if (scene !== "draft") {
    await tap("prompt")
    await input({ type: "key", name: "a", code: "KeyA", base: "a", ctrl: true, alt: true })
    await rpc("wait", { text: "Parar toda a leitura", timeout: 10 })
    await input({ type: "key", name: "a", code: "KeyA", base: "a", ctrl: true, alt: true })
    nodes = await tree()
    assert.equal(nodes.some(node => node.key === "voice-stop-reading" && !node.exiting), false)
    assert.equal(nodes.find(node => node.key === "prompt").text, "", "shortcut must not type a")
  }
  // Exercise the plugin's default chord in a fresh profile, without rebinding
  // any native shortcut or invoking Commands.Run to simulate keyboard input.
  // Include the physical key and unmodified base, as native keyboard input does:
  // without base, synthetic Ctrl+Alt text is treated as AltGr layout text.
  await tap("prompt")
  await input({ type: "key", name: "s", code: "KeyS", base: "s", ctrl: true, alt: true })
  await assertRecording()
  await input({ type: "key", name: "s", code: "KeyS", base: "s", ctrl: true, alt: true })
  nodes = await assertPhase("idle")
  if (scene !== "draft") assert.ok(status(nodes).includes("sent=Transcrição nativa de teste."))

  // Ordinary Enter must continue to use the host's real submission path.
  await tap("prompt")
  for (const name of "mensagem") await input({ type: "key", name })
  await input({ type: "key", name: "Enter" })
  nodes = await assertPhase("idle")
  assert.equal(nodes.find((node) => node.key === "prompt").text, "")

  await tap("voice-mic")
  await assertRecording()
  await rpc("snap", { path: `${dir}/recording.png` })
  await tap("voice-mic")
  nodes = await assertPhase("idle")
  if (scene !== "draft") assert.ok(status(nodes).includes("held=false"))

  // Pointer click -> recording -> transcript inserted into the real editor.
  await tap("voice-mic")
  await assertRecording()
  await tap("voice-transcribe")
  await assertPhase("idle")
  await waitText("Transcrição nativa de teste.")
  nodes = await tree()
  assert.ok(nodes.find((node) => node.key === "prompt").text.includes("Transcrição nativa de teste."))
  await tap("prompt")
  await input({ type: "key", name: "a", cmd: true })
  await input({ type: "key", name: "Backspace" })

  // Send uses the production state machine and the native editor.
  await tap("voice-mic")
  await assertRecording()
  await tap("voice-send")
  nodes = await assertPhase("idle")
  assert.ok(status(nodes).includes("sent=Transcrição nativa de teste."))

  // Failed transcription retains audio and retry restores a usable editor.
  await tap("Fail next")
  await tap("voice-mic")
  await assertRecording()
  await tap("voice-transcribe")
  await wait("voice-retry")
  await assertPhase("error")
  await tap("voice-retry")
  await assertPhase("idle")
  await waitText("Transcrição nativa de teste.")
  nodes = await tree()
  assert.ok(nodes.find((node) => node.key === "prompt").text.includes("Transcrição nativa de teste."))
  assert.doesNotMatch(stderr, /ran longer than|panicked|unhandled/i)
  console.log(`Native ${scene} ${process.env.NATIVE_SIZE || "1280x844"}: default Ctrl+Alt+S starts/finishes dictation, ordinary Enter, cancel, transcribe, send, retry, focus and composer layout passed. Screenshots: ${dir}`)
} catch (error) {
  console.error(stderr)
  console.error(status(await tree()))
  console.error((await tree()).filter((node) => node.key?.startsWith("voice-") || node.key === "native-test-status" || node.key === "prompt"))
  await rpc("snap", { path: `${dir}/failed.png` })
  console.error(`Native failure snapshot: ${dir}/failed.png`)
  throw error
} finally {
  try { await rpc("quit", { confirm: true }) } catch { child.kill("SIGTERM") }
}
