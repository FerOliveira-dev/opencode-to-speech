// Voice conversation utterances live in session metadata while the GUI shows
// them as a collapsed "Conversa por voz" disclosure. Server context hooks inject
// them, labelled by speaker, into model requests without adding synthetic
// notices to the timeline. Older versions stored voice turns as native session
// "synthetic" messages; the metadata marker still lets server hooks label those
// legacy turns and lets the voice module rebuild its own separate history.

export type VoiceConversationRole = "user" | "voice" | "agent"

export interface VoiceConversationEntry {
  role: VoiceConversationRole
  text: string
  id?: string
}

export const VOICE_TIMELINE_SOURCE = "opencode-to-speech"
const VOICE_TIMELINE_CONVERSATION = "voice"
const VOICE_TIMELINE_VERSION = 1
const VOICE_BUFFER_KEY = "opencodeToSpeechVoicePending"
const VOICE_BUFFER_VERSION = 1
const ROLES: readonly VoiceConversationRole[] = ["user", "voice", "agent"]

export function voiceConversationRole(value: unknown): VoiceConversationRole | undefined {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
    ? value as VoiceConversationRole
    : undefined
}

export function voiceEntryMetadata(role: VoiceConversationRole) {
  return {
    source: VOICE_TIMELINE_SOURCE,
    conversation: VOICE_TIMELINE_CONVERSATION,
    version: VOICE_TIMELINE_VERSION,
    role,
  }
}

export function isVoiceTimelineMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") return false
  const value = metadata as Record<string, unknown>
  return value.source === VOICE_TIMELINE_SOURCE
    && value.conversation === VOICE_TIMELINE_CONVERSATION
    && value.version === VOICE_TIMELINE_VERSION
}

export function voiceEntryRoleFromMetadata(metadata: unknown): VoiceConversationRole | undefined {
  if (!isVoiceTimelineMetadata(metadata)) return undefined
  return voiceConversationRole((metadata as Record<string, unknown>).role)
}

export function voiceTimelineDescription(role: VoiceConversationRole, text: string): string {
  const label = role === "user"
    ? "Você (voz)"
    : role === "voice"
      ? "Assistente de voz"
      : "Resultado da tarefa"
  return `${label}: ${text}`
}

export function parseVoiceTimelineMessage(message: any): VoiceConversationEntry | undefined {
  if (!message || typeof message !== "object" || message.type !== "synthetic") return undefined
  const role = voiceEntryRoleFromMetadata(message.metadata)
  const text = typeof message.text === "string" ? message.text : ""
  if (!role || !text.trim()) return undefined
  return { role, text, ...(typeof message.id === "string" ? { id: message.id } : {}) }
}

export function parseVoiceInboxItem(item: any): VoiceConversationEntry | undefined {
  if (!item || typeof item !== "object" || item.type !== "synthetic") return undefined
  const payload = item.payload && typeof item.payload === "object" ? item.payload : {}
  const role = voiceEntryRoleFromMetadata(payload.metadata)
  const text = typeof payload.text === "string" ? payload.text : ""
  if (!role || !text.trim()) return undefined
  return { role, text, ...(typeof item.id === "string" ? { id: item.id } : {}) }
}

// Live utterances stay in a transient session metadata buffer so the timeline
// does not render each spoken turn as a separate pending notice. The prompt
// hook flushes the buffer into native synthetic messages before the next
// model execution, where they fold into the collapsed notices group.
export interface VoiceBufferEntry {
  id: string
  role: VoiceConversationRole
  text: string
  at?: number
  anchor?: string
}

export function parseVoiceBufferMetadata(metadata: unknown): VoiceBufferEntry[] {
  if (!metadata || typeof metadata !== "object") return []
  const stored = (metadata as Record<string, unknown>)[VOICE_BUFFER_KEY]
  if (!stored || typeof stored !== "object") return []
  const value = stored as Record<string, unknown>
  if (value.version !== VOICE_BUFFER_VERSION || !Array.isArray(value.entries)) return []
  const seen = new Set<string>()
  const entries: VoiceBufferEntry[] = []
  for (const item of value.entries) {
    if (!item || typeof item !== "object") continue
    const entry = item as Record<string, unknown>
    const role = voiceConversationRole(entry.role)
    const text = typeof entry.text === "string" ? entry.text : ""
    const id = typeof entry.id === "string" ? entry.id : ""
    const at = typeof entry.at === "number" && Number.isFinite(entry.at) && entry.at > 0 ? entry.at : undefined
    const anchor = typeof entry.anchor === "string" && entry.anchor ? entry.anchor : undefined
    if (!role || !text.trim() || !id || seen.has(id)) continue
    seen.add(id)
    entries.push({ id, role, text, ...(at ? { at } : {}), ...(anchor ? { anchor } : {}) })
  }
  return entries
}

export function metadataWithVoiceBuffer(metadata: unknown, entries: VoiceBufferEntry[]): Record<string, unknown> {
  const base = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? { ...(metadata as Record<string, unknown>) }
    : {}
  if (!entries.length) {
    delete base[VOICE_BUFFER_KEY]
    return base
  }
  base[VOICE_BUFFER_KEY] = {
    version: VOICE_BUFFER_VERSION,
    entries: entries.map((entry) => ({
      id: entry.id, role: entry.role, text: entry.text,
      ...(entry.at ? { at: entry.at } : {}),
      ...(entry.anchor ? { anchor: entry.anchor } : {}),
    })),
  }
  return base
}

export function boundedVoiceBufferEntries(entries: VoiceBufferEntry[], budget = 32000): VoiceBufferEntry[] {
  const kept: VoiceBufferEntry[] = []
  let used = 0
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]!
    const size = JSON.stringify({ role: entry.role, text: entry.text }).length
    if (used + size > budget && kept.length) break
    kept.push(entry)
    used += size
  }
  return kept.reverse()
}
