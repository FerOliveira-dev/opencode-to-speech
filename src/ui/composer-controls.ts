// @ts-nocheck
// Native dictation controls in the composer toolbar. The host owns the row's
// layout, focus and invalidation; only the contribution needs refreshing when
// dictation changes state, since composer regions cache host inputs.
import { ui, type Runtime } from "./runtime.ts"
import type { Dictation } from "./dictation/controller.ts"
import type { Player } from "./reading/player.ts"
import type { Readings } from "./reading/controller.ts"
import { renderReadingControl } from "./reading/controls.ts"
import { shortcutIconButton } from "./shortcut-tooltip.ts"
import { isRemoteSession } from "./remote.ts"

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
  const canReadLast = () => rt.settings.enabled && !isRemoteSession(S) && (reading?.canReadLast?.() ?? true)
  const readingControl = () => reading
    ? renderReadingControl(rt, reading.player, reading.readings, reading.readLast, canReadLast(), `${rt.ctx.id}.read-aloud`,
      S.Commands?.Keybind?.(`${rt.ctx.id}.read-aloud`) ?? "ctrl+alt+a", () => rt.refreshComposer?.(true))
    : null

  function controls() {
    if (!rt.settings.enabled) return []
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
      // Send and keep stay on the left; cancel closes the group on the right.
      // The filled highlight belongs to send alone; cancel stays a muted icon.
      if (ownTarget()) {
        buttons.push(button("voice-send", {
          icon: "arrow-up",
          label: rt.i18n.t("dictation.send"),
          help: rt.i18n.t("dictation.sendHelp"),
          variant: "ghost",
          pressed: true,
          keybind: `${rt.ctx.id}.dictation-enter`,
          onPress: () => {
            void dictate.finish(true)
            S.Composer.Focus()
          },
        }))
        buttons.push(button("voice-keep", {
          icon: "check",
          label: rt.i18n.t("dictation.keep"),
          help: rt.i18n.t("dictation.keepHelp"),
          onPress: () => {
            void dictate.finish(false)
            S.Composer.Focus()
          },
        }))
      }
      buttons.push(button("voice-mic", {
        icon: "mic-muted",
        label: rt.i18n.t("dictation.cancelRecording"),
        help: rt.i18n.t("dictation.cancelRecording"),
        variant: "ghost-muted",
        onPress: () => {
          dictate.discard()
          S.Composer.Focus()
        },
      }))
    } else if (state.phase === "error" && state.pending) {
      buttons.push(button("voice-mic", {
        icon: ownTarget() ? "retry" : "mic",
        label: rt.i18n.t(ownTarget() ? "dictation.retry" : "dictation.returnToConversation"),
        help: rt.i18n.t(ownTarget() ? "dictation.retry" : "dictation.returnToConversation"),
        disabled: !ownTarget(),
        onPress: () => {
          if (ownTarget()) void dictate.retry()
          S.Composer.Focus()
        },
      }))
      buttons.push(button("voice-discard", {
        icon: "close",
        label: rt.i18n.t("dictation.discard"),
        help: rt.i18n.t("dictation.discard"),
        onPress: () => {
          dictate.discard()
          S.Composer.Focus()
        },
      }))
    } else if (state.phase !== "idle" && state.phase !== "error") {
      // Loading keeps the stop square clickable with a spinning ring around
      // it; pressing it cancels the pending prep/transcription/send.
      buttons.push(button("voice-mic", {
        icon: "stop-loading",
        label: rt.i18n.t("dictation.cancelRecording"),
        help: state.progress || rt.i18n.t("dictation.cancelLoading"),
        pressed: true,
        variant: "ghost-muted",
        onPress: () => {
          dictate.discard()
          S.Composer.Focus()
        },
      }))
    } else {
      // A session on another machine has no reachable server half: keep the
      // mic visible but disabled, explaining why it cannot start.
      const remote = isRemoteSession(S)
      const micLabel = remote ? rt.i18n.t("errors.remoteSession") : rt.i18n.t("dictation.dictate")
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: micLabel,
        help: micLabel,
        keybind: `${rt.ctx.id}.dictation-enter`,
        disabled: remote,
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
      const version = `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}|${dictate.target()}|${dictate.state.phase}`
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
      rt.i18n.locale(),
      dictate.target(),
      state.phase,
      state.progress,
      !!state.pending,
      ownTarget(),
      canStopReading(),
      canReadLast(),
      isRemoteSession(S),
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
