// @ts-nocheck
import type { Runtime } from "../runtime.ts"
import { chatTarget, createChatText } from "./chat-text.ts"
import { playDictationCue } from "./sounds.ts"

// No capture, model or transcription state belongs to message delivery.
export function createDelivery(rt: Runtime) {
  const S = rt.S
  const chat = createChatText(S)
  const apiPrefix = (server: string) => server === "local" || !server ? "local:" : ""
  function composerModel() {
    try {
      const model = S.Composer.Model()
      return model ? { providerID: model.providerId || model.providerID,
        modelID: model.modelId || model.modelID, ...(model.variant ? { variant: model.variant } : {}) } : null
    } catch { return null }
  }
  async function request(url: string, payload: any, opts: any, message: string) {
    const response = await S.Server.RequestAsync("POST", url, payload, opts)
    if (!response?.ok) throw new Error(response?.error || response?.text || message)
    return response
  }
  async function deliver(pending: any) {
    if (chatTarget(S) !== pending.target) throw new Error(pending.submit
      ? "A transcrição está salva. Volte à conversa original para enviar junto com o texto do chat."
      : "A transcrição está salva. Volte à conversa original para inserir o texto.")
    const text = pending.transcript || ""
    if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a gravação.")
    if (!pending.submit && !S.Composer.Active()) throw new Error("Campo de mensagem indisponível. O áudio foi mantido.")
    if (!pending.inserted) { chat.insert(text); pending.inserted = true }
    if (!pending.submit) {
      playDictationCue(rt, "kept")
      return
    }
    const routed = S.Sessions.Routed()
    let outbound = text
    try { const current = String(S.Composer.Text() || ""); if (current.trim()) outbound = current } catch { /* Keep recognized text. */ }
    const tab = !routed?.id ? S.Tabs.List().find((item: any) => item.active && item.kind === "draft") : null
    const server = routed?.id ? routed.serverId || "local" : tab?.server || "local"
    const directory = routed?.id ? routed.directory : tab?.directory || S.Composer.Directory()
    const opts = { timeout: 30, ...(directory ? { directory } : {}), ...(server !== "local" ? { server } : {}) }
    const model = composerModel()
    let id = routed?.id || pending.draftSessionId
    if (!id) {
      const created = await request(`${apiPrefix(server)}/api/session`, {
        title: text.slice(0, 80), ...(directory ? { location: { directory } } : {}),
        ...(model ? { model: { id: model.modelID, providerID: model.providerID, ...(model.variant ? { variant: model.variant } : {}) } } : {}),
      }, opts, "Não foi possível criar a sessão")
      id = created.json?.data?.id
      if (!id) throw new Error("Não foi possível criar a sessão")
      pending.draftSessionId = String(id)
    }
    await request(`${apiPrefix(server)}/api/session/${S.Server.EncodeUri(id)}/prompt`, {
      id: `msg_${S.System.RandomId()}`, text: outbound, delivery: "queue", metadata: model ? { model } : {},
    }, opts, "Não foi possível enviar a mensagem")
    playDictationCue(rt, "sent")
    if (!routed?.id) {
      if (tab?.id && tab.kind === "draft") S.Tabs.Close(tab.id)
      S.Tabs.Open({ sessionId: id, server })
    }
    try {
      if ((!routed?.id || chatTarget(S) === pending.target) && String(S.Composer.Text() || "") === outbound) S.Composer.SetText("")
    } catch { /* Do not overwrite a newer chat text. */ }
  }
  return {
    deliver,
    sendTranscript: (transcript: string, target: string) => deliver({ transcript, target, submit: true, inserted: true }),
  }
}
