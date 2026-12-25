import { isVoiceTimelineMetadata } from "../conversation-timeline.ts"

// A bounded snapshot of the actual agent context, not just the spoken turns.
// Keep the initial request and latest compaction alongside recent work. Never
// forward private reasoning, opaque provider state or binary attachments.
export function voiceSessionContext(messages: any[], budget = 6000) {
  const compact = budget <= 20000
  const textLimit = compact ? 500 : 8000
  const toolLimit = compact ? 120 : 1600
  let latestAnswer = -1
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message?.type === "assistant" && (
      (typeof message.text === "string" && !!message.text)
      || (Array.isArray(message.content) && message.content.some((part: any) => part?.type === "text" && part.text))
    )) {
      latestAnswer = index
      break
    }
  }
  const entries: { index: number; value: any; size: number }[] = []
  const short = (value: unknown, limit: number) =>
    typeof value === "string" ? value.slice(0, limit) : ""
  const encode = (value: unknown, limit: number) => {
    try { return JSON.stringify(value)?.slice(0, limit) || "" } catch { return "" }
  }
  for (const [index, message] of messages.entries()) {
    if (!message || typeof message !== "object") continue
    // Spoken voice turns are a separate conversation. The voice controller
    // receives them through its own history, not as chat session context.
    if (message.type === "synthetic" && isVoiceTimelineMetadata(message.metadata)) continue
    // Preserve the latest readable result, while older context stays compact.
    const messageTextLimit = index === latestAnswer ? (compact ? 4500 : 8000) : textLimit
    let text = short(message.text, messageTextLimit) || short(message.summary, compact ? 600 : 8000)
    const tools: any[] = []
    if (message.type === "assistant" && Array.isArray(message.content)) {
      text = message.content.filter((part: any) => part?.type === "text")
        .map((part: any) => short(part.text, messageTextLimit)).join("\n").slice(0, messageTextLimit)
      for (const part of message.content) {
        if (part?.type !== "tool") continue
        const state = part.state || {}
        tools.push({
          name: short(part.name, 100),
          status: short(state.status, 40),
          input: encode(state.input, toolLimit),
          result: (Array.isArray(state.content) ? state.content : [])
            .filter((item: any) => item?.type === "text")
            .map((item: any) => short(item.text, toolLimit)).join("\n").slice(0, toolLimit),
          error: short(state.error?.message, 800),
        })
      }
    }
    if (message.type === "shell") {
      text = encode({ command: message.command, status: message.status, exit: message.exit, output: message.output }, compact ? 1600 : 4000)
    }
    if (!text && !tools.length) continue
    const value = {
      id: message.id, role: message.type, text,
      ...(tools.length ? { tools: tools.slice(compact ? -1 : -4) } : {}),
      ...(Array.isArray(message.files) ? {
        files: message.files.map((file: any) => ({ name: file.name, uri: file.uri })).slice(0, 12),
      } : {}),
    }
    entries.push({ index, value, size: JSON.stringify(value).length })
  }
  const chosen = new Set<number>()
  let used = 0
  const add = (entry: typeof entries[number] | undefined) => {
    if (!entry || chosen.has(entry.index) || used + entry.size > budget) return
    chosen.add(entry.index)
    used += entry.size
  }
  add(entries.find((entry) => entry.value.role === "user"))
  add([...entries].reverse().find((entry) => entry.value.role === "compaction"))
  for (const entry of [...entries].reverse()) add(entry)
  return {
    messages: entries.filter((entry) => chosen.has(entry.index)).map((entry) => entry.value),
    omittedMessages: entries.length - chosen.size,
    note: "Contexto da sessão, com textos e resultados limitados por tamanho. Ausências não significam que uma ação foi executada.",
  }
}
