// Ctrl+Alt+S starts dictation in an empty composer, or finishes and sends.
// Plain Enter and Ctrl+Enter remain entirely owned by the host.
import type { Runtime } from "./core"
import type { Dictation } from "./dictation"

export function installDictationEnter(rt: Runtime, dictate: Dictation): void {
  const S = rt.S
  function available(): boolean {
    rt.sig.Version()
    try {
      if (!S.Composer.Active() || S.Composer.Delivery() == null) return false
      if (S.Composer.Composing() || S.Composer.Picker() || S.Dialog.AnyOpen()) return false
      if (!S.Composer.Focused()) return false
      return true
    } catch {
      return false
    }
  }
  function canDictate(): boolean {
    if (!rt.settings.enabled || !dictate.target()) return false
    try {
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
    title: "Iniciar ditado ou transcrever e enviar",
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+s",
    editable: true,
    enabled: () => available() && canDictate(),
    run: () => {
      if (!available() || !canDictate()) return false
      if (dictate.state.phase === "recording") void dictate.finish(true)
      else void dictate.toggle(false)
    },
  })
}
