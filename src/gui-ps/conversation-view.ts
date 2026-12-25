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
  // Amplitudes are strong enough to read as a lively cloud float inside the
  // 90pt orb while the model speaks.
  { x: [[10.2, 9.7, 0.6], [6.0, 5.3, 2.4]], y: [[7.8, 7.9, 1.9], [4.2, 6.1, 4.4]], turn: [[12.0, 16.3, 2.8]] },
  { x: [[-9.3, 8.9, 3.1], [-5.4, 4.7, 1.1]], y: [[-6.9, 6.7, 0.9], [-3.9, 5.1, 2.8]], turn: [[-11.0, 13.7, 0.7]] },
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

// Motion follows the Libra player's live output, not the LLM's text state and
// never the waveform amplitude: full drift while audio is actually playing, a
// barely perceptible slow sway in silence. The blend is eased per conversation
// with a slower release so short gaps between words do not snap the clouds.
const SPEAKING_DRIFT = 1
const RESTING_DRIFT = 0.05
const driftPoses = new WeakMap<ConversationController, { seconds: number; intensity: number }>()

function speechDriftIntensity(conversation: ConversationController, seconds: number): number {
  const level = Number.isFinite(conversation.state.level) ? conversation.state.level : 0
  const target = level > 0.01 ? SPEAKING_DRIFT : RESTING_DRIFT
  const pose = driftPoses.get(conversation)
  if (!pose) {
    driftPoses.set(conversation, { seconds, intensity: target })
    return target
  }
  const dt = Math.min(0.25, Math.max(0, seconds - pose.seconds))
  const tau = target > pose.intensity ? 0.24 : 0.72
  pose.intensity += (target - pose.intensity) * (1 - Math.exp(-dt / tau))
  pose.seconds = seconds
  return pose.intensity
}

export function orbCloudDrift(seconds: number, intensity = 1): CloudDrift[] {
  // The wander is purely time-driven: a fluid cloud drift whose strength comes
  // from the speech state, not from the amplitude of the spoken waveform.
  const gain = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0))
  return CLOUD_DRIFT.map((cloud) => ({
    x: driftAxis(seconds, cloud.x, gain),
    y: driftAxis(seconds, cloud.y, gain),
    rotate: driftAxis(seconds, cloud.turn, gain),
  }))
}

// Each cloud keeps a fixed size and drifts through its pinned layout position
// plus a subtle rotation. Base anchors sit slightly inside the circular clip so
// the whole wander stays visible instead of leaving the orb edge; the Libra
// player's output gates the intensity without scaling it by waveform amplitude.
export function renderConversationOrb(conversation: ConversationController, driftEnabled = false) {
  // The orb appears only once the conversation is loaded: while starting or
  // stopping, only the loader around the stop button is shown.
  if (!conversation.active()) {
    driftPoses.delete(conversation)
    return null
  }
  const muted = conversation.state.muted
  // Sampled from the wall clock on every rebuild, so consecutive frames stay
  // continuous; the drift clock in composer-controls decides when to redraw.
  const seconds = Date.now() / 1000
  const intensity = speechDriftIntensity(conversation, seconds)
  const drift = driftEnabled ? orbCloudDrift(seconds, intensity) : null
  const cloudMotion = (index: number, basePin: { left?: number; right?: number; bottom: number }) => {
    const cloud = drift?.[index]
    if (!cloud) return { pin: basePin }
    return {
      pin: {
        ...(basePin.left !== undefined
          ? { left: basePin.left + cloud.x }
          : { right: (basePin.right || 0) - cloud.x }),
        bottom: basePin.bottom + cloud.y,
      },
      rotate: cloud.rotate,
    }
  }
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
        key: "voice-orb-cloud-left",
        w: 88, h: 80, radius: 44,
        gradient: [ui.hex("#f8fbff"), ui.hex("#edf5ffcc"), ui.hex("#d7e9ff00")],
        radial: 48, cx: 0.5, cy: 0.6,
        ...cloudMotion(0, { left: -10, bottom: -12 }),
      }),
      ui.box({
        key: "voice-orb-cloud-right",
        w: 76, h: 72, radius: 38,
        gradient: [ui.hex("#ffffff"), ui.hex("#e6f0ffbb"), ui.hex("#c7dfff00")],
        radial: 44, cx: 0.5, cy: 0.65,
        ...cloudMotion(1, { right: -4, bottom: -10 }),
      }),
    ]),
  ])
}

// Keep the stop target above the native loader: loading must never replace or
// disable the action. The ring stays inside the existing 28-point blue circle.
export function conversationControl(key: string, props: any, close = false, loading = false, onHover?: () => void) {
  const { help, ...button } = props
  const tooltip = help || button.label
  const icon = ui.iconButton({
    key, size: "small", variant: "ghost", w: 28, h: 28,
    ...(close ? { color: ui.hex("#ffffff") } : {}),
    ...button,
  })
  return ui.box({
    key: `${key}-circle`, w: 28, h: 28, radius: 14, clip: 14,
    fill: close ? ui.hex("#2e65c9") : "surface-3",
  }, [
    ...(loading ? [ui.loader({
      key: `${key}-loading`, size: 26, pin: { left: 1, top: 1 },
      label: "Conversa por voz carregando",
    })] : []),
    ui.tooltip({ key: `${key}-tooltip`, side: "bottom" }, [
      onHover ? ui.box({ key: `${key}-hover`, onHover }, [icon]) : icon,
      ui.row({ key: `${key}-tip`, align: "center", gap: 8 }, [
        ui.text(tooltip, { size: 12, noWrap: true }),
      ]),
    ]),
  ])
}
