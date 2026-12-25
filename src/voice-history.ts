// Legacy plugin archive, read in full when migrating into session metadata.
export interface VoiceHistoryEntry {
  role: string
  text: string
}

interface Storage {
  get(key: string): Promise<unknown>
  set(key: string, value: never): Promise<unknown>
}

export function createVoiceHistoryStore(storage: Storage) {
  const queues = new Map<string, Promise<unknown>>()
  function key(server: string, sessionID: string) {
    return `voice-history:${JSON.stringify([server, sessionID])}`
  }
  return {
    async load(server: string, sessionID: string): Promise<VoiceHistoryEntry[]> {
      const prefix = key(server, sessionID)
      await queues.get(prefix)
      const count = Number(await storage.get(`${prefix}:count`)) || 0
      const entries: VoiceHistoryEntry[] = []
      for (let i = 0; i < count; i++) {
        const entry = await storage.get(`${prefix}:${i}`) as VoiceHistoryEntry | undefined
        if (entry && typeof entry.text === "string" && typeof entry.role === "string") {
          entries.push({ role: entry.role, text: entry.text })
        }
      }
      return entries
    },
    append(server: string, sessionID: string, entry: VoiceHistoryEntry): Promise<unknown> {
      if (!sessionID || !["user", "voice", "agent"].includes(entry.role) || !entry.text.trim()) {
        return Promise.reject(new Error("Registro de conversa inválido."))
      }
      const prefix = key(server, sessionID)
      const pending = (queues.get(prefix) ?? Promise.resolve()).catch(() => {}).then(async () => {
        const count = Number(await storage.get(`${prefix}:count`)) || 0
        await storage.set(`${prefix}:${count}`, { ...entry, at: new Date().toISOString() } as never)
        await storage.set(`${prefix}:count`, (count + 1) as never)
      })
      queues.set(prefix, pending)
      void pending.finally(() => {
        if (queues.get(prefix) === pending) queues.delete(prefix)
      }).catch(() => {})
      return pending
    },
  }
}
