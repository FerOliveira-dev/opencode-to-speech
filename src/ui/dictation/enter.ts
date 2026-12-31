// Ctrl+Alt+S starts or resumes dictation in the composer, or finishes and sends.
// Enter remains owned by the host: a plugin command does not intercept its send.
import type { Runtime } from "../runtime.ts"
import type { Dictation } from "./controller.ts"
import { isRemoteSession } from "../remote.ts"

export function installDictationEnter(rt: Runtime, dictate: Dictation): void {
  const S = rt.S
  function available(): boolean {
    rt.sig.Version()
    try {
      if (!S.Composer.Active() || S.Composer.Delivery() == null) return false
      if (S.Composer.Composing() || S.Composer.Picker() || S.Dialog.AnyOpen()) return false
      return true
    } catch {
      return false
    }
  }
  function canDictate(): boolean {
    if (!rt.settings.enabled || !dictate.target()) return false
    // A session on another machine has no reachable server half.
    if (isRemoteSession(S)) return false
    try {
      if (dictate.state.phase === "recording") return dictate.state.target === dictate.target()
      if (dictate.state.phase !== "idle" || dictate.state.pending) return false
      // Existing text is the base draft, not a reason to disable dictation.
      return true
    } catch {
      return false
    }
  }
  rt.ctx.AddCommand({
    id: "dictation-enter",
    get title() { return rt.i18n.t("command.dictationEnter") },
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+s",
    editable: true,
    enabled: () => available() && canDictate(),
    run: () => {
      if (!available() || !canDictate()) return false
      if (!S.Composer.Focused()) S.Composer.Focus()
      if (dictate.state.phase === "recording") void dictate.finish(true)
      else void dictate.toggle(false)
    },
  })
}
