// Nemotron worker event decoding.
export function transcriptText(event: { confirmed?: unknown; partial?: unknown }) {
  const confirmed = String(event.confirmed || "").trim()
  return { confirmed, text: [confirmed, String(event.partial || "").trim()].filter(Boolean).join(" ") }
}
