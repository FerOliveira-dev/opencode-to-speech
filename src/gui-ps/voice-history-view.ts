// @ts-nocheck
import { ui, errorMessage, type Runtime } from "./core"
import { latestVoiceAnchor, sessionVoiceArchive } from "./session-voice-history"

// Intent: inspect a saved spoken exchange without leaving the programming chat.
// Domain: turn, transcript, microphone, reply, task result, session.
// Palette: native text-base/text-muted, bg-base, surface-hover, border-weak;
// the host owns dark/light mode. No competing voice accent or dashboard card.
// Signature: one expandable spoken transcript attached to its assistant turn.
// Defaults rejected: separate panel, duplicate footers, chat-bubble imitation.
// Depth: quiet border only; native typography; 4-point spacing grid.
export function installVoiceHistory(rt: Runtime) {
  const S = rt.S
  const states = new Map<string, any>()
  let disposed = false
  let slot: any
  const keyFor = (server: string, id: string) => JSON.stringify([server, id])
  const changed = () => { if (!disposed) { slot?.Refresh?.(); rt.refresh() } }

  function location(sessionID: string) {
    const routed = S.Sessions.Routed()
    if (routed?.id === sessionID) return { server: routed.serverId || "local", directory: routed.directory }
    const tab = S.Tabs.List().find(item => item.sessionId === sessionID)
    return tab ? { server: tab.server || "local", directory: tab.directory } : null
  }

  function stateFor(server: string, id: string) {
    const key = keyFor(server, id)
    if (!states.has(key)) states.set(key, {
      server, id, loaded: false, loading: false, dirty: false,
      entries: [], anchorMessageID: "", expanded: false, visible: 50, error: "",
      partial: "",
      partialBaseline: 0,
    })
    return states.get(key)
  }

  async function load(state: any, directory?: string) {
    if (disposed) return
    if (state.loading) { state.dirty = true; return }
    state.loading = true
    state.error = ""
    try {
      const prefix = state.server === "local" ? "local:" : ""
      const response = await S.Server.RequestAsync("GET", `${prefix}/api/session/${S.Server.EncodeUri(state.id)}`, undefined, {
        timeout: 15, ...(directory ? { directory } : {}),
        ...(state.server !== "local" ? { server: state.server } : {}),
      })
      if (!response?.ok || !response.json?.data) throw new Error("Não foi possível carregar a conversa por voz.")
      if (disposed) return
      const archive = sessionVoiceArchive(response.json.data.metadata)
      if (state.partial && archive.entries.slice(state.partialBaseline)
        .some(entry => entry.role === "user" && entry.text === state.partial)) state.partial = ""
      state.entries = archive.entries
      state.anchorMessageID = archive.anchorMessageID || state.anchorMessageID || latestVoiceAnchor(S, state.id)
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
    if (disposed) return
    const info = location(sessionID)
    void load(stateFor(server, sessionID), info?.server === server ? info.directory : undefined)
  }

  function setPartial(server: string, sessionID: string, text: string) {
    if (disposed) return
    const state = stateFor(server, sessionID)
    if (state.partial === text) return
    if (!state.partial && text) state.partialBaseline = state.entries.length
    // Live speech never forces the transcript open; it stays pinned in
    // whatever disclosure state the user left it in.
    state.partial = text
    changed()
  }

  slot = rt.ctx.AddSlot({
    id: "voice-conversation-history", at: "session.message.footer", order: 30,
    render(view: any, props: any) {
      if (disposed || !props?.sessionId || !props?.messageId) return null
      const info = location(props.sessionId)
      if (!info) return null
      const state = stateFor(info.server, props.sessionId)
      if (!state.loaded && !state.loading) void load(state, info.directory)
      // Keep the visible transcript at the conversation's trailing assistant
      // turn. The saved anchor is only a fallback while Timeline is unavailable.
      const anchor = latestVoiceAnchor(S, props.sessionId) || state.anchorMessageID
      if (!anchor || anchor !== props.messageId) return null
      if (state.loaded && !state.entries.length && !state.error && !state.partial) return null
      return view.Memo(`voice-history-${keyFor(info.server, props.sessionId)}`, `${rt.sig.Version()}`, () => {
        const count = state.entries.length
        const summary = state.partial ? "Transcrevendo…" : state.error ? "Falha ao carregar" : state.loading && !state.loaded
          ? "Carregando" : `${count} ${count === 1 ? "registro" : "registros"}`
        const children = [
          ui.row({
            key: "voice-history-toggle", role: "button", focusable: true,
            label: `${state.expanded ? "Recolher" : "Expandir"} conversa por voz, ${summary}`,
            w: "full", gap: 8, pad: 4, radius: 4, align: "center",
            hover: "surface-hover", press: "surface-press",
            onPress: () => { state.expanded = !state.expanded; changed() },
          }, [
            ui.icon(state.expanded ? "outline-chevron-down" : "outline-chevron-right", { size: 14, color: "text-muted" }),
            ui.text("Conversa por voz", { size: 13, weight: 500, color: "text-base" }),
            ui.text(summary, { size: 12, color: "text-muted" }),
          ]),
        ]
        if (state.expanded) {
          if (state.error) {
            children.push(ui.text(state.error, { size: 13, wrap: true, color: "text-muted" }))
            children.push(ui.button({
              key: "voice-history-retry", label: "Tentar novamente", variant: "ghost", size: "small",
              onPress: () => refresh(info.server, props.sessionId),
            }))
          } else if (!count && !state.partial) {
            children.push(ui.text("Carregando conversa por voz…", { size: 13, color: "text-muted" }))
          } else {
            const rows = []
            if (count > state.visible) rows.push(ui.button({
              key: "voice-history-older", label: `Mostrar anteriores (${count - state.visible})`,
              variant: "ghost", size: "small",
              onPress: () => { state.visible += 50; changed() },
            }))
            for (let index = Math.max(0, count - state.visible); index < count; index++) {
              const entry = state.entries[index]
              rows.push(ui.col({ key: `voice-history-entry-${entry.id || index}`, w: "full", gap: 4 }, [
                ui.text(entry.role === "user" ? "Você" : entry.role === "voice" ? "Resposta" : "Resultado da tarefa", {
                  size: 12, weight: 500, color: "text-muted",
                }),
                ui.text(entry.text, { size: 14, lineHeight: 20, color: "text-base", wrap: true }),
              ]))
            }
            if (state.partial) rows.push(ui.col({ key: "voice-history-live-user", w: "full", gap: 4 }, [
              ui.row({ gap: 8, align: "center" }, [
                ui.text("Você", { size: 12, weight: 500, color: "text-muted" }),
                ui.text("Transcrevendo…", { size: 12, color: "text-faint" }),
              ]),
              ui.text(state.partial, { size: 14, lineHeight: 20, color: "text-base", wrap: true }),
            ]))
            children.push(ui.col({
              key: "voice-history-transcript", w: "full", h: 320, scrollY: true, stickBottom: true,
              gap: 16, pad: 12, border: "border-weak", radius: 4,
            }, rows))
          }
        }
        return ui.col({ key: "voice-history-block", w: "full", gap: 8 }, children)
      })
    },
  })

  const connection = S.Sessions.Changed?.Connect?.((session: any) => {
    if (!session?.id) return
    const info = location(session.id)
    if (info && states.has(keyFor(info.server, session.id))) refresh(info.server, session.id)
  })
  return {
    refresh,
    setPartial,
    dispose() {
      disposed = true
      connection?.Disconnect?.()
      slot?.Withdraw?.()
      states.clear()
    },
  }
}
