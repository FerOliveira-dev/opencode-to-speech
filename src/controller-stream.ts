// Streaming client for the independent voice controller model. Only
// OpenAI-compatible chat providers are handled here; callers fall back to the
// stateless non-streaming generation endpoint for everything else.

export class ControllerStreamUnsupportedError extends Error {}

export interface ChatStreamConfig {
  url: string
  apiKey?: string
  headers?: Record<string, string>
  body?: Record<string, unknown>
  signal?: AbortSignal
  // Stable prefix placed in its own system message. Providers like llama.cpp
  // create a prompt-cache checkpoint at the system/user boundary, so the large
  // instructions and session snapshot stay cached while only the user tail is
  // reprocessed on each turn.
  system?: string
}

function headerName(headers: Record<string, string>, name: string): string | undefined {
  const wanted = name.toLowerCase()
  return Object.keys(headers).find((key) => key.toLowerCase() === wanted)
}

function contentFromChunk(value: any): string {
  const choice = value?.choices?.[0]
  const delta = choice?.delta ?? choice?.message
  const content = delta?.content ?? delta?.text ?? choice?.text
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content.map((part: any) => typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "").join("")
  }
  return ""
}

function contentFromJson(value: any): string {
  const content = value?.choices?.[0]?.message?.content ?? value?.choices?.[0]?.text ?? value?.text
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    return content.map((part: any) => typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "").join("")
  }
  return ""
}

/** True when the provider package is known not to speak chat-completions SSE. */
export function packageSupportsChatStream(pkg: string | undefined): boolean {
  if (!pkg) return true
  return !/\/(?:responses|anthropic|google|google-vertex|amazon-bedrock|azure|claude-agent|images|audio|transcription)/i.test(pkg)
}

export async function streamChatCompletions(
  config: ChatStreamConfig,
  modelID: string,
  prompt: string,
  onDelta: (delta: string) => void | Promise<void>,
): Promise<string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "text/event-stream",
    ...(config.headers || {}),
  }
  if (config.apiKey && !headerName(headers, "authorization")) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }
  const messages = config.system
    ? [{ role: "system", content: config.system }, { role: "user", content: prompt }]
    : [{ role: "user", content: prompt }]
  const body = {
    ...(config.body || {}),
    model: modelID,
    messages,
    stream: true,
  }
  const response = await fetch(config.url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: config.signal,
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => "")
    throw new Error(`O provedor recusou a geração em streaming (HTTP ${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}.`)
  }
  const contentType = String(response.headers?.get?.("content-type") || "")
  if (contentType.includes("application/json")) {
    const value = await response.json()
    const text = contentFromJson(value)
    if (text) await onDelta(text)
    return text
  }
  const reader = response.body?.getReader?.()
  if (!reader) {
    const text = await response.text().catch(() => "")
    const trimmed = text.trim()
    if (!trimmed) throw new ControllerStreamUnsupportedError("Resposta sem corpo em streaming.")
    try {
      const value = JSON.parse(trimmed)
      const content = contentFromJson(value)
      if (content) await onDelta(content)
      return content
    } catch {
      throw new ControllerStreamUnsupportedError("Resposta do provedor não está em streaming compatível.")
    }
  }
  const decoder = new TextDecoder()
  let buffer = ""
  let dataLines: string[] = []
  let result = ""
  let done = false
  const flushEvent = async () => {
    if (!dataLines.length) return
    const data = dataLines.join("\n")
    dataLines = []
    if (!data) return
    if (data === "[DONE]") { done = true; return }
    let value: any
    try { value = JSON.parse(data) } catch { return }
    const delta = contentFromChunk(value)
    if (!delta) return
    result += delta
    await onDelta(delta)
  }
  const consumeLine = async (line: string) => {
    if (line.endsWith("\r")) line = line.slice(0, -1)
    if (!line) { await flushEvent(); return }
    if (line.startsWith(":")) return
    if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart())
  }
  try {
    while (!done) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      let newline: number
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        await consumeLine(line)
        if (done) break
      }
      if (done) break
    }
    buffer += decoder.decode()
    if (!done && buffer) await consumeLine(buffer)
    await flushEvent()
  } finally {
    try { await reader.cancel() } catch { /* stream already closed */ }
    try { reader.releaseLock() } catch { /* already released */ }
  }
  return result
}
