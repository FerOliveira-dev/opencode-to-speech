// Enter starts dictation only in an empty composer; during recording it
// finishes and sends. Otherwise the host keeps its normal Enter behavior.
import type { Runtime } from "./core"
import type { Dictation } from "./dictation"

export function installDictationEnter(rt: Runtime, dictate: Dictation): void {
  const S = rt.S
  function enabled(): boolean {
    rt.sig.Version()
    if (!rt.settings.enabled || !dictate.target()) return false
    try {
      if (!S.Composer.Active() || S.Composer.Delivery() == null) return false
      if (S.Composer.Composing() || S.Composer.Picker() || S.Dialog.AnyOpen()) return false
      if (!S.Composer.Focused()) return false
      if (dictate.state.phase === "recording") return dictate.state.target === dictate.target()
      if (dictate.state.phase !== "idle" || dictate.state.pending) return false
      // Newer hosts can check attachments as well. Contract 1.21 exposes only
      // text here.
      return typeof S.Composer.IsEmpty === "function"
        ? S.Composer.IsEmpty()
        : !S.Composer.Text().trim()
    } catch {
      return false
    }
  }
  rt.ctx.AddCommand({
    id: "dictation-enter",
    title: "Iniciar ditado ou transcrever e enviar com Enter",
    section: "prompt",
    bind: "enter",
    editable: true,
    enabled,
    run: () => {
      if (!enabled()) return false
      if (dictate.state.phase === "recording") void dictate.finish(true)
      else void dictate.toggle(false)
    },
  })
}
