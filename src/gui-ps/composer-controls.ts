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
import type { ConversationController } from "./conversation"
import { renderConversationOrb, conversationControl } from "./conversation-view"

export function installComposerControls(rt: Runtime, dictate: Dictation, reading?: {
  player: Player; readings: Readings; readLast?: () => void; canReadLast?: () => boolean
}, conversation?: ConversationController) {
  const S = rt.S
  const active = () => {
    rt.sig.Version()
    return rt.settings.enabled && !!dictate.target()
  }
  const ownTarget = () => !dictate.state.target || dictate.state.target === dictate.target()
  const conversationLocked = () => !!conversation && (conversation.active() || conversation.busy())
  const canStopReading = () => !!reading && (
    reading.player.active() || !!reading.readings.state.active || reading.readings.state.waiting.length > 0
  )
  const canReadLast = () => rt.settings.enabled && (reading?.canReadLast?.() ?? true)
  const readingControl = () => reading
    ? renderReadingControl(reading.player, reading.readings, reading.readLast, canReadLast(), `${rt.ctx.id}.read-aloud`,
      S.Commands?.Keybind?.(`${rt.ctx.id}.read-aloud`) ?? "ctrl+alt+a", () => rt.refreshComposer?.(true))
    : null

  function controls() {
    const locked = conversationLocked()
    if (!active() && !locked) return [readingControl()].filter(Boolean)
    const state = dictate.state
    const buttons = []
    const button = (key, props) => shortcutIconButton({
      key,
      size: "small",
      variant: "ghost-muted",
      ...props,
    }, props.keybind ? S.Commands?.Keybind?.(props.keybind) ?? "ctrl+alt+s" : undefined, () => rt.refreshComposer?.(true))

    if (locked) {
      // Conversation mode owns the microphone and speakers; normal dictation
      // and read-aloud controls stay out of the toolbar until it ends.
      const busy = conversation.busy()
      const muted = conversation.state.muted
      buttons.push(conversationControl("voice-conversation-mute", {
        icon: muted ? "icon-mic-muted" : "mic",
        label: muted ? "Ativar microfone da conversa" : "Silenciar microfone da conversa",
        pressed: muted, disabled: busy,
        onPress: () => conversation.toggleMuted(),
      }))
      buttons.push(conversationControl("voice-conversation", {
        icon: "stop", label: "Encerrar conversa por voz", disabled: false,
        onPress: () => { void conversation.stop() },
      }, true, busy))
    } else if (state.phase === "recording") {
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
    if (!locked && reading) {
      const control = readingControl()
      // Keep reading on the left; dictation expands its actions to the right.
      if (control) buttons.unshift(control)
    }
    if (conversation && !locked) {
      const isActive = conversation.active()
      const busy = conversation.busy()
      buttons.push(button("voice-conversation", {
        icon: "icon-wave-audio",
        label: isActive ? "Encerrar conversa por voz" : "Iniciar conversa por voz",
        help: isActive ? "Encerrar conversa por voz" : "Iniciar conversa por voz",
        variant: isActive ? "danger" : "primary",
        pressed: isActive,
        disabled: busy,
        onPress: () => {
          void conversation.toggle()
        },
      }))
    }
    return buttons
  }

  // Organic cloud drift clock. The plugin VM runs on the UI thread, so there is
  // no setInterval: like the read-aloud player's elapsed ticker, one cooperative
  // task samples the wall clock every 0.1 s and rebuilds the orb pose. The loop
  // re-checks activation and reduced motion after every wait, so it winds down
  // by itself when the conversation ends or the user asks for calm UI.
  let driftTicker = 0
  // A loop is already alive when this is set; refreshComposer runs on every
  // level change, so the sync must not spawn a fresh task each time. The wall
  // clock drives the pose, one running ticker is enough.
  let driftRunning = false
  // One log line per freeze episode and per run, so a stuck drift can be told
  // apart from a host that never loaded the new bundle without asking the user.
  let frozenAnnounced = false
  const reducedMotion = () => {
    try { return !!(S.App && typeof S.App.ReducedMotion === "function" && S.App.ReducedMotion()) } catch { return false }
  }
  const logDrift = (message: string) => {
    try {
      if (typeof rt.rpc === "function") void rt.rpc("debugLog", { message }).catch(() => {})
    } catch { /* logging must never break the clock */ }
  }
  function syncDriftClock() {
    if (!conversation || typeof task === "undefined") return
    const want = conversation.active() && !reducedMotion()
    if (!want) {
      if (conversation.active() && !frozenAnnounced) {
        frozenAnnounced = true
        logDrift("voice drift stage=frozen reason=reduced-motion")
      } else if (!conversation.active()) frozenAnnounced = false
      // Bump the generation so any running loop observes it and exits.
      driftTicker++
      driftRunning = false
      return
    }
    if (driftRunning) return
    driftRunning = true
    frozenAnnounced = false
    const current = ++driftTicker
    task.spawn(async () => {
      try {
        let announced = false
        while (current === driftTicker && conversation.active() && !reducedMotion()) {
          await task.wait(0.1)
          if (current !== driftTicker || !conversation.active() || reducedMotion()) return
          // The host caches the composer region on its own epochs: a bare signal
          // redraws the window but does not re-evaluate slot content there. Go
          // through refreshComposer — the hidden-pill bump every level change
          // already uses — and fall back to a plain Fire when it is missing.
          try {
            if (typeof rt.refreshComposer === "function") rt.refreshComposer(true)
            else rt.sig.Fire()
          } catch {
            // Window may be tearing down; the next sync restarts nothing needed.
            return
          }
          if (!announced) {
            announced = true
            logDrift("voice drift stage=active interval=0.1s")
          }
        }
      } catch { /* teardown */ }
      finally { if (driftTicker === current) driftRunning = false }
    })
  }

  const orbSlot = conversation ? rt.ctx.AddSlot({
    id: "voice-conversation-stage",
    at: "composer.before",
    order: 20,
    render: (view: any) => view.Memo("voice-conversation-stage",
      `${rt.sig.Version()}|${conversation.state.phase}|${conversation.state.muted}|${conversation.state.level}|${conversation.state.transcript || ""}`,
      () => renderConversationOrb(conversation, conversation.active() && !reducedMotion())),
  }) : null
  syncDriftClock()

  let motionConnection: any = null
  if (S.App && typeof S.App.ReducedMotionChanged?.Connect === "function") {
    try {
      motionConnection = S.App.ReducedMotionChanged.Connect(() => {
        // Calm pose now; turning the preference back on restarts the clock.
        driftTicker++
        syncDriftClock()
        try { rt.sig.Fire() } catch { /* window gone */ }
      })
    } catch { /* optional host signal */ }
  }

  const slot = rt.ctx.AddSlot({
    id: "composer-dictation",
    at: "composer.toolbar",
    order: 20,
    render: (view: any) => {
      const version = `${rt.sig.Version()}|${rt.settings.enabled}|${dictate.target()}|${dictate.state.phase}|${conversation?.state.phase ?? "off"}`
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
    // Phase transitions land here through ConversationController.notify(), which
    // is where the drift clock starts or winds down.
    syncDriftClock()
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
      conversation?.state.phase ?? "off",
      conversation?.state.muted ?? false,
      conversation?.state.level ?? 0,
    ].join("|")
    if (next === signature && !force) return
    signature = next
    // Rich tooltips deposit their overlay content during render. A hover must
    // rebuild this cached composer region even when the buttons did not change.
    if (force) rt.sig.Fire()
    slot.Refresh()
    orbSlot?.Refresh()
    const handle = rt.ctx.AddComposerPill({
      id: `composer-dictation-refresh-${++bumps}`,
      show: () => null,
    })
    handle.Withdraw()
  }
}
