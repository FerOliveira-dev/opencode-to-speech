// @ts-nocheck
// Soft mirrored two-note bell chime for live conversation start/stop.
// Synthesized in memory as a 16-bit mono WAV so no asset file or server
// round-trip is needed; playback uses the host's buffered audio service.

import type { Runtime } from "./core"

export type LiveSoundCue = "start" | "stop"

// C5 -> G5 when the live conversation becomes active, G5 -> C5 when it ends.
// A rising pair reads as "opening" and its mirror as "closing".
export const LIVE_CHIME_NOTES: Record<LiveSoundCue, [number, number]> = {
  start: [523.2511306011972, 783.9908719634986],
  stop: [783.9908719634986, 523.2511306011972],
}

export const LIVE_SOUND_TIMING = {
  sampleRate: 22050,
  noteSeconds: 0.15,
  gapSeconds: 0.012,
}

const { sampleRate: SAMPLE_RATE, noteSeconds: NOTE_SECONDS, gapSeconds: GAP_SECONDS } = LIVE_SOUND_TIMING
const ATTACK_SECONDS = 0.008
const RELEASE_SECONDS = 0.04
// Peak of the raw waveform before the plugin volume scales it. Keeps the
// chime audible but well under speech so it does not startle.
const PEAK = 0.15

// Bell-like partials: each is its own decaying sinusoid, so the note opens
// softly and the upper shimmer dies away first, leaving the fundamental.
// Amplitudes sum to 1.38 (used for normalization); decays are in seconds.
const PARTIALS = [
  { ratio: 1, amplitude: 1, decay: 0.085 },
  { ratio: 2, amplitude: 0.28, decay: 0.055 },
  { ratio: 3, amplitude: 0.10, decay: 0.038 },
] as const
const PARTIAL_SUM = PARTIALS.reduce((sum, partial) => sum + partial.amplitude, 0)

// Soft attack at the front and smoothstep fade at the tail: no clicks at note
// boundaries or clip edges.
function bellEnvelope(t: number, duration: number): number {
  const attack = Math.min(1, t / ATTACK_SECONDS)
  const release = Math.min(1, (duration - t) / RELEASE_SECONDS)
  const edge = Math.max(0, Math.min(attack, release))
  return edge * edge * (3 - 2 * edge)
}

function chimeSamples(cue: LiveSoundCue): Float32Array {
  const notes = LIVE_CHIME_NOTES[cue]
  const noteSamples = Math.max(1, Math.round(NOTE_SECONDS * SAMPLE_RATE))
  const gapSamples = Math.max(0, Math.round(GAP_SECONDS * SAMPLE_RATE))
  const samples = new Float32Array(noteSamples * 2 + gapSamples)
  notes.forEach((frequency, noteIndex) => {
    const offset = noteIndex * (noteSamples + gapSamples)
    for (let i = 0; i < noteSamples; i++) {
      const t = i / SAMPLE_RATE
      let wave = 0
      for (const partial of PARTIALS) {
        wave += partial.amplitude
          * Math.exp(-t / partial.decay)
          * Math.sin(2 * Math.PI * frequency * partial.ratio * t)
      }
      samples[offset + i] = (wave / PARTIAL_SUM) * PEAK * bellEnvelope(t, NOTE_SECONDS)
    }
  })
  return samples
}

export function liveSoundWav(cue: LiveSoundCue): Uint8Array {
  if (cue !== "start" && cue !== "stop") throw new Error(`Unknown live sound cue: ${cue}`)
  const samples = chimeSamples(cue)
  const dataBytes = samples.length * 2
  const bytes = new Uint8Array(44 + dataBytes)
  const view = new DataView(bytes.buffer)
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i)
  }
  writeString(0, "RIFF")
  view.setUint32(4, 36 + dataBytes, true)
  writeString(8, "WAVE")
  writeString(12, "fmt ")
  view.setUint32(16, 16, true) // PCM fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeString(36, "data")
  view.setUint32(40, dataBytes, true)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true)
  }
  return bytes
}

export interface LiveSoundPlayer {
  start(): boolean
  stop(): boolean
}

// Builds a player bound to the current plugin settings. Callers invoke it on
// real conversation transitions; it decides whether sound should play now.
export function createLiveSoundPlayer(rt: Runtime): LiveSoundPlayer {
  const cache: Partial<Record<LiveSoundCue, Uint8Array>> = {}

  function play(cue: LiveSoundCue): boolean {
    const settings: any = rt.settings
    if (!settings?.enabled || settings.tts?.liveSounds === false) return false
    const rawVolume = typeof settings.tts?.volume === "number" && Number.isFinite(settings.tts.volume)
      ? settings.tts.volume
      : 90
    const volume = Math.max(0, Math.min(1, rawVolume / 100))
    if (volume <= 0) return false
    const audio = rt.S?.Audio
    if (!audio || typeof audio.PlayBytesAsync !== "function") return false
    try {
      const bytes = cache[cue] ?? (cache[cue] = liveSoundWav(cue))
      const started = audio.PlayBytesAsync(bytes, "audio/wav", { volume })
      // Sound is cosmetic: a rejected playback promise must never surface as
      // an unhandled rejection or interrupt the conversation.
      if (started && typeof started.catch === "function") started.catch(() => {})
      return true
    } catch {
      return false
    }
  }

  return {
    start: () => play("start"),
    stop: () => play("stop"),
  }
}
