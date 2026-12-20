// Native integration fixture: real renderer, Composer, commands and microphone.
// Only the remote transcription and prompt endpoints are deterministic.
import { plugin, createRuntime } from "../../src/gui-ps/core"
import { createDictation } from "../../src/gui-ps/dictation"
import { installDictationEnter } from "../../src/gui-ps/dictation-enter"
import { installComposerControls } from "../../src/gui-ps/composer-controls"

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
  installComposerControls(rt, dictate)
  ctx.AddComposerPill({
    id: "native-test-status",
    show: () => {
      rt.sig.Version()
      return { label: `phase=${dictate.state.phase};held=${held};sent=${sent};pending=${!!dictate.state.pending};inserted=${dictate.state.pending?.inserted};text=${JSON.stringify(services.Composer.Text())}` }
    },
  })
  ctx.AddComposerPill({
    id: "fail-next",
    show: () => ({ label: "Fail next" }),
    run: () => { failNext = true },
  })
  ctx.Disposing.Connect(() => dictate.dispose())
})
