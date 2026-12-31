import type { Runtime } from "../runtime.ts"

type DictationCue = "ready" | "sent" | "cancelled" | "kept" | "error"

// Short, non-musical interface effects, synthesized locally as mono PCM WAV.
// No files, network, speech engine or browser AudioContext are required.
const clips = new Map<DictationCue, Uint8Array>()
const latestPlayback = new WeakMap<Runtime, object>()

// The same single glass ping for every action, with no melodic sequence.
// Keep the approved readiness profile unchanged.
const profiles = {
  ready: { duration: 0.18, frequency: 740, partial: 1183, decay: 22, gain: 1 },
  sent: { duration: 0.14, frequency: 880, partial: 1407, decay: 26, gain: 0.95 },
  kept: { duration: 0.10, frequency: 620, partial: 991, decay: 34, gain: 0.8 },
  cancelled: { duration: 0.10, frequency: 520, partial: 831, decay: 38, gain: 0.65 },
  error: { duration: 0.16, frequency: 430, partial: 687, decay: 24, gain: 0.85 },
} as const

export function dictationCueBytes(cue: DictationCue): Uint8Array {
  const cached = clips.get(cue)
  if (cached) return cached
  const rate = 16000
  const { duration, frequency, partial, decay, gain } = profiles[cue]
  const count = Math.round(rate * duration)
  const bytes = new Uint8Array(44 + count * 2)
  const write = (offset: number, value: number, size: number) => {
    for (let i = 0; i < size; i++) bytes[offset + i] = (value >>> (i * 8)) & 255
  }
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i)
  }
  text(0, "RIFF"); write(4, bytes.length - 8, 4); text(8, "WAVE")
  text(12, "fmt "); write(16, 16, 4); write(20, 1, 2); write(22, 1, 2)
  write(24, rate, 4); write(28, rate * 2, 4); write(32, 2, 2); write(34, 16, 2)
  text(36, "data"); write(40, count * 2, 4)
  for (let i = 0; i < count; i++) {
    const t = i / rate
    const edge = Math.min(1, t / 0.006, (duration - t) / 0.018)
    const sample = (Math.sin(2 * Math.PI * frequency * t) * 0.70 +
      Math.sin(2 * Math.PI * partial * t) * 0.19 * Math.exp(-t * 28)) * Math.exp(-t * decay)
    write(44 + i * 2, Math.round(sample * edge * 14000 * gain), 2)
  }
  clips.set(cue, bytes)
  return bytes
}

export function playDictationCue(rt: Runtime, cue: DictationCue, stillRelevant = () => true): void {
  const request = {}
  latestPlayback.set(rt, request)
  const allowed = () => latestPlayback.get(rt) === request && rt.settings?.enabled !== false &&
    rt.settings?.dictationSounds !== false && stillRelevant()
  // A host can reject/interrupt a clip while changing its audio output state.
  // Retry readiness once, but never replay after cancel, mute or a newer cue.
  // This runs independently: microphone capture never waits for feedback.
  void (async () => {
    for (let attempt = 0; attempt < (cue === "ready" ? 2 : 1); attempt++) {
      if (!allowed()) return
      try {
        const completed = await rt.S.Audio.PlayBytesAsync(dictationCueBytes(cue), "audio/wav", { volume: 0.35 })
        if (completed !== false) return
      } catch { /* Audio feedback must never break dictation. */ }
    }
  })().catch(() => {})
}

export function reportDictationError(rt: Runtime, message: string): void {
  playDictationCue(rt, "error")
  rt.toastError(message)
}
