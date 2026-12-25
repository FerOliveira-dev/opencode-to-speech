export interface VoiceEntry {
  role: string
  text: string
  id?: string
  at?: string
}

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

// Metadata never enters the inbox and never starts or steers the session agent.
export function createSessionVoiceHistory(S: any, url: string, opts: any, getAnchor?: () => string) {
  let sequence = 0
  let pending: Promise<unknown> = Promise.resolve()
  async function read() {
    const response = await S.Server.RequestAsync("GET", url, undefined, opts)
    if (!response?.ok || !response.json?.data) throw new Error("Não foi possível ler o histórico de voz da sessão.")
    const metadata = response.json.data.metadata || {}
    return { metadata, ...sessionVoiceArchive(metadata) }
  }
  async function write(metadata: any, entries: VoiceEntry[]) {
    const response = await S.Server.RequestAsync("PATCH", url, {
      metadata: { ...metadata, [KEY]: {
        ...metadata[KEY], version: 1, entries,
        anchorMessageID: sessionVoiceArchive(metadata).anchorMessageID || getAnchor?.() || "",
      } },
    }, opts)
    if (!response?.ok) throw new Error("Não foi possível salvar a conversa por voz na sessão.")
  }
  return {
    async load(legacy: () => Promise<VoiceEntry[]>) {
      await pending
      const state = await read()
      if (state.exists) {
        if (!state.anchorMessageID && getAnchor?.()) await write(state.metadata, state.entries)
        return state.entries
      }
      const entries = (await legacy()).filter(valid)
      await write(state.metadata, entries)
      return entries
    },
    append(role: string, text: string) {
      if (!valid({ role, text }) || !text.trim()) return Promise.resolve()
      const entry = { role, text, id: `voice_${S.System.RandomId()}_${++sequence}`, at: new Date().toISOString() }
      const operation = pending.catch(() => {}).then(async () => {
        const state = await read()
        await write(state.metadata, [...state.entries, entry])
      })
      pending = operation
      return operation
    },
  }
}

// Keep the full archive, but bound each prompt. Prefer recent dialogue and
// retrieve older matching exchanges with their neighbours, never a 12-item FIFO.
export function selectVoiceHistory(history: VoiceEntry[], query = "", budget = 32000) {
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
