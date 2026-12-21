import type { Plugin } from "@opencode/plugin"
import { normalizeSettings, type VoiceSettings } from "./settings"
import { installedSttProvider } from "./local-setup"

type Ctx = Plugin.Context

const SETTINGS_KEY = "settings"

export async function loadSettings(ctx: Ctx): Promise<VoiceSettings> {
  const raw = await ctx.storage.get(SETTINGS_KEY)
  const settings = normalizeSettings(raw)
  if (raw == null) settings.stt.provider = installedSttProvider()
  return settings
}

export async function saveSettings(ctx: Ctx, settings: VoiceSettings): Promise<void> {
  await ctx.storage.set(SETTINGS_KEY, normalizeSettings(settings) as never)
}

export interface MessageLite {
  id: string
  type?: string
  content?: readonly { type?: string; text?: string }[]
}

/** Desktop groups consecutive assistant steps under the first assistant id. */
export function assistantTurnID(messages: readonly MessageLite[], messageID: string): string | undefined {
  let anchor: string | undefined
  for (const message of messages) {
    if (message.type === "user" || message.type === "note" || message.type === "synthetic") anchor = undefined
    if (message.type !== "assistant") continue
    anchor ??= message.id
    if (message.id === messageID) return anchor
  }
  return undefined
}

/** Text part of one message, addressed by the timeline's `<message>:text:<ordinal>` id. */
export function selectedMessageText(message: MessageLite | undefined, partID: string): { messageID: string; text: string } | undefined {
  const match = /^(.*):text:(\d+)$/.exec(partID)
  if (!match || !message || message.id !== match[1] || message.type !== "assistant") return undefined
  const content = message.content?.filter((part) => part.type === "text")[Number(match[2])]
  if (!content?.text?.trim()) return undefined
  return { messageID: message.id, text: content.text }
}

/** Newest assistant message that has readable text. */
export function lastAssistantText(messages: readonly MessageLite[]): { messageID: string; text: string } | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!
    if (message.type !== "assistant") continue
    const parts = (message.content ?? [])
      .filter((part) => part.type === "text")
      .map((part) => (part.text ?? "").trim())
      .filter(Boolean)
    if (parts.length) return { messageID: message.id, text: parts.join("\n\n") }
  }
  return undefined
}

/** Matches the installed desktop timeline's `<message>:text:<ordinal>` part IDs. */
export function selectedAssistantText(messages: readonly MessageLite[], partID: string): { messageID: string; text: string } | undefined {
  const match = /^(.*):text:(\d+)$/.exec(partID)
  if (!match) return undefined
  return selectedMessageText(messages.find((entry) => entry.id === match[1]), partID)
}
