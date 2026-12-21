// @ts-nocheck
// Native dictation controls in the composer toolbar. The host owns the row's
// layout, focus and invalidation; only the contribution needs refreshing when
// dictation changes state, since composer regions cache host inputs.
import { ui, type Runtime } from "./core"
import type { Dictation } from "./dictation/transports/recorded-audio"
import type { Player } from "./player"
import type { Readings } from "./reading"
import { renderReadingControl } from "./reading-controls"
import { shortcutIconButton } from "./shortcut-tooltip"

export function installComposerControls(rt: Runtime, dictate: Dictation, reading?: {
  player: Player; readings: Readings; readLast?: () => void; canReadLast?: () => boolean
}) {
  const S = rt.S
  const active = () => {
    rt.sig.Version()
    return rt.settings.enabled && !!dictate.target()
  }
  const ownTarget = () => !dictate.state.target || dictate.state.target === dictate.target()
  const canStopReading = () => !!reading && (
    reading.player.active() || !!reading.readings.state.active || reading.readings.state.waiting.length > 0
  )
  const canReadLast = () => rt.settings.enabled && (reading?.canReadLast?.() ?? true)
  const readingControl = () => reading
    ? renderReadingControl(reading.player, reading.readings, reading.readLast, canReadLast(), `${rt.ctx.id}.read-aloud`,
      S.Commands?.Keybind?.(`${rt.ctx.id}.read-aloud`) ?? "ctrl+alt+a", () => rt.refreshComposer?.(true))
    : null

  function controls() {
    if (!active()) return [readingControl()].filter(Boolean)
    const state = dictate.state
    const buttons = []
    const button = (key, props) => shortcutIconButton({
      key,
      size: "small",
      variant: "ghost-muted",
      ...props,
    }, props.keybind ? S.Commands?.Keybind?.(props.keybind) ?? "ctrl+alt+s" : undefined, () => rt.refreshComposer?.(true))

    if (state.phase === "recording") {
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: "Cancelar gravação",
        help: "Cancelar gravação",
        pressed: true,
        variant: "danger",
        onPress: () => {
          dictate.discard()
          S.Composer.Focus()
        },
      }))
      if (ownTarget()) {
        buttons.push(button("voice-transcribe", {
          icon: "check",
          label: "Só transcrever",
          help: "Parar o ditado e manter o texto sem enviar",
          onPress: () => {
            void dictate.finish(false)
            S.Composer.Focus()
          },
        }))
        buttons.push(button("voice-send", {
          icon: "arrow-up",
          label: "Transcrever e enviar",
          help: "Transcrever e enviar mensagem",
          keybind: `${rt.ctx.id}.dictation-enter`,
          onPress: () => {
            void dictate.finish(true)
            S.Composer.Focus()
          },
        }))
      }
    } else if (state.phase === "error" && state.pending) {
      buttons.push(button("voice-mic", {
        icon: ownTarget() ? "retry" : "mic",
        label: ownTarget() ? "Tentar novamente" : "Volte à conversa original",
        help: ownTarget() ? "Tentar novamente" : "Volte à conversa original",
        disabled: !ownTarget(),
        onPress: () => {
          if (ownTarget()) void dictate.retry()
          S.Composer.Focus()
        },
      }))
      buttons.push(button("voice-discard", {
        icon: "close",
        label: "Descartar áudio",
        help: "Descartar áudio",
        onPress: () => {
          dictate.discard()
          S.Composer.Focus()
        },
      }))
    } else if (state.phase !== "idle" && state.phase !== "error") {
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: state.progress || "Preparando microfone…",
        help: state.progress || "Preparando microfone…",
        disabled: true,
      }))
    } else {
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: "Ditar",
        help: "Ditar",
        keybind: `${rt.ctx.id}.dictation-enter`,
        onPress: () => {
          void dictate.toggle(false)
          S.Composer.Focus()
        },
      }))
    }
    if (reading) {
      const control = readingControl()
      // Keep reading on the left; dictation expands its actions to the right.
      if (control) buttons.unshift(control)
    }
    return buttons
  }

  const slot = rt.ctx.AddSlot({
    id: "composer-dictation",
    at: "composer.toolbar",
    order: 20,
    render: (view: any) => {
      const version = `${rt.sig.Version()}|${rt.settings.enabled}|${dictate.target()}|${dictate.state.phase}`
      return view.Memo("voice-composer-toolbar", version, () => {
        const buttons = controls()
        if (!buttons.length) return null
        return ui.row({ key: "voice-composer-row", gap: 2, h: 28, align: "center" }, buttons)
      })
    },
  })
  // The composer body region is cached on the host's composer/contribution
  // epochs, not on a window plugin's signal version or Contribution.Refresh.
  // Adding and withdrawing a hidden pill advances those epochs; it is removed
  // synchronously before the next frame, so it never renders. Only do this
  // when the toolbar's own inputs change (not on audio level ticks).
  let signature = ""
  let bumps = 0
  rt.refreshComposer = (force = false) => {
    const state = dictate.state
    const next = [
      rt.settings.enabled,
      dictate.target(),
      state.phase,
      state.progress,
      !!state.pending,
      ownTarget(),
      canStopReading(),
      canReadLast(),
    ].join("|")
    if (next === signature && !force) return
    signature = next
    // Rich tooltips deposit their overlay content during render. A hover must
    // rebuild this cached composer region even when the buttons did not change.
    if (force) rt.sig.Fire()
    slot.Refresh()
    const handle = rt.ctx.AddComposerPill({
      id: `composer-dictation-refresh-${++bumps}`,
      show: () => null,
    })
    handle.Withdraw()
  }
}
