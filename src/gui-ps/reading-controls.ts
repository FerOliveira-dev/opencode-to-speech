import { ui } from "./core"
import type { Player } from "./player"
import type { Readings } from "./reading"

// This stop control follows playback/queue state, not a message footer's id.
// It remains usable when streaming replaces the response's footer.
export function renderReadingControl(player: Player, readings: Readings, readLast?: () => void, enabled = true) {
  const stoppable = player.active() || !!readings.state.active || readings.state.waiting.length > 0
  if (!stoppable) {
    if (!readLast) return null
    return ui.iconButton({
      key: "voice-read-last",
      icon: "speaker",
      label: "Ouvir última resposta",
      help: "Ouvir última resposta",
      variant: "ghost-muted",
      size: "small",
      disabled: !enabled,
      onPress: () => {
        if (enabled) readLast()
      },
    })
  }
  return ui.iconButton({
      key: "voice-stop-reading",
      icon: "stop",
      label: "Parar toda a leitura",
      help: "Parar toda a leitura",
      variant: "ghost-muted",
      size: "small",
      onPress: () => {
        readings.autoCancel()
        readings.clear()
        player.stop()
      },
    })
}
