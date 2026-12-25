import type { Runtime } from "./core"
import type { Player } from "./player"
import type { Readings } from "./reading"
import { shortcutIconButton } from "./shortcut-tooltip"

function canStop(player: Player, readings: Readings): boolean {
  return player.active() || !!readings.state.active || readings.state.waiting.length > 0
}

function stopReading(player: Player, readings: Readings): void {
  readings.autoCancel()
  readings.clear()
  player.stop()
}

export function installReadingShortcut(rt: Runtime, player: Player, readings: Readings, readLast: () => void, title: string, blocked?: () => boolean) {
  const isBlocked = () => {
    try {
      return !!((blocked ?? (rt as any).conversationLocked)?.())
    } catch {
      return false
    }
  }
  rt.ctx.AddCommand({
    id: "read-aloud",
    title,
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+a",
    editable: true,
    enabled: () => {
      rt.sig.Version()
      return !isBlocked() && (canStop(player, readings) || (rt.settings.enabled && !!rt.S.Sessions.Routed()?.id))
    },
    run: () => {
      if (isBlocked()) return false
      if (canStop(player, readings)) stopReading(player, readings)
      else if (rt.settings.enabled && rt.S.Sessions.Routed()?.id) readLast()
    },
  })
}

// This stop control follows playback/queue state, not a message footer's id.
// It remains usable when streaming replaces the response's footer.
export function renderReadingControl(player: Player, readings: Readings, readLast?: () => void, enabled = true, command?: string, shortcut = "ctrl+alt+a", onHover?: () => void) {
  const stoppable = canStop(player, readings)
  if (!stoppable) {
    if (!readLast) return null
    return shortcutIconButton({
      key: "voice-read-last",
      icon: "speaker",
      label: "Ouvir última resposta",
      help: "Ouvir última resposta",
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
      label: "Parar toda a leitura",
      help: "Parar toda a leitura",
      keybind: command,
      variant: "ghost-muted",
      size: "small",
      onPress: () => {
        stopReading(player, readings)
      },
    }, shortcut, onHover)
}
