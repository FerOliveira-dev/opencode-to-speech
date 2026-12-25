import assert from "node:assert/strict"
import { test } from "node:test"
import { prepareCommonJs } from "./helpers/build-module.mjs"
const prepared = await prepareCommonJs({ entryPoints: ["src/gui-ps/dictation/controller.ts"],
  external: ["@opencode/plugin", "@opencode/ui"] })
function fixture(resident = false, provider = "nemotron") {
  let now = 0
  const module = { exports: prepared.run({ require: () => ({}), Date: { now: () => now } }) }
  const calls = []
  let output, resolveExit
  const listeners = new Set()
  const handlers = new Map()
  const state = { id: "original", draft: "Rascunho", delay: null, fail: false, revision: undefined }
  const process = {
    Output: { Connect: (fn) => {
      listeners.add(fn)
      output = (...args) => { for (const listener of listeners) listener(...args) }
      return { Disconnect() { listeners.delete(fn) } }
    } },
    WaitAsync: () => new Promise((resolve) => { resolveExit = resolve }),
    Write: (line) => { calls.push(["write", line]); return true }, Kill: () => calls.push(["kill"]),
  }
  const regular = { active: () => false, state: { phase: "idle" },
    toggle: async () => calls.push(["regular-start"]),
    target: () => "session:local:original", dispose() {},
    sendTranscript: async (text, target) => calls.push(["send", text, target]) }
  const rt = { settings: { enabled: true, stt: { provider } },
    ctx: { AddCommand() {}, AddComposerPill: () => ({ Refresh() {}, Withdraw() {} }) },
    S: { Sessions: { Routed: () => ({ id: state.id }) }, Tabs: { List: () => state.tabs ?? [] },
      System: { RandomId: () => "test" },
      Server: { EncodeUri: (id) => id,
        RequestAsync: async (_method, _url, payload) => { calls.push(["send", payload.text, `session:local:${state.id}`]); return { ok: true } },
        OnEvent: (name) => ({ Connect: (fn) => { handlers.set(name, fn); return { Disconnect() {} } } }) },
      Composer: { Active: () => true, Text: () => state.draft, SetText: (text) => { state.draft = text } },
      Process: { Spawn: (spec) => { calls.push(["spawn"]); calls.push(["initial-stdin", spec.stdin, spec.keepStdin]); return process } } },
    rpc: async (method, input) => {
      if (method === "captureRuntime") { calls.push(["runtime", input.engine]); return { program: "capture", args: [], resident, revision: state.revision } }
      if (method === "debugLog") return { ok: true }
      calls.push(["transcribe", input.audioBase64])
      if (state.fail) throw new Error("Whisper local: HTTP 400 ao transcrever.")
      if (state.delay) await state.delay
      return { text: input.audioBase64 }
    }, refresh() {}, hold: (held) => calls.push(["hold", held]), toastError: (message) => calls.push(["error", message]) }
  const live = module.exports.createDictationController(rt, regular)
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
  const audio = (text, final = false) => output("stdout", JSON.stringify({ event: "audio", audioBase64: text, final }))
  return { state, calls, live, rt, flush, audio, created: (event) => handlers.get("session.created")?.(event), sent: (event) => handlers.get("session.inbox.enqueued")?.(event), advance: (ms) => { now += ms }, event: (event) => output("stdout", JSON.stringify(event)), exit: () => resolveExit({ code: 0 }) }
}
test("STT parameter changes reload Nemotron after exit without erasing draft", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.rt.settings.stt.language = "auto"
  f.live.syncSettings(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "kill").length, 1)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  assert.equal(f.state.draft, "Rascunho")
  f.exit(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 2)
  f.live.dispose()
})

test("conversation lock blocks direct streaming dictation", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.rt.conversationLocked = () => true
  await f.live.toggle()
  await f.flush()
  assert.equal(f.live.active(), false)
  assert.equal(f.calls.some(([kind, value]) => kind === "write" && value === "start\n"), false)
  assert.equal(f.state.draft, "Rascunho")
  f.live.dispose()
})
test("worker source revision changes reload before the next capture", async () => {
  const f = fixture(true)
  f.state.revision = "old"
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.state.revision = "new"
  await f.live.toggle(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "kill").length, 1)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.exit(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 2)
  f.event({ event: "ready" }); await f.flush()
  assert.equal(f.state.draft, "Rascunho")
  f.live.dispose()
})
test("parameter changes during capture preserve the draft and reject late output", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "Texto atual.", final: false })
  const draft = f.state.draft
  f.rt.settings.stt.language = "auto"
  f.live.syncSettings(); await f.flush()
  f.event({ event: "transcript", confirmed: "", partial: "Resultado antigo", final: false })
  assert.equal(f.state.draft, draft)
  assert.equal(f.calls.filter(([kind]) => kind === "send").length, 0)
  f.exit(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 2)
  f.live.dispose()
})
test("unchanged parameters do not reload the selected worker", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.live.syncSettings(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "kill").length, 0)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.live.dispose()
})
test("selected Nemotron unloads on disable and preloads again only after previous exit", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.rt.settings.enabled = false
  f.live.syncSettings()
  assert.equal(f.calls.filter(([kind]) => kind === "kill").length, 1)
  f.rt.settings.enabled = true
  f.live.syncSettings(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.exit(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 2)
  f.live.dispose()
})
test("switching from Nemotron to Whisper unloads only the Nemotron and preserves draft", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.rt.settings.stt.provider = "whisper"
  f.live.syncSettings(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "kill").length, 1)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  assert.equal(f.state.draft, "Rascunho")
  f.live.dispose()
})
test("streaming revises partial text without duplicate append and sends once", async () => {
  const f = fixture()
  await f.live.toggle()
  await f.flush()
  f.event({ event: "transcript", partial: "bom dia" })
  await f.flush()
  assert.equal(f.state.draft, "Rascunho bom dia")
  f.event({ event: "transcript", partial: "bom dia pessoal" })
  await f.flush()
  assert.equal(f.state.draft, "Rascunho bom dia pessoal")
  f.advance(1500)
  f.event({ event: "transcript", partial: "boa tarde pessoal" })
  await f.flush()
  assert.equal(f.state.draft, "Rascunho boa tarde pessoal")
  await f.live.finish(true)
  f.event({ event: "transcript", confirmed: "Bom dia, pessoal!", final: true })
  f.exit()
  await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "spawn"), [["spawn"]])
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho Bom dia, pessoal!", "session:local:original"]])
})
test("Whisper remains a separate engine and never starts Nemotron", async () => {
  const f = fixture(true, "whisper")
  await f.live.toggle(); await f.flush()
  assert.deepEqual(f.calls, [["regular-start"]])
  f.live.dispose()
})
test("streaming ignores audio snapshots rather than calling file transcription", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  let release
  f.state.delay = new Promise((resolve) => { release = resolve })
  f.audio("first"); f.audio("obsolete"); f.audio("final", true)
  f.exit()
  f.state.delay = null; release(); await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "transcribe"), [])
  assert.equal(f.state.draft, "Rascunho")
})
test("user edits are preserved and prevent submission", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.state.draft = "Alteração manual"
  await f.live.finish(true)
  f.audio("texto", true); f.exit(); await f.flush()
  assert.equal(f.state.draft, "Alteração manual")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
})
test("changing conversation cannot overwrite or send into another session", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.state.id = "other"
  await f.live.finish(true)
  f.audio("texto", true); f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
})
test("a new dictation starts in the currently active session after an earlier capture", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  await f.live.finish(false)
  f.event({ event: "transcript", confirmed: "texto antigo", final: true })
  f.exit(); await f.flush()
  f.state.id = "other"
  await f.live.toggle(); await f.flush()
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 2)
  assert.equal(f.calls.some(([kind, message]) => kind === "error" && /conversa original/.test(message)), false)
  f.live.dispose()
})
test("discard cancels capture, restores only owned draft and ignores late output", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.audio("teste"); await f.flush()
  f.live.discard()
  f.audio("late", true); f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
})
test("streaming does not interpret multipart recorded audio", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  assert.ok(f.calls.some(([kind, line, keep]) => kind === "initial-stdin" && line === "start\n" && keep))
  assert.equal(f.calls.some(([kind]) => kind === "write"), false)
  f.event({ event: "audio-start", final: true })
  f.event({ event: "audio-part", data: "bom " })
  f.event({ event: "audio-part", data: "dia" })
  assert.equal(f.calls.some(([kind]) => kind === "transcribe"), false)
  f.event({ event: "audio-end", final: true })
  f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho")
})
test("send intent survives another stop click while final transcription is pending", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  await f.live.finish(false)
  await f.live.finish(true)
  await f.live.finish(false)
  f.event({ event: "transcript", confirmed: "enviar", final: true }); f.exit(); await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho enviar", "session:local:original"]])
})
test("automatic capture expiry retains send controls and a later click sends once", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.event({ event: "transcript", confirmed: "gravação concluída", final: true }); f.exit(); await f.flush()
  assert.equal(f.live.state.phase, "recording")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  await f.live.finish(true)
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho gravação concluída", "session:local:original"]])
  assert.equal(f.live.state.phase, "idle")
})
test("streaming never falls through to file transcription on audio errors", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.audio("texto parcial"); await f.flush()
  f.state.fail = true
  f.audio("áudio rejeitado"); await f.flush()
  f.audio("gravação completa", true); f.exit(); await f.flush()
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.state.draft, "Rascunho")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  f.state.fail = false
  assert.deepEqual(f.calls.filter(([kind]) => kind === "transcribe"), [])
})
test("empty streaming results do not erase already recognized speech", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.event({ event: "transcript", partial: "fala reconhecida" }); await f.flush()
  f.advance(1500)
  f.event({ event: "transcript", partial: "" }); await f.flush()
  assert.equal(f.state.draft, "Rascunho fala reconhecida")
  f.event({ event: "transcript", partial: "", final: true }); f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho fala reconhecida")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
})
test("normal microphone requests Nemotron and only revises the unconfirmed suffix", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  assert.ok(f.calls.some(([kind, engine]) => kind === "runtime" && engine === "nemotron"))
  f.event({ event: "transcript", confirmed: "bom dia", partial: "eu quero" })
  assert.equal(f.state.draft, "Rascunho bom dia eu quero")
  f.event({ event: "transcript", confirmed: "bom dia", partial: "eu queria testar" })
  assert.equal(f.state.draft, "Rascunho bom dia eu queria testar")
  await f.live.finish(true)
  f.event({ event: "transcript", confirmed: "bom dia eu queria testar", partial: "", final: true })
  f.exit(); await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho bom dia eu queria testar", "session:local:original"]])
  assert.equal(f.calls.some(([kind]) => kind === "transcribe"), false)
})
test("microphone stays preparing until the capture actually starts", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  assert.equal(f.live.state.phase, "starting")
  assert.equal(f.live.recording(), false)
  f.event({ event: "loading" })
  assert.equal(f.live.state.phase, "starting")
  f.event({ event: "started" })
  assert.equal(f.live.state.phase, "recording")
  assert.equal(f.live.recording(), true)
})
test("Nemotron keeps one preloaded process across completed dictations", async () => {
  const f = fixture(true)
  await f.flush()
  assert.ok(f.calls.some(([kind, stdin]) => kind === "initial-stdin" && stdin === "warm\n"))
  assert.equal(f.calls.some(([kind, command]) => kind === "write" && command === "start\n"), false)
  f.event({ event: "ready" }); await f.flush()
  for (const text of ["primeiro ditado", "segundo ditado"]) {
    await f.live.toggle(); await f.flush()
    f.event({ event: "started" })
    f.event({ event: "transcript", confirmed: "", partial: text, final: false })
    await f.live.finish(false)
    f.event({ event: "transcript", confirmed: text, partial: "", final: true })
    f.event({ event: "ready" })
    await f.flush()
    assert.equal(f.live.state.phase, "idle")
    await f.live.finish(false)
    f.event({ event: "ready" }); await f.flush()
  }
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  assert.equal(f.calls.some(([kind, command]) => kind === "write" && command === "shutdown\n" || kind === "kill"), false)
  assert.equal(f.calls.filter(([kind, command]) => kind === "write" && command === "start\n").length, 2)
  assert.equal(f.calls.filter(([kind, command]) => kind === "write" && command === "stop\n").length, 2)
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  f.live.dispose()
})
test("resident capture returning idle without final releases read-aloud and preserves the draft", async () => {
  const f = fixture(true)
  await f.flush()
  f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "fala mantida", partial: "", final: false })
  await f.live.finish(true)
  f.event({ event: "ready" }); await f.flush()
  assert.equal(f.state.draft, "")
  assert.equal(f.calls.filter(([kind]) => kind === "hold").at(-1)[1], false)
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho fala mantida", "session:local:original"]])
  assert.equal(f.calls.some(([kind]) => kind === "error"), false)
  f.live.dispose()
})
test("resident ready without final audio is not a capture failure", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "fala mantida", partial: "" })
  f.event({ event: "ready" }); await f.flush()
  assert.equal(f.calls.some(([kind]) => kind === "error" || kind === "send"), false)
  assert.equal(f.state.draft, "Rascunho fala mantida")
  assert.equal(f.calls.filter(([kind]) => kind === "hold").at(-1)[1], false)
  f.live.dispose()
})
test("resident shortcut-style finish sends the final text once through a single output connection", async () => {
  const f = fixture(true)
  await f.flush()
  f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "mensagem parcial", final: false })
  await f.live.finish(true)
  f.event({ event: "transcript", confirmed: "mensagem completa?", partial: "", final: true })
  f.event({ event: "ready" }); await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho mensagem completa?", "session:local:original"]])
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.calls.filter(([kind]) => kind === "hold").at(-1)[1], false)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  assert.equal(f.live.recording(), true)
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.live.dispose()
})
test("next capture waits for finalization, reuses the model and ignores late text", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", partial: "primeiro" })
  await f.live.finish(false)
  assert.equal(f.live.state.phase, "transcribing")
  f.event({ event: "transcript", confirmed: "primeiro.", partial: "", final: true })
  f.event({ event: "ready" }); await f.flush()
  assert.equal(f.state.draft, "Rascunho primeiro.")
  assert.equal(f.live.state.phase, "idle")
  f.event({ event: "transcript", partial: "evento antigo", final: true })
  await f.flush()
  assert.equal(f.state.draft, "Rascunho primeiro.")
  await f.live.toggle(); await f.flush()
  assert.equal(f.calls.filter(([kind, command]) => kind === "write" && command === "start\n").length, 2)
  f.event({ event: "started" })
  f.event({ event: "transcript", partial: "segundo" })
  assert.equal(f.state.draft, "Rascunho primeiro. segundo")
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  f.live.dispose()
})
test("native Enter clearing the draft cannot cause a second send or restore sent text", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "texto", final: false })
  f.state.draft = ""
  f.event({ event: "transcript", confirmed: "texto final", partial: "", final: true })
  f.event({ event: "ready" }); await f.flush()
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  assert.equal(f.state.draft, "")
  f.live.dispose()
})
test("accepted native user message stops dictation without resend or overwriting the next draft", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "texto", final: false })
  const event = { type: "session.inbox.enqueued", serverId: "local", created: 1,
    data: { sessionID: "original", item: { type: "user", payload: { text: "Rascunho texto" } } } }
  f.sent({ ...event, data: { ...event.data, sessionID: "other" } })
  assert.equal(f.live.active(), true)
  f.state.draft = "próximo rascunho"
  f.sent(event)
  f.event({ event: "transcript", confirmed: "texto final tardio", partial: "", final: true })
  await f.flush()
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.state.draft, "próximo rascunho")
  assert.equal(f.calls.some(([kind]) => kind === "send" || kind === "error"), false)
  assert.equal(f.calls.filter(([kind]) => kind === "hold").at(-1)[1], false)
  f.live.dispose()
})
test("native Enter from a draft conversation ends dictation without resend", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  // A new chat is a draft tab until the host creates the session on send.
  f.state.id = null
  f.state.tabs = [{ active: true, kind: "draft", server: "local", directory: "/projeto" }]
  await f.live.toggle(); await f.flush()
  assert.equal(f.live.state.target, "draft:local:/projeto")
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "primeira mensagem", final: false })
  // Enter makes the host create the session and enqueue the submitted draft.
  f.created({ type: "session.created", serverId: "local", data: { sessionID: "nova-sessao" } })
  f.sent({ type: "session.inbox.enqueued", serverId: "local", created: 1,
    data: { sessionID: "nova-sessao", item: { type: "user", payload: { text: "Rascunho primeira mensagem" } } } })
  await f.flush()
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.state.draft, "Rascunho primeira mensagem")
  assert.equal(f.calls.some(([kind]) => kind === "send" || kind === "error"), false)
  assert.equal(f.calls.filter(([kind]) => kind === "hold").at(-1)[1], false)
  f.live.dispose()
})
test("an inbox event without a wall-clock stamp still ends dictation", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "mensagem sem carimbo", final: false })
  // The desktop bridge may deliver the entry with no created timestamp.
  f.sent({ type: "session.inbox.enqueued", serverId: "local",
    data: { sessionID: "original", item: { type: "user", payload: { text: "Rascunho mensagem sem carimbo" } } } })
  await f.flush()
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.calls.some(([kind]) => kind === "send" || kind === "error"), false)
  f.live.dispose()
})
test("a hypothesis that drifted after Enter still matches the submitted draft", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "texto enviado", final: false })
  // Capture keeps streaming while the entry travels to the plugin.
  f.event({ event: "transcript", confirmed: "", partial: "texto enviado corrigido", final: false })
  f.sent({ type: "session.inbox.enqueued", serverId: "local", created: 1,
    data: { sessionID: "original", item: { type: "user", payload: { text: "Rascunho texto enviado" } } } })
  await f.flush()
  assert.equal(f.live.state.phase, "idle")
  assert.equal(f.calls.some(([kind]) => kind === "send" || kind === "error"), false)
  f.live.dispose()
})
test("unrelated messages and stale timestamps do not end an active recording", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  f.advance(1000)
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "texto do ditado", final: false })
  f.sent({ type: "session.inbox.enqueued", serverId: "local", created: 500,
    data: { sessionID: "original", item: { type: "user", payload: { text: "Rascunho texto do ditado" } } } })
  assert.equal(f.live.state.phase, "recording")
  f.sent({ type: "session.inbox.enqueued", serverId: "local", created: 2000,
    data: { sessionID: "original", item: { type: "user", payload: { text: "outra mensagem enviada" } } } })
  await f.flush()
  assert.equal(f.live.state.phase, "recording")
  assert.equal(f.calls.some(([kind]) => kind === "send" || kind === "error"), false)
  f.live.dispose()
})
test("streaming finish sends current draft without final events or saved result", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush()
  f.event({ event: "started" })
  f.event({ event: "transcript", confirmed: "", partial: "texto no campo", final: false })
  await f.live.finish(true)
  f.exit(); await f.flush()
  assert.deepEqual(f.calls.filter(([kind]) => kind === "send"), [["send", "Rascunho texto no campo", "session:local:original"]])
  assert.equal(f.live.state.phase, "idle")
  f.live.dispose()
})
test("streaming capture failure preserves the draft and cannot block restart", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", partial: "texto preservado" })
  f.event({ event: "error", message: "falha de captura" }); await f.flush()
  assert.equal(f.state.draft, "Rascunho texto preservado")
  assert.equal(f.live.active(), false)
  assert.equal(f.live.state.phase, "idle")
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  assert.equal(f.live.recording(), true)
  assert.equal(f.calls.some(([kind, message]) => kind === "error" && message.includes("gravação anterior")), false)
  f.live.dispose()
})
test("manual streaming edit remains the restart base rather than retained failed text", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", partial: "antigo" })
  f.state.draft = "edição manual"
  f.event({ event: "transcript", partial: "tardio" })
  f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", partial: "nova fala" })
  assert.equal(f.state.draft, "edição manual nova fala")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  f.live.dispose()
})
test("cancel streaming reuses the model and restores only owned composer text", async () => {
  const f = fixture(true)
  await f.flush(); f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  f.event({ event: "transcript", partial: "cancelar" })
  f.live.discard()
  assert.equal(f.state.draft, "Rascunho")
  f.event({ event: "ready" }); await f.flush()
  await f.live.toggle(); await f.flush(); f.event({ event: "started" })
  assert.equal(f.calls.filter(([kind]) => kind === "spawn").length, 1)
  assert.equal(f.calls.some(([kind]) => kind === "kill"), false)
  f.live.dispose()
})
test("nonresident streaming transcription-only never submits and expiry retains send controls", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.event({ event: "transcript", confirmed: "texto reconhecido", partial: "", final: true })
  f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho texto reconhecido")
  assert.equal(f.live.state.phase, "recording")
  await f.live.finish(false)
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
})
test("streaming cannot revise confirmed text or submit an edited chat text", async () => {
  const f = fixture()
  await f.live.toggle(); await f.flush()
  f.event({ event: "transcript", confirmed: "bom dia", partial: "" })
  f.event({ event: "transcript", confirmed: "boa tarde", partial: "", final: true })
  f.exit(); await f.flush()
  assert.equal(f.state.draft, "Rascunho bom dia")
  assert.equal(f.calls.some(([kind]) => kind === "send"), false)
  const g = fixture()
  await g.live.toggle(); await g.flush()
  await g.live.finish(true)
  g.state.draft = "edição manual"
  g.event({ event: "transcript", confirmed: "reconhecido", partial: "", final: true })
  g.exit(); await g.flush()
  assert.equal(g.state.draft, "edição manual")
  assert.equal(g.calls.some(([kind]) => kind === "send"), false)
})
