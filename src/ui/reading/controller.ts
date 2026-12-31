// @ts-nocheck
// Reading queue and automatic read-aloud, wired to the host's session events.

import { createAutoRead } from "../../reading/auto-read.ts"
import { createSpeechQueue } from "../../reading/queue.ts"
import { errorMessage, type Runtime } from "../runtime.ts"
import { isServerRemote, onServerEvents } from "../remote.ts"
import type { Player } from "./player.ts"

export interface ReadingSource {
  messageID: string
  turnID?: string
  partID?: string
  sessionKey?: string
}

export function matchesReadingTurn(entry: Reading, sessionKey: string, messageID: string): boolean {
  return !!entry.source && entry.source.sessionKey === sessionKey &&
    (entry.source.messageID === messageID || entry.source.turnID === messageID)
}

export interface Reading {
  id: string
  source: ReadingSource & { sessionKey: string }
  automatic: boolean
  text?: string | AsyncIterable<string>
  cancel?: () => void
  load?: () => Promise<string>
}

export interface ReadingState {
  active?: Reading
  waiting: readonly Reading[]
}

export interface Readings {
  state: ReadingState
  enqueue(entry: Reading): boolean
  cancelWhere(matches: (entry: Reading) => boolean): void
  clear(): void
  hold(held: boolean): void
  autoCancel(): void
  dispose(): void
}

export function createReadings(rt: Runtime, player: Player): Readings {
  const S = rt.S
  const state: ReadingState = { active: undefined, waiting: [] }
  let paused = false
  let disposed = false
  const resolving = new Set<Reading>()
  const retry = new Set<Reading>()

  const queue = createSpeechQueue<Reading>({
    async run(entry, signal) {
      if (entry.automatic && !(rt.settings.enabled && rt.settings.tts.autoSpeak)) return
      const text = entry.text ?? (entry.load ? await entry.load() : "")
      signal.throwIfAborted()
      if (entry.automatic && !(rt.settings.enabled && rt.settings.tts.autoSpeak)) return
      if (!text) return
      await player.play(text, entry.source)
    },
    stop: () => player.stop(),
    changed: (active, waiting) => {
      state.active = active || undefined
      state.waiting = waiting
      rt.refresh()
    },
    error: (error) => {
      if (!disposed) rt.toastError(errorMessage(error))
    },
  })

  function enqueue(entry: Reading): boolean {
    if (disposed) return false
    const accepted = queue.enqueue(entry)
    if (accepted) void resolveTurn(entry)
    return accepted
  }

  async function resolveTurn(entry: Reading): Promise<void> {
    const key = entry.source.sessionKey
    const separator = key.lastIndexOf("|")
    if (separator < 0 || entry.source.turnID) return
    if (resolving.has(entry)) {
      retry.add(entry)
      return
    }
    resolving.add(entry)
    try {
      const result = await rt.rpc("assistantTurn", {
        threadID: key.slice(separator + 1), replyID: entry.source.messageID,
      }, { server: key.slice(0, separator), timeout: 15 })
      if (disposed || !result?.replyID) return
      if (state.active !== entry && !state.waiting.includes(entry)) return
      // Streaming text can precede persistence of the assistant message.
      // Never permanently cache that fallback as the grouped footer's id.
      if (result.resolved === false ||
          (result.resolved !== true && result.replyID === entry.source.messageID)) return
      entry.source.turnID = result.replyID
      rt.refresh()
    } catch {
      // Keep exact-message matching if an older server lacks the turn lookup.
    } finally {
      resolving.delete(entry)
      const again = retry.delete(entry)
      if (again && !disposed && (state.active === entry || state.waiting.includes(entry))) {
        void resolveTurn(entry)
      }
    }
  }

  function resolvePendingTurns(): void {
    if (disposed) return
    if (state.active) void resolveTurn(state.active)
    for (const entry of state.waiting) void resolveTurn(entry)
  }

  function cancelWhere(matches: (entry: Reading) => boolean): void {
    queue.cancelWhere(matches)
  }

  function clear(): void {
    queue.clear()
  }

  function hold(held: boolean): void {
    paused = held
    queue.setPaused(held)
  }

  function dispose(): void {
    disposed = true
    for (const connection of connections) {
      try {
        connection.Disconnect()
      } catch {
        // already disconnected
      }
    }
    connections.length = 0
    autoRead.dispose()
    queue.dispose()
    player.stop()
  }

  const sessions = () => {
    const seen = new Set<string>()
    const list: any[] = []
    for (const tab of S.Tabs.List()) {
      if (!tab.sessionId) continue
      const serverID = tab.server || "local"
      // Sessions on another machine have no reachable server half: never
      // track them for automatic reading.
      if (isServerRemote(S, serverID)) continue
      const key = `${serverID}|${tab.sessionId}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ key, id: tab.sessionId, serverID })
    }
    return list
  }

  const autoRead = createAutoRead({
    sessions,
    enabled: () => rt.settings.enabled && rt.settings.tts.autoSpeak,
    enqueue: (session: any, text: any) => {
      const partID = `${text.assistantMessageID}:text:${text.ordinal}`
      return enqueue({
        id: `${session.key}|${partID}`,
        source: { sessionKey: session.key, messageID: text.assistantMessageID, partID },
        automatic: true,
        text: text.blocks ?? text.text,
        cancel: () => {
          try {
            if (text.blocks && text.blocks.return) void text.blocks.return()
          } catch {
            // ignore
          }
        },
      })
    },
    onError: () => rt.toastError(rt.i18n.t("errors.enqueueReply")),
    cancel: (session: any, text: any) => {
      cancelWhere(
        (entry) =>
          entry.automatic &&
          entry.source.sessionKey === session.key &&
          entry.source.messageID === text.assistantMessageID,
      )
    },
  })

  const connections: any[] = []
  const listen = (signal: any, callback: (...args: any[]) => void) => {
    try {
      if (signal && typeof signal.Connect === "function") connections.push(signal.Connect(callback))
    } catch {
      // optional host signal
    }
  }
  // A plugin loaded from a remote server may only subscribe to its own
  // server's events; onServerEvents narrows the scope when the wildcard is
  // rejected instead of failing the whole window setup.
  const textConnection = onServerEvents(S, "session.text.", (event: any) => {
    if (disposed || !event || !event.data) return
    const serverID = event.serverId || "local"
    try {
      if (event.type === "session.text.started") autoRead.textStarted(serverID, event.data)
      else if (event.type === "session.text.delta") autoRead.textDelta(serverID, event.data)
      else if (event.type === "session.text.ended") autoRead.textEnded(serverID, event.data)
      // Later text/session updates can resolve a lookup that ran before the
      // message was stored. Coalesce concurrent updates instead of losing them.
      resolvePendingTurns()
    } catch (error) {
      rt.toastError(errorMessage(error))
    }
  })
  if (textConnection) connections.push(textConnection)

  const executionConnection = onServerEvents(S, "session.execution.", (event: any) => {
    if (disposed || !event || !event.data) return
    if (event.type !== "session.execution.interrupted" && event.type !== "session.execution.failed") return
    autoRead.sessionStopped(event.serverId || "local", event.data.sessionID)
  })
  if (executionConnection) connections.push(executionConnection)

  listen(S.Tabs.Changed, () => {
    if (disposed) return
    autoRead.prune()
    const open = new Set(sessions().map((session: any) => session.key))
    cancelWhere((entry) => entry.automatic && !open.has(entry.source.sessionKey))
    rt.refresh()
  })
  listen(S.Sessions?.Changed, resolvePendingTurns)

  return {
    state,
    enqueue,
    cancelWhere,
    clear,
    hold,
    autoCancel: () => autoRead.cancel(),
    dispose,
  }
}
