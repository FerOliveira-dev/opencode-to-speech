import type { Runtime } from "../runtime.ts"
import type { Player } from "./player.ts"
import type { Readings } from "./controller.ts"
import { shortcutIconButton } from "../shortcut-tooltip.ts"
import { isRemoteSession } from "../remote.ts"

function canStop(player: Player, readings: Readings): boolean {
  return player.active() || !!readings.state.active || readings.state.waiting.length > 0
}

function stopReading(player: Player, readings: Readings): void {
  readings.autoCancel()
  readings.clear()
  player.stop()
}

export function installReadingShortcut(rt: Runtime, player: Player, readings: Readings, readLast: () => void, title = "Read the last reply or stop playback") {
  rt.ctx.AddCommand({
    id: "read-aloud",
    get title() { return rt.i18n?.t("command.readLastOrStop") ?? title },
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+a",
    editable: true,
    enabled: () => {
      rt.sig.Version()
      return canStop(player, readings) || (rt.settings.enabled && !!rt.S.Sessions.Routed()?.id && !isRemoteSession(rt.S))
    },
    run: () => {
      if (canStop(player, readings)) stopReading(player, readings)
      else if (rt.settings.enabled && rt.S.Sessions.Routed()?.id && !isRemoteSession(rt.S)) readLast()
    },
  })
}

// This stop control follows playback/queue state, not a message footer's id.
// It remains usable when streaming replaces the response's footer.
export function renderReadingControl(rt: Runtime, player: Player, readings: Readings, readLast?: () => void, enabled = true, command?: string, shortcut = "ctrl+alt+a", onHover?: () => void) {
  const stoppable = canStop(player, readings)
  if (!stoppable) {
    if (!readLast) return null
    // A remote session stands the control down: explain why instead of
    // advertising an action that cannot run.
    const remote = isRemoteSession(rt.S)
    const label = remote ? rt.i18n.t("errors.remoteSession") : rt.i18n.t("reading.lastReply")
    return shortcutIconButton({
      key: "voice-read-last",
      icon: "speaker",
      label,
      help: label,
      keybind: command,
      variant: "ghost-muted",
      size: "small",
      disabled: !enabled,
      onPress: () => {
        if (enabled) readLast()
      },
    }, shortcut, onHover)
  }
  return shortcutIconButton({
      key: "voice-stop-reading",
      icon: "stop",
      label: rt.i18n.t("reading.stopAll"),
      help: rt.i18n.t("reading.stopAll"),
      keybind: command,
      variant: "ghost-muted",
      size: "small",
      onPress: () => {
        stopReading(player, readings)
      },
    }, shortcut, onHover)
}
