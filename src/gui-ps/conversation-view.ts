// The supplied reference uses a blue/white orb above a quiet native composer.
// Surface tints, a 4-point spacing grid and native text keep it part of the app.
import { ui } from "./core"
import type { ConversationController } from "./conversation"

const status = {
  idle: "Conversa por voz",
  error: "Falha na conversa por voz",
  starting: "Preparando conversa por voz",
  listening: "Ouvindo",
  thinking: "Preparando resposta",
  speaking: "Falando",
  stopping: "Encerrando conversa por voz",
}

// Ambient drift for the clouds: each axis adds two detuned sine waves, so the
// path is a slow Lissajous wander — both axes all the time, never repeating
// visibly within a minute. That reads as floating instead of the old dry
// top-to-bottom bob, and it stays continuous (no easing ramp or snap-back).
const CLOUD_DRIFT: { x: DriftWave[], y: DriftWave[], turn: DriftWave[] }[] = [
  // Each puff wanders with its own detuned frequencies on every axis, so the
  // pair never settles into a synchronized wave; they sometimes sway together
  // and sometimes cross, which is what reads as floating rather than pumping.
  { x: [[2.6, 9.7, 0.6], [1.5, 5.3, 2.4]], y: [[2.0, 7.9, 1.9], [1.1, 6.1, 4.4]], turn: [[2.5, 16.3, 2.8]] },
  { x: [[-2.4, 8.9, 3.1], [-1.4, 4.7, 1.1]], y: [[-1.8, 6.7, 0.9], [-1.0, 5.1, 2.8]], turn: [[-2.2, 13.7, 0.7]] },
]

// [amplitude in points, period in seconds, phase]; seconds come from the wall
// clock so the motion is smooth at any render cadence.
type DriftWave = [number, number, number]

function driftAxis(seconds: number, waves: DriftWave[], gain: number): number {
  let value = 0
  for (const [amplitude, period, phase] of waves) {
    value += amplitude * Math.sin((Math.PI * 2 * seconds) / period + phase)
  }
  return value * gain
}

export interface CloudDrift {
  x: number
  y: number
  rotate: number
}

export function orbCloudDrift(seconds: number, level: number): CloudDrift[] {
  // Louder audio breathes a little more into the wander without switching it on.
  const gain = 0.8 + 0.4 * Math.max(0, Math.min(1, level))
  return CLOUD_DRIFT.map((cloud) => ({
    x: driftAxis(seconds, cloud.x, gain),
    y: driftAxis(seconds, cloud.y, gain),
    rotate: driftAxis(seconds, cloud.turn, gain),
  }))
}

// The clouds keep the orb's base pin positions; all movement comes from the
// drift below (visual offset/rotate composited on top of the anchor). Audio
// only amplifies the wander — it never drives a dry vertical bob.
export function renderConversationOrb(conversation: ConversationController, driftEnabled = false) {
  // The orb appears only once the conversation is loaded: while starting or
  // stopping, only the loader around the stop button is shown.
  if (!conversation.active()) return null
  const muted = conversation.state.muted
  const level = Math.max(0, Math.min(1, conversation.state.level || 0))
  // Sampled from the wall clock on every rebuild, so consecutive frames stay
  // continuous; the drift clock in composer-controls decides when to redraw.
  const drift = driftEnabled ? orbCloudDrift(Date.now() / 1000, level) : null
  const cloudMotion = (index: number) => drift && drift[index]
    ? { offset: { x: drift[index].x, y: drift[index].y }, rotate: drift[index].rotate }
    : {}
  return ui.col({
    key: "voice-conversation-stage", w: "full", h: 144, align: "center", justify: "center", gap: 6,
  }, [
    ui.box({
      key: "voice-conversation-orb", w: 90, h: 90, radius: 45, clip: 45,
      label: muted ? "Microfone da conversa silenciado" : status[conversation.state.phase],
      opacity: muted ? 0.55 : 1,
      gradient: [ui.hex("#3264e9"), ui.hex("#487ef1"), ui.hex("#9ec1fa"), ui.hex("#f3f7ff")],
      angle: 180,
    }, [
      ui.box({
        key: "voice-orb-cloud-left", pin: { left: -18, bottom: -24 },
        w: 88, h: 80 + level * 12, radius: 44,
        gradient: [ui.hex("#f8fbff"), ui.hex("#edf5ffcc"), ui.hex("#d7e9ff00")],
        radial: 48, cx: 0.5, cy: 0.6,
        ...cloudMotion(0),
      }),
      ui.box({
        key: "voice-orb-cloud-right", pin: { right: -18, bottom: -28 },
        w: 76 + level * 12, h: 72, radius: 38,
        gradient: [ui.hex("#ffffff"), ui.hex("#e6f0ffbb"), ui.hex("#c7dfff00")],
        radial: 44, cx: 0.5, cy: 0.65,
        ...cloudMotion(1),
      }),
    ]),
  ])
}

// Keep the stop target above the native loader: loading must never replace or
// disable the action. The ring stays inside the existing 28-point blue circle.
export function conversationControl(key: string, props: any, close = false, loading = false) {
  return ui.box({
    key: `${key}-circle`, w: 28, h: 28, radius: 14, clip: 14,
    fill: close ? ui.hex("#2e65c9") : "surface-3",
  }, [
    ...(loading ? [ui.loader({
      key: `${key}-loading`, size: 26, pin: { left: 1, top: 1 },
      label: "Conversa por voz carregando",
    })] : []),
    ui.iconButton({
      key, size: "small", variant: "ghost", w: 28, h: 28,
      ...(close ? { color: ui.hex("#ffffff") } : {}),
      ...props,
    }),
  ])
}
