export interface MessageLite {
  id: string; type?: string
  content?: readonly { type?: string; text?: string; }[]
}

interface AssistantText {
  messageID: string
  text: string
}

function readableParts(message: MessageLite): string[] {
  const content = message.content ?? []
  return content.flatMap((part) => {
    if (part.type !== "text") return []
    const value = (part.text ?? "").trim()
    return value.length > 0 ? [value] : []
  })
}

/** Returns the first assistant step of the turn that contains `messageID`. */
export function assistantTurnID(messages: readonly MessageLite[], messageID: string): string | undefined {
  let anchor: string | undefined
  for (const message of messages) {
    switch (message.type) {
      case "user":
      case "note":
      case "synthetic":
        anchor = undefined
        break
      case "assistant":
        anchor ??= message.id
        if (message.id === messageID) return anchor
        break
      default:
        break
    }
  }
  return undefined
}

/** Reads one specific text part addressed as `<message>:text:<ordinal>`. */
export function selectedMessageText(message: MessageLite | undefined, partID: string): AssistantText | undefined {
  const parsed = /^(.*):text:(\d+)$/.exec(partID)
  if (!parsed || !message || message.type !== "assistant" || message.id !== parsed[1]) return undefined
  const texts = (message.content ?? []).filter((entry) => entry.type === "text")
  const chosen = texts[Number(parsed[2])]
  if (!chosen || !chosen.text || !chosen.text.trim()) return undefined
  return { messageID: message.id, text: chosen.text }
}

/** Reads a timeline part, locating its owning message by id. */
export function selectedAssistantText(messages: readonly MessageLite[], partID: string): AssistantText | undefined {
  const parsed = /^(.*):text:(\d+)$/.exec(partID)
  if (!parsed) return undefined
  const owner = messages.find((entry) => entry.id === parsed[1])
  return selectedMessageText(owner, partID)
}

/** Newest assistant message that contains at least one non-empty text part. */
export function lastAssistantText(messages: readonly MessageLite[]): AssistantText | undefined {
  const candidates = messages
    .filter((message) => message.type === "assistant")
    .map((message) => ({ messageID: message.id, parts: readableParts(message) }))
    .filter((entry) => entry.parts.length > 0)
  const chosen = candidates.at(-1)
  return chosen ? { messageID: chosen.messageID, text: chosen.parts.join("\n\n") } : undefined
}
