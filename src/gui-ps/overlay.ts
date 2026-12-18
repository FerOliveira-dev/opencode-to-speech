// @ts-nocheck
// Overlay layer: the dictation controls sitting inside the composer's action
// row. Read-aloud actions stay in the timeline, never over the chat/composer.

import { ui, type Runtime } from "./core"
import type { Dictation } from "./dictation"

let announcedStatus = ""

function announce(message: string, rt: Runtime) {
  if (!message) return
  try {
    rt.S.App.Announce?.(message, "polite")
  } catch {
    // Older hosts without App.Announce stay silent.
  }
}

// Opening the recording buttons used to rely on the host's presence `enter`
// animation, which never fired for nodes mounting inside this overlay: the
// three buttons appeared with no motion at all, while closing them animated
// properly. The entry is driven here instead, from a short ticker that refreshes
// the overlay while each button springs into place (a staggered slide + fade
// mirroring the exit), so opening matches closing on every host.
const SLIDE_MS = 180 // Per-button spring duration.
const STAGGER_MS = 40 // Delay between mic, check and send.
const SLIDE_OFFSET = 16 // Points each button starts to the right of its slot.
const SLIDE_SCALE_FROM = 0.88 // Buttons start slightly smaller and pop up.

let slideStart = 0 // Wall-clock ms when the current entry began; 0 = settled.
let slideGen = 0 // Ticker generation guard.
let lastPhaseSeen = ""
let slideSkipMic = false // Recording began via the starting spinner: the mic is already on screen.

// Spring easing over [0, 1]: rises to a small overshoot past 1, then settles
// back at exactly 1, like the host's presence springs.
function springOut(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const c1 = 1.5 // Overshoot amount; bigger springs bounce more.
  const u = t - 1
  return 1 + (c1 + 1) * u * u * u + c1 * u * u
}

// Progress of button `index` in the current entry: 0 while hidden, briefly past
// 1 while springing, and exactly 1 once settled. startAt is 0 when no entry
// animation runs (settled state, reduced motion, or a host without task).
export function slideProgress(startAt: number, now: number, index: number): number {
  if (!startAt) return 1
  return springOut((now - startAt - index * STAGGER_MS) / SLIDE_MS)
}

function beginSlide(rt: Runtime): number {
  slideGen++
  const generation = slideGen
  if (typeof task === "undefined" || typeof task?.spawn !== "function") return 0
  try {
    const startedAt = Date.now()
    task.spawn(async () => {
      while (generation === slideGen && Date.now() - startedAt < SLIDE_MS + STAGGER_MS * 2 + 80) {
        await task.wait(0.016)
        if (generation !== slideGen) return
        rt.refresh()
      }
      if (generation === slideGen) rt.refresh()
    })
    return startedAt
  } catch {
    // Host without the task runtime: show the buttons settled at once.
    return 0
  }
}

export interface Geometry {
  composerX: number
  composerRight: number
  composerTop: number
  composerHeight: number
  micX: number
  micY: number
}

function wrappedLines(text: string, width: number): number {
  if (!text) return 1
  const perLine = Math.max(16, Math.floor((width - 24) / 7.2))
  let total = 0
  for (const line of text.split("\n")) {
    const length = line.length
    total += Math.max(1, Math.ceil(length / perLine))
  }
  return Math.max(1, total)
}

export function composerGeometry(rt: Runtime, session: boolean): Geometry {
  const width = rt.viewport.width || 1280
  const height = rt.viewport.height || 844
  let text = ""
  try {
    text = rt.S.Composer.Text() || ""
  } catch {
    text = ""
  }
  if (session) {
    const composerWidth = Math.min(720, width - 32)
    const composerX = (width - composerWidth) / 2
    const composerTop = height - 109
    const composerHeight = 89 + (wrappedLines(text, composerWidth) - 1) * 21
    return {
      composerX,
      composerRight: composerX + composerWidth,
      composerTop: composerTop - (composerHeight - 89),
      composerHeight,
      micX: width / 2 + 288,
      micY: height - 56,
    }
  }
  const composerWidth = Math.min(880, width - 64)
  const composerX = (width - composerWidth) / 2
  const composerTop = 0.2538 * height + 166.1
  const composerHeight = 89 + (wrappedLines(text, composerWidth) - 1) * 21
  return {
    composerX,
    composerRight: composerX + composerWidth,
    composerTop,
    composerHeight,
    micX: composerX + composerWidth - 72,
    micY: composerTop + composerHeight - 36,
  }
}

export function composerVisible(rt: Runtime): { visible: boolean; session: boolean; key: string } {
  const S = rt.S
  const routed = S.Sessions.Routed()
  const session = !!(routed && routed.id)
  const tabs = S.Tabs.List()
  const draft = tabs.some((tab: any) => tab.active && tab.kind === "draft")
  let active = false
  let delivery = false
  try {
    active = !!S.Composer.Active()
    // Composer.Active() stays true while Settings is open; Delivery() is null there.
    delivery = S.Composer.Delivery() != null
  } catch {
    active = false
    delivery = false
  }
  const settingsOpen = Date.now() < rt.settingsOpenUntil
  return {
    visible: !settingsOpen && (session || draft) && active && delivery,
    session,
    key: `${settingsOpen ? 1 : 0}:${active ? 1 : 0}:${delivery ? 1 : 0}:${session ? 1 : 0}:${draft ? 1 : 0}`,
  }
}

function iconButton(rt: Runtime, props: { key: string; icon: string; label: string; variant?: string; disabled?: boolean; pressed?: boolean; onPress: () => void }) {
  return ui.iconButton({
    key: props.key,
    icon: props.icon,
    label: props.label,
    help: props.label,
    variant: props.variant || "ghost-muted",
    size: "small",
    disabled: !!props.disabled,
    pressed: !!props.pressed,
    onPress: props.onPress,
  })
}

function recordingButton(props: {
  key: string; icon?: string; text?: string; label: string
  fill: string; color: string; hover?: string; level?: number; loading?: boolean
  motion?: { opacity: number; scaleMul: number; offsetX: number } | null
  onPress(): void
}) {
  const level = props.level || 0
  const motion = props.motion
  const settled = !motion || (motion.opacity >= 1 && motion.scaleMul >= 1 && !motion.offsetX)
  return ui.box({
    key: props.key, role: "button", label: props.label, help: props.label,
    w: 30, h: 30, radius: 15, center: true, focusable: !props.loading,
    cursor: props.loading ? "default" : "pointer",
    color: ui.hex(props.color), disabled: !!props.loading,
    fill: ui.hex(props.fill), hover: ui.hex(props.hover || props.fill),
    scale: (1 + level * 0.1) * (settled ? 1 : motion.scaleMul),
    outline: ui.hex("#e5484d66"), outlineWidth: level * 3,
    ...(settled ? {} : { opacity: motion.opacity, offset: { x: motion.offsetX } }),
    exit: props.key === "voice-mic" ? undefined : "fade scale spring:0.12:0",
    onPress: props.onPress,
  }, [
    props.loading
      ? ui.loader({ key: "glyph", size: 14 })
      : props.text
        ? ui.text(props.text, { key: "glyph", size: 14, color: ui.hex(props.color) })
        : ui.icon(props.icon, { key: "glyph", size: props.key === "voice-mic" ? 18 : 16, color: ui.hex(props.color) }),
  ])
}

export function renderOverlay(rt: Runtime, dictate: Dictation) {
  return (view: any) => {
    const current = composerVisible(rt)
    // Track phase transitions even while hidden so a later show starts from a
    // settled state; the entry animation only runs on idle → recording.
    const phaseNow = dictate.state.phase
    let reducedMotion = false
    try {
      reducedMotion = !!rt.S.App.ReducedMotion()
    } catch {
      // Older hosts keep the original recording feedback.
    }
    if (phaseNow === "recording") {
      if (lastPhaseSeen !== "recording" && !reducedMotion) {
        // When recording began through the starting spinner the mic is already
        // visible, so only the check and send buttons slide into place.
        slideSkipMic = lastPhaseSeen === "starting"
        slideStart = beginSlide(rt)
      }
    } else {
      slideSkipMic = false
      if (slideStart || lastPhaseSeen === "recording") {
        slideStart = 0
        slideGen++
      }
    }
    lastPhaseSeen = phaseNow

    const version = `${rt.sig.Version()}|${rt.viewport.width}x${rt.viewport.height}|${current.key}`
    return view.Memo("voice-overlay", version, () => {
      const nodes: any[] = []
      const { visible, session } = current
      const geometry = composerGeometry(rt, session)
      const state = dictate.state

      if (visible) {
        const buttons: any[] = []
        const recording = state.phase === "recording"
        const busy = state.phase === "starting" || state.phase === "transcribing" || state.phase === "sending"
        // The original keeps the action button visible while it works, with a
        // spinner instead of its glyph; the mic hides during that time.
        const working = (state.phase === "transcribing" || state.phase === "sending") && !!state.pending
        const pending = !!state.pending && state.phase === "error"

        // Slide-in styling for one recording button, or null once settled.
        const entryMotion = (index: number) => {
          if (!slideStart) return null
          const p = slideProgress(slideStart, Date.now(), index)
          const opacity = Math.max(0, Math.min(1, p))
          const scaleMul = SLIDE_SCALE_FROM + (1 - SLIDE_SCALE_FROM) * p
          const offsetX = (1 - p) * SLIDE_OFFSET
          if (opacity >= 1 && scaleMul >= 1 && !offsetX) return null
          return { opacity, scaleMul, offsetX }
        }

        if (pending) {
          buttons.push(
            iconButton(rt, {
              key: "voice-retry",
              icon: "check",
              label: state.pending && state.pending.submit ? "Tentar e enviar" : "Tentar novamente",
              variant: "ghost-muted",
              onPress: () => void dictate.retry(),
            }),
          )
          buttons.push(
            iconButton(rt, {
              key: "voice-discard",
              icon: "close",
              label: "Descartar áudio salvo",
              variant: "ghost-muted",
              onPress: () => dictate.discard(),
            }),
          )
        } else if (working) {
          const submitAction = state.pending.submit
          buttons.push(
            recordingButton({
              key: submitAction ? "voice-send" : "voice-transcribe",
              loading: true,
              label: state.progress || (submitAction ? "Enviando…" : "Transcrevendo…"),
              fill: submitAction ? "#2563eb" : "#ffffff",
              color: submitAction ? "#ffffff" : "#151515",
              hover: submitAction ? "#1d4ed8" : "#e6e6e6",
              onPress: () => {},
            }),
          )
        } else if (recording) {
          buttons.push(
            recordingButton({
              key: "voice-mic",
              icon: "voice-mic-original",
              label: "Gravando. Clique para cancelar e descartar",
              fill: "#c93740", color: "#ffffff",
              level: reducedMotion ? 0 : Math.max(0, Math.min(1, state.level || 0)),
              motion: slideSkipMic ? null : entryMotion(0),
              onPress: () => dictate.discard(),
            }),
          )
          buttons.push(
            recordingButton({
              key: "voice-transcribe",
              text: "✓",
              label: "Só transcrever",
              fill: "#ffffff", color: "#151515", hover: "#e6e6e6",
              motion: entryMotion(1),
              onPress: () => void dictate.finish(false),
            }),
          )
          buttons.push(
            recordingButton({
              key: "voice-send",
              icon: "voice-send-original",
              label: "Transcrever e enviar mensagem (Enter)",
              fill: "#2563eb", color: "#ffffff", hover: "#1d4ed8",
              motion: entryMotion(2),
              onPress: () => void dictate.finish(true),
            }),
          )
        } else if (state.phase === "starting") {
          // Opening the capture takes a moment on some hosts; keep the red
          // circle visible with a spinner so the click never looks ignored.
          buttons.push(
            recordingButton({
              key: "voice-mic",
              loading: true,
              label: state.progress || "Preparando microfone…",
              fill: "#c93740", color: "#ffffff", hover: "#b5313a",
              onPress: () => {},
            }),
          )
        } else {
          buttons.push(
            iconButton(rt, {
              key: "voice-mic",
              icon: "mic",
              label: busy ? state.progress : "Ditar",
              variant: busy ? "ghost-muted" : "ghost-muted",
              disabled: busy || state.phase === "starting",
              pressed: busy,
              onPress: () => void dictate.toggle(false),
            }),
          )
        }

        const gap = 4
        const count = buttons.length
        // The starting spinner reuses the 30px circle so nothing jumps size
        // when recording begins.
        const large = recording || working || state.phase === "starting"
        const buttonSize = large ? 30 : 28
        const groupWidth = count * buttonSize + (count - 1) * gap
        const groupX = geometry.composerRight - 44 - groupWidth
        const groupY = geometry.micY - (large ? 1 : 0)

        let status = ""
        if (state.phase === "starting") {
          status = state.progress || "Preparando microfone…"
        } else if (busy) {
          status = state.progress || "Transcrevendo…"
        } else if (pending) {
          status = state.pending && state.pending.submit ? "Confira o chat" : "Áudio mantido"
        }

        // The original keeps this text visually hidden for screen readers only,
        // so Desktop announces each change instead of painting it next to the buttons.
        if (status !== announcedStatus) {
          announcedStatus = status
          announce(status, rt)
        }

        nodes.push(
          ui.row(
            {
              key: "voice-controls",
              layout: true,
              pin: { left: groupX, top: groupY },
              w: groupWidth,
              h: buttonSize,
              gap,
              align: "center",
            },
            buttons,
          ),
        )

      }

      if (nodes.length === 0) return null
      return ui.box(
        { key: "voice-root", pin: { left: 0, top: 0, right: 0, bottom: 0 }, w: "full", h: "full" },
        nodes,
      )
    })
  }
}
