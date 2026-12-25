// Native integration fixture: real renderer, Composer, commands and microphone.
// Only the remote transcription and prompt endpoints are deterministic.
import { plugin, createRuntime } from "../../src/gui-ps/core"
import { createDictationController as createDictation } from "../../src/gui-ps/dictation/controller"
import { installDictationEnter } from "../../src/gui-ps/dictation-enter"
import { installComposerControls } from "../../src/gui-ps/composer-controls"
import { createConversationController } from "../../src/gui-ps/conversation"
import { installReadingShortcut } from "../../src/gui-ps/reading-controls"

module.exports = plugin.defineWindow((ctx: any) => {
  const rt = createRuntime(ctx)
  const services = ctx.services
  let failNext = false
  let sent = ""
  let held = false
  rt.S = {
    Sessions: services.Sessions, Tabs: services.Tabs, Composer: services.Composer,
    Audio: services.Audio, App: services.App, System: services.System, Dialog: services.Dialog,
    Commands: services.Commands,
    Server: {
      EncodeUri: (text: string) => services.Server.EncodeUri(text),
      async RequestAsync(_method: string, _path: string, body: any) {
        sent = body.text
        rt.refresh()
        return { ok: true, json: { data: { id: "ses_fx0001aaaaaaaaaaaaaaaaaa" } } }
      },
    },
  }
  rt.hold = (value: boolean) => { held = value; rt.refresh() }
  rt.rpc = async (method: string) => {
    if (method !== "transcribe") throw new Error(`Unexpected RPC: ${method}`)
    await task.wait()
    if (failNext) {
      failNext = false
      throw new Error("Transcription fixture unavailable")
    }
    return { text: "Transcrição nativa de teste." }
  }
  const dictate = createDictation(rt)
  installDictationEnter(rt, dictate)
  const conversation = createConversationController(rt)
  conversation.setBackend({ async start() {}, async stop() {} })
  ctx.AddComposerPill({
    id: "simulate-voice-audio",
    show: () => ({ label: "Simulate voice audio" }),
    run: () => { conversation.setLevel(0.875) },
  })
  // Deterministic playback state to exercise the real toolbar renderer/cache.
  // Audio playback/cancellation itself is covered by gui-ps-player tests.
  let speaking = false
  const readingState = { active: undefined as any, waiting: [] as any[] }
  const reading = {
    readLast: () => {
      speaking = true
      readingState.active = { source: { messageID: "last-response" } }
      rt.refresh()
    },
    canReadLast: () => !!services.Sessions.Routed()?.id,
    player: {
      active: () => speaking,
      stop: () => { speaking = false; rt.refresh() },
    },
    readings: {
      state: readingState,
      autoCancel() {},
      clear: () => {
        readingState.active = undefined
        readingState.waiting = []
        rt.refresh()
      },
    },
  }
  installComposerControls(rt, dictate, reading as any, conversation)
  installReadingShortcut(rt, reading.player as any, reading.readings as any, reading.readLast, "Ouvir última resposta")
  ctx.AddComposerPill({
    id: "simulate-reading",
    show: () => ({ label: "Simulate reading" }),
    run: () => {
      speaking = true
      readingState.active = { source: { messageID: "intermediate-1" } }
      rt.refresh()
    },
  })
  ctx.AddComposerPill({
    id: "next-reading-step",
    show: () => ({ label: "Next reading step" }),
    run: () => {
      readingState.active = { source: { messageID: "intermediate-2" } }
      readingState.waiting.push({ source: { messageID: "intermediate-3" } })
      rt.refresh()
    },
  })
  ctx.AddComposerPill({
    id: "native-test-status",
    show: () => {
      rt.sig.Version()
      return { label: `phase=${dictate.state.phase};conversation=${conversation.state.phase};held=${held};sent=${sent};pending=${!!dictate.state.pending};inserted=${dictate.state.pending?.inserted};level=${conversation.state.level};text=${JSON.stringify(services.Composer.Text())}` }
    },
  })
  ctx.AddComposerPill({
    id: "fail-next",
    show: () => ({ label: "Fail next" }),
    run: () => { failNext = true },
  })
  ctx.Disposing.Connect(() => { dictate.dispose(); conversation.dispose() })
})
