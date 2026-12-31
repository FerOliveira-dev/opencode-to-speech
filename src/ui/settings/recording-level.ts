/** Original recording feedback: fast attack, slow release, and a noise floor. */
export function recordingLevel(previous: number, raw: number): number {
  const target = Math.min(1, Math.max(0, (raw - 0.01) * 14))
  return previous + (target - previous) * (target > previous ? 0.45 : 0.15)
}
