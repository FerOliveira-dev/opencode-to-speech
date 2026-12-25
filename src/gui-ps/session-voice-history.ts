import {
  metadataWithVoiceBuffer,
  parseVoiceBufferMetadata,
  parseVoiceInboxItem,
  parseVoiceTimelineMessage,
  voiceConversationRole,
  type VoiceBufferEntry,
} from "../conversation-timeline.ts"

export interface VoiceEntry {
  role: string
  text: string
  id?: string
  at?: number
  anchor?: string
}

// Spoken turns recorded before the session has any assistant reply belong to
// the first assistant turn that appears later.
export const FIRST_VOICE_ANCHOR = "__first_assistant__"

const KEY = "opencodeToSpeechVoice"
const valid = (value: any): value is VoiceEntry =>
  value && ["user", "voice", "agent"].includes(value.role) && typeof value.text === "string"

export function sessionVoiceArchive(metadata: any) {
  const stored = metadata?.[KEY]
  if (stored !== undefined && (stored?.version !== 1 || !Array.isArray(stored.entries))) {
    throw new Error("O histórico de voz desta sessão tem um formato desconhecido.")
  }
  return {
    exists: stored !== undefined,
    anchorMessageID: typeof stored?.anchorMessageID === "string" ? stored.anchorMessageID : "",
    entries: (stored?.entries || []).filter(valid) as VoiceEntry[],
  }
}

export function latestVoiceAnchor(S: any, sessionID: string): string {
  try {
    const turns = S.Timeline.Turns(sessionID) || []
    return [...turns].reverse().find(turn => turn.role === "assistant")?.messageId || ""
  } catch { return "" }
}

function uniqueEntries(entries: VoiceEntry[]): VoiceEntry[] {
  const seen = new Set<string>()
  const kept: VoiceEntry[] = []
  for (const entry of entries) {
    const key = entry.id ? `id:${entry.id}` : `text:${entry.role}\u0000${entry.text}`
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(entry)
  }
  return kept
}

function legacyEntryID(sessionID: string, index: number): string {
  const clean = sessionID.replace(/[^A-Za-z0-9_]/g, "_")
  return `msg_voice_${clean}_${index}`
}

// Live voice utterances go to a transient session metadata buffer so the
// timeline does not render every spoken turn as a separate pending notice.
// The server prompt hook flushes the buffer into synthetic timeline messages
// before the next model execution; the voice module restores its own history
// from durable transcript, pending inbox items, and the live buffer.
export function createSessionVoiceHistory(
  S: any,
  url: string,
  opts: any,
  sessionID: string,
  legacy?: () => Promise<VoiceEntry[]>,
) {
  let sequence = 0
  let pending: Promise<unknown> = Promise.resolve()

  const nextID = () => `msg_voice_${S.System.RandomId()}_${++sequence}`

  async function readSession(): Promise<any> {
    const response = await S.Server.RequestAsync("GET", url, undefined, opts)
    if (!response?.ok || !response.json?.data) {
      throw new Error("Não foi possível ler a conversa por voz da sessão.")
    }
    return response.json.data
  }

  async function writeMetadata(metadata: unknown, entries: VoiceBufferEntry[], stripLegacy = false) {
    const base = metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? { ...(metadata as Record<string, unknown>) }
      : {}
    if (stripLegacy) delete base[KEY]
    const response = await S.Server.RequestAsync("PATCH", url, {
      metadata: metadataWithVoiceBuffer(base, entries),
    }, opts)
    if (!response?.ok) {
      throw new Error("Não foi possível registrar a fala da conversa por voz na sessão.")
    }
  }

  async function readDurable(): Promise<VoiceEntry[]> {
    const response = await S.Server.RequestAsync("GET", `${url}/context`, undefined, opts)
    if (!response?.ok || !Array.isArray(response.json?.data)) {
      throw new Error("Não foi possível ler a conversa por voz da sessão.")
    }
    return response.json.data.flatMap((message: any) => {
      const entry = parseVoiceTimelineMessage(message)
      return entry ? [entry] : []
    })
  }

  async function readPending(): Promise<VoiceEntry[]> {
    const response = await S.Server.RequestAsync("GET", `${url}/inbox`, undefined, opts)
    if (!response?.ok || !Array.isArray(response.json?.data)) return []
    return response.json.data.flatMap((item: any) => {
      const entry = parseVoiceInboxItem(item)
      return entry ? [entry] : []
    })
  }

  async function readLegacy(metadata: any): Promise<VoiceEntry[]> {
    const entries = sessionVoiceArchive(metadata).entries
    if (entries.length) return entries
    if (!legacy) return []
    try { return await legacy() } catch { return [] }
  }

  async function migrateLegacy(metadata: any, entries: VoiceEntry[]): Promise<VoiceBufferEntry[]> {
    const migrated: VoiceBufferEntry[] = []
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index]
      const role = voiceConversationRole(entry?.role)
      const text = typeof entry?.text === "string" ? entry.text : ""
      if (!role || !text.trim()) continue
      const rawAt = (entry as any).at
      const at = typeof rawAt === "number" ? rawAt : typeof rawAt === "string" ? Date.parse(rawAt) : NaN
      migrated.push({
        id: legacyEntryID(sessionID, index), role, text,
        ...(Number.isFinite(at) && at > 0 ? { at } : {}),
      })
    }
    if (migrated.length) await writeMetadata(metadata, migrated, true)
    return migrated
  }

  return {
    async load() {
      await pending.catch(() => {})
      const [durable, pendingItems, info] = await Promise.all([
        readDurable(),
        readPending(),
        readSession(),
      ])
      const metadata = info?.metadata
      let entries: VoiceEntry[] = uniqueEntries([
        ...durable,
        ...pendingItems,
        ...parseVoiceBufferMetadata(metadata),
      ])
      if (entries.length) return entries
      const legacyEntries = await readLegacy(metadata)
      if (!legacyEntries.length) return []
      entries = await migrateLegacy(metadata, legacyEntries)
      return entries
    },
    append(role: string, text: string, anchor?: string) {
      const value = voiceConversationRole(role)
      if (!value || !text?.trim()) return Promise.resolve()
      const id = nextID()
      const at = Date.now()
      const messageAnchor = typeof anchor === "string" && anchor ? anchor : undefined
      const operation = pending.catch(() => {}).then(async () => {
        const info = await readSession()
        const metadata = info?.metadata
        const entries = parseVoiceBufferMetadata(metadata)
        if (!entries.some((entry) => entry.id === id)) {
          entries.push({ id, role: value, text, at, ...(messageAnchor ? { anchor: messageAnchor } : {}) })
        }
        await writeMetadata(metadata, entries)
      })
      pending = operation
      return operation
    },
  }
}

// Keep the full archive, but bound each prompt. Prefer recent dialogue and
// retrieve older matching exchanges with their neighbours, never a 12-item FIFO.
export function selectVoiceHistory(history: VoiceEntry[], query = "", budget = 1800) {
  const selected = new Map<number, VoiceEntry>()
  let used = 0
  const add = (index: number, limit = budget) => {
    if (index < 0 || index >= history.length || selected.has(index)) return
    const entry = history[index]!
    const size = JSON.stringify({ role: entry.role, text: entry.text }).length
    if (used + size > limit) return
    selected.set(index, { role: entry.role, text: entry.text })
    used += size
  }
  // Reserve most of the budget for chronological continuity.
  for (let i = history.length - 1; i >= 0; i--) add(i, budget * 0.7)
  const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  const words = [...new Set(normalize(query).match(/[\p{L}\p{N}]{4,}/gu) || [])]
  const matches = history.map((entry, index) => ({
    index, score: words.reduce((score, word) => score + Number(normalize(entry.text).includes(word)), 0),
  })).filter(item => item.score).sort((a, b) => b.score - a.score || b.index - a.index)
  for (const { index } of matches) { add(index); add(index - 1); add(index + 1) }
  add(0)
  add(1)
  for (let i = history.length - 1; i >= 0; i--) add(i)
  return {
    entries: [...selected].sort(([a], [b]) => a - b).map(([, entry]) => entry),
    totalEntries: history.length,
    omittedEntries: history.length - selected.size,
  }
}
