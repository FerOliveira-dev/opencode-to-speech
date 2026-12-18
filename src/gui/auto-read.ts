import { speechBlocks } from "../speech/blocks"
import { SpeechFeed } from "./speech-feed"
import type { Context } from "@opencode/plugin/gui"

interface Session {
  key: string
  id: string
  serverID: string
}

export interface CompletedText {
  sessionID: string
  assistantMessageID: string
  ordinal: number
  text: string
  blocks?: SpeechFeed
}

type TextIdentity = Omit<CompletedText, "text" | "blocks">
interface TextDelta extends TextIdentity { delta: string }

interface AutoReadOptions {
  sessions: () => readonly Session[]
  enabled: () => boolean
  enqueue: (session: Session, text: CompletedText) => boolean
  onError: (error: unknown) => void
  cancel?: (session: Session, text: TextIdentity) => void
  /** True when the session is a subagent spawned by another session; its replies are never read aloud. */
  subagent?: (serverID: string, sessionID: string) => boolean
}

export function createAutoRead(options: AutoReadOptions) {
  const seen = new Set<string>()
  // Session IDs recorded from session.created events as children of another
  // session (`ServerRef.key` layout: `${server id}\n${session id}`). A bounded
  // set, like `seen`: an evicted marker only matters if that subagent keeps
  // generating text long after its creation event was forgotten.
  const SUBAGENT_MARKS = 2000
  const subagents = new Set<string>()
  const markSubagent = (serverID: string, sessionID: string): void => {
    if (!serverID || !sessionID) return
    const key = `${serverID}\n${sessionID}`
    if (subagents.has(key)) return
    subagents.add(key)
    if (subagents.size > SUBAGENT_MARKS) subagents.delete(subagents.values().next().value!)
  }
  const live = new Map<string, { identity: TextIdentity; pending: string; emitted: string; feed: SpeechFeed; queued: boolean }>()
  let disposed = false
  const keyOf = (serverID: string, text: TextIdentity): string => `${serverID}|${text.sessionID}|${text.assistantMessageID}:text:${text.ordinal}`
  const remember = (key: string): void => {
    seen.add(key)
    if (seen.size > 2000) seen.delete(seen.values().next().value!)
  }
  const cancel = (): void => {
    for (const [key, state] of live) { void state.feed.return(); remember(key) }
    live.clear()
  }
  // Single readability gate: subagent sessions resolve to no session here, so
  // started/delta/ended events for them are dropped instead of queued.
  const sessionFor = (serverID: string, text: TextIdentity) => {
    if (subagents.has(`${serverID}\n${text.sessionID}`) || options.subagent?.(serverID, text.sessionID)) return undefined
    return options.sessions().find((item) => item.serverID === serverID && item.id === text.sessionID)
  }
  function flush(serverID: string, key: string, final: boolean): void {
    const state = live.get(key)!
    const session = sessionFor(serverID, state.identity)
    if (!session || !options.enabled() || state.feed.cancelled) {
      void state.feed.return(); live.delete(key); remember(key); return
    }
    const { blocks, rest } = speechBlocks(state.pending, final)
    if (!blocks.length) return
    if (!state.queued) {
      state.queued = options.enqueue(session, { ...state.identity, text: "", blocks: state.feed })
      if (!state.queued) { void state.feed.return(); live.delete(key); remember(key); return }
    }
    for (const block of blocks) state.feed.push(block)
    state.emitted += blocks.join("")
    state.pending = rest
  }
  return {
    cancel,
    markSubagent,
    sessionStopped(serverID: string, sessionID: string): void {
      for (const [key, state] of live) {
        if (!key.startsWith(`${serverID}|${sessionID}|`)) continue
        const session = sessionFor(serverID, state.identity)
        if (session) options.cancel?.(session, state.identity)
        void state.feed.return()
        live.delete(key)
        remember(key)
      }
    },
    prune(): void {
      for (const [key, state] of live) {
        if (options.sessions().some((session) => key.startsWith(`${session.serverID}|${session.id}|`))) continue
        void state.feed.return(); live.delete(key); remember(key)
      }
    },
    dispose() { disposed = true; cancel() },
    textStarted(serverID: string, text: TextIdentity): void {
      const key = keyOf(serverID, text)
      if (disposed || seen.has(key) || live.has(key)) return
      if (!options.enabled() || !sessionFor(serverID, text)) { remember(key); return }
      live.set(key, { identity: text, pending: "", emitted: "", feed: new SpeechFeed(), queued: false })
    },
    textDelta(serverID: string, text: TextDelta): void {
      const key = keyOf(serverID, text)
      // A late subscription may miss the prefix. In that case wait for the
      // authoritative ended event instead of speaking only a suffix.
      const state = live.get(key)
      if (disposed || !state) return
      state.pending += text.delta
      try { flush(serverID, key, false) } catch (error) { state.feed.fail(error); live.delete(key); remember(key); options.onError(error) }
    },
    textEnded(serverID: string, text: CompletedText): void {
      const key = keyOf(serverID, text)
      if (disposed || seen.has(key)) return
      const state = live.get(key)
      if (state) {
        try {
          if (!text.text.startsWith(state.emitted)) throw new Error("O texto já enviado à leitura foi alterado durante a geração. A leitura foi interrompida para não repetir conteúdo.")
          state.pending = text.text.slice(state.emitted.length)
          flush(serverID, key, true)
          state.feed.close()
          live.delete(key)
          remember(key)
        } catch (error) { state.feed.fail(error); live.delete(key); remember(key); options.onError(error) }
        return
      }
      if (!options.enabled() || !text.text.trim()) return
      const session = sessionFor(serverID, text)
      if (!session) return
      try {
        options.enqueue(session, text)
        remember(key)
      } catch (error) { options.onError(error) }
    },
  }
}

type CompletionData = Pick<ReturnType<Context["sessions"]["list"]>[number]["server"]["data"], "on">

export function subscribeAutoRead(data: CompletionData, serverID: string, autoRead: ReturnType<typeof createAutoRead>): () => void {
  const remove = [
    // session.created carries the parent of every new session, so child
    // sessions are recognized as subagents before any of their text arrives.
    data.on("session.created", (event) => { if (event.data.parentID) autoRead.markSubagent(serverID, event.data.sessionID) }),
    data.on("session.text.started", (event) => autoRead.textStarted(serverID, event.data)),
    data.on("session.text.delta", (event) => autoRead.textDelta(serverID, event.data)),
    data.on("session.text.ended", (event) => autoRead.textEnded(serverID, event.data)),
    data.on("session.execution.interrupted", (event) => autoRead.sessionStopped(serverID, event.data.sessionID)),
    data.on("session.execution.failed", (event) => autoRead.sessionStopped(serverID, event.data.sessionID)),
  ]
  return () => remove.forEach((cleanup) => cleanup())
}

export function subscribeOpenServers(
  sessions: readonly { server: { id: string; data: CompletionData } }[],
  autoRead: ReturnType<typeof createAutoRead>,
  onCleanup: (remove: () => void) => void,
): void {
  const servers = new Map(sessions.map(({ server }) => [server.id, server.data]))
  for (const [id, data] of servers) {
    onCleanup(subscribeAutoRead(data, id, autoRead))
  }
}
