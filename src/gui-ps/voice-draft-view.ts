import { ui, errorMessage, type Runtime } from "./core"
import { latestVoiceAnchor, FIRST_VOICE_ANCHOR } from "./session-voice-history"
import { parseVoiceBufferMetadata } from "../conversation-timeline.ts"

// Voice turns live in session metadata and are delivered to the model by the
// server context hook. Show each spoken conversation as a collapsed disclosure
// attached to the assistant turn it followed, so later conversations never pull
// older voice history down the timeline. The streaming partial stays visible.
export function installVoiceDraft(rt: Runtime) {
  const S = rt.S
  const states = new Map<string, any>()
  let disposed = false
  let slot: any
  let emptySlot: any
  let metadataConnection: any = null
  const keyFor = (server: string, id: string) => JSON.stringify([server, id])
  const changed = () => { if (!disposed) { slot?.Refresh?.(); emptySlot?.Refresh?.(); rt.refresh() } }

  function location(sessionID: string) {
    const routed = S.Sessions.Routed()
    if (routed?.id === sessionID) return { server: routed.serverId || "local", directory: routed.directory }
    const tab = S.Tabs.List().find((item: any) => item.sessionId === sessionID)
    return tab ? { server: tab.server || "local", directory: tab.directory } : null
  }

  function stateFor(server: string, id: string) {
    const key = keyFor(server, id)
    if (!states.has(key)) states.set(key, {
      server, id, loaded: false, loading: false, dirty: false,
      entries: [], anchors: {}, expanded: {}, error: "", partial: "", partialAt: 0,
    })
    return states.get(key)
  }

  function stateForSession(sessionID: string) {
    for (const state of states.values()) if (state.id === sessionID) return state
    const info = location(sessionID)
    return info ? stateFor(info.server, sessionID) : null
  }

  async function load(state: any, directory?: string) {
    if (disposed) return
    if (state.loading) { state.dirty = true; return }
    state.loading = true
    state.error = ""
    try {
      const prefix = state.server === "local" || !state.server ? "local:" : ""
      const response = await S.Server.RequestAsync("GET", `${prefix}/api/session/${S.Server.EncodeUri(state.id)}`, undefined, {
        timeout: 15, ...(directory ? { directory } : {}),
        ...(state.server !== "local" ? { server: state.server } : {}),
      })
      if (!response?.ok || !response.json?.data) throw new Error("Não foi possível carregar a conversa por voz.")
      if (disposed) return
      state.entries = parseVoiceBufferMetadata(response.json.data.metadata)
    } catch (error) {
      if (!disposed) state.error = errorMessage(error)
    } finally {
      state.loaded = true
      state.loading = false
      changed()
      if (state.dirty && !disposed) { state.dirty = false; void load(state, directory) }
    }
  }

  function refresh(server: string, sessionID: string) {
    if (disposed || !sessionID) return
    const info = location(sessionID)
    void load(stateFor(server || "local", sessionID), info?.server === (server || "local") ? info.directory : undefined)
  }

  function assistantBefore(turns: any[], at: number) {
    if (!(at > 0)) return ""
    const before = [...turns].reverse().find((turn: any) =>
      turn?.role === "assistant" && turn.messageId && Number(turn.timestamp) > 0 && Number(turn.timestamp) <= at)
    return before?.messageId || ""
  }

  function entryAnchor(state: any, turns: any[], entry: any, fallback: string) {
    const cacheKey = entry.id || `${entry.role}\u0000${entry.text}\u0000${entry.at || 0}`
    const cached = state.anchors[cacheKey]
    if (cached) return cached
    if (entry.anchor === FIRST_VOICE_ANCHOR) {
      const first = turns.find((turn: any) =>
        turn?.role === "assistant" && turn.messageId && Number(turn.timestamp) > 0)
        || turns.find((turn: any) => turn?.role === "assistant" && turn.messageId)
      if (first?.messageId) state.anchors[cacheKey] = first.messageId
      return first?.messageId || ""
    }
    if (typeof entry.anchor === "string" && entry.anchor) return entry.anchor
    if (entry.at > 0) {
      // Never fall back to the latest turn for timestamped utterances: Rune
      // only loads a window of Timeline.Turns, so an older utterance with no
      // earlier loaded assistant turn was being pulled down to the latest turn
      // every time the window changed. Leave it unresolved until its own turn
      // is loaded instead.
      const anchor = assistantBefore(turns, entry.at)
      if (anchor) state.anchors[cacheKey] = anchor
      return anchor
    }
    // Legacy archive entries have no timestamp; keep them at the trailing turn.
    return fallback
  }

  function groupFor(state: any, sessionID: string, messageId: string) {
    let turns: any[] = []
    try { turns = S.Timeline.Turns(sessionID) || [] } catch { /* Timeline is optional */ }
    const fallback = latestVoiceAnchor(S, sessionID)
    const entries = state.entries.filter((entry: any) =>
      entryAnchor(state, turns, entry, fallback) === messageId)
    const partialAnchor = state.partial
      ? (assistantBefore(turns, state.partialAt || 0) || fallback)
      : ""
    return { entries, partial: partialAnchor === messageId ? state.partial : "" }
  }

  function setPartial(server: string, sessionID: string, text: string) {
    if (disposed || !sessionID) return
    const value = typeof text === "string" ? text.trim() : ""
    const state = stateFor(server || "local", sessionID)
    if (state.partial === value) return
    state.partial = value
    state.partialAt = value ? Date.now() : 0
    changed()
  }

  function renderGroup(view: any, state: any, group: any, messageId: string, memoKey: string) {
    const count = group.entries.length
    const partial = group.partial
    if (!count && !partial && !state.error) return null
    const expanded = !!state.expanded[messageId]
    return view.Memo(memoKey, `${rt.sig.Version()}|${partial}|${count}|${expanded}|${state.error}`, () => {
      const children: any[] = []
      if (count || state.error) {
        const summary = state.error ? "Falha ao carregar"
          : state.loading && !state.loaded ? "Carregando"
            : `${count} ${count === 1 ? "fala" : "falas"}`
        children.push(ui.row({
          key: "voice-buffer-toggle", role: "button", focusable: true,
          label: `${expanded ? "Recolher" : "Expandir"} conversa por voz, ${summary}`,
          w: "full", gap: 8, pad: 4, radius: 4, align: "center",
          hover: "surface-hover", press: "surface-press",
          onPress: () => { state.expanded[messageId] = !expanded; changed() },
        }, [
          ui.icon(expanded ? "outline-chevron-down" : "outline-chevron-right", { size: 14, color: "text-muted" }),
          ui.text("Conversa por voz", { size: 13, weight: 500, color: "text-base" }),
          ui.text(summary, { size: 12, color: "text-muted" }),
        ]))
        if (expanded) {
          if (state.error) {
            children.push(ui.text(state.error, { key: "voice-buffer-error", size: 13, wrap: true, color: "text-muted" }))
          } else {
            for (let index = 0; index < count; index++) {
              const entry = group.entries[index]
              children.push(ui.col({ key: `voice-buffer-entry-${entry.id || index}`, w: "full", gap: 4 }, [
                ui.text(entry.role === "user" ? "Você" : "Resposta", { size: 12, weight: 500, color: "text-muted" }),
                ui.text(entry.text, { size: 14, lineHeight: 20, color: "text-base", wrap: true }),
              ]))
            }
          }
        }
      }
      if (partial) {
        children.push(ui.col({ key: "voice-draft-block", w: "full", gap: 4 }, [
          ui.row({ key: "voice-draft-header", gap: 8, align: "center" }, [
            ui.text("Você", { size: 12, weight: 500, color: "text-muted" }),
            ui.text("Transcrevendo…", { size: 12, color: "text-faint" }),
          ]),
          ui.text(partial, { key: "voice-draft-text", size: 14, lineHeight: 20, color: "text-base", wrap: true }),
        ]))
      }
      return ui.col({ key: "voice-draft-container", w: "full", gap: 8 }, children)
    })
  }

  slot = rt.ctx.AddSlot({
    id: "voice-conversation-draft", at: "session.message.footer", order: 30,
    render(view: any, props: any) {
      if (disposed || !props?.sessionId || !props?.messageId) return null
      const info = location(props.sessionId)
      if (!info) return null
      const state = stateFor(info.server, props.sessionId)
      if (!state.loaded && !state.loading) void load(state, info.directory)
      const group = groupFor(state, props.sessionId, props.messageId)
      return renderGroup(view, state, group, props.messageId, `voice-draft-${keyFor(state.server, state.id)}-${props.messageId}`)
    },
  })

  // A new session has no assistant turn to host the disclosure yet. Keep the
  // spoken conversation visible above the composer until the first reply arrives.
  emptySlot = rt.ctx.AddSlot({
    id: "voice-conversation-empty", at: "composer.before", order: 10,
    render(view: any) {
      if (disposed) return null
      const routed = S.Sessions.Routed()
      if (!routed?.id) return null
      const sessionID = String(routed.id)
      let turns: any[] = []
      try { turns = S.Timeline.Turns(sessionID) || [] } catch { /* Timeline is optional */ }
      if (turns.some((turn: any) => turn?.role === "assistant" && turn.messageId)) return null
      const info = location(sessionID)
      if (!info) return null
      const state = stateFor(info.server, sessionID)
      if (!state.loaded && !state.loading) void load(state, info.directory)
      const group = groupFor(state, sessionID, "")
      return renderGroup(view, state, group, "", `voice-empty-${keyFor(state.server, state.id)}`)
    },
  })

  let timelineConnection: any = null
  try {
    if (S.Timeline?.Changed?.Connect) timelineConnection = S.Timeline.Changed.Connect(() => changed())
  } catch {
    // Optional host signal.
  }
  const connection = S.Sessions.Changed?.Connect?.((session: any) => {
    if (!session?.id || disposed) return
    if (stateForSession(session.id)?.loaded) {
      const info = location(session.id)
      if (info) refresh(info.server, session.id)
    }
  })
  try {
    const signal = S.Server.OnEvent?.("session.metadata.", { server: "*" })
    if (signal?.Connect) {
      metadataConnection = signal.Connect((event: any) => {
        const sessionID = event?.data?.sessionID
        if (!sessionID || disposed) return
        const state = stateForSession(sessionID)
        const info = location(sessionID)
        if (state && info) refresh(state.server, sessionID)
      })
    }
  } catch {
    // Optional event stream.
  }

  return {
    refresh,
    setPartial,
    dispose() {
      disposed = true
      try { slot?.Withdraw?.() } catch { /* already gone */ }
      try { emptySlot?.Withdraw?.() } catch { /* already gone */ }
      try { connection?.Disconnect?.() } catch { /* already gone */ }
      try { metadataConnection?.Disconnect?.() } catch { /* already gone */ }
      try { timelineConnection?.Disconnect?.() } catch { /* already gone */ }
      states.clear()
    },
  }
}
