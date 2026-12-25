// @ts-nocheck
// Window half of OpenCode to Speech on the OpenCode Desktop plugin runtime.
// Keeps the original plugin's features: dictation in the composer, read-aloud,
// auto read-aloud, per-message reading, settings page and commands.

import { plugin, ui, createRuntime, errorMessage } from "./core"
import { createDictationController } from "./dictation/controller"
import { installDictationEnter } from "./dictation-enter"
import { createPlayer } from "./player"
import { createReadings, matchesReadingTurn } from "./reading"
import { installReadingShortcut } from "./reading-controls"
import { shortcutIconButton } from "./shortcut-tooltip"
import { installComposerControls } from "./composer-controls"
import { createConversationController } from "./conversation"
import { createConversationBackend } from "./conversation-backend"
import { createLiveSoundPlayer } from "./live-sound"
import { createSettingsPage } from "./settings-view"
import { installVoiceDraft } from "./voice-draft-view"

module.exports = plugin.defineWindow((ctx) => {
  const S = ctx.services
  const rt = createRuntime(ctx)
  const dictate = createDictationController(rt)
  const player = createPlayer(rt)
  const liveSound = createLiveSoundPlayer(rt)
  const conversation = createConversationController(rt, { sounds: liveSound })
  const voiceDraft = installVoiceDraft(rt)
  const conversationLocked = () => conversation.active() || conversation.busy()
  rt.conversationLocked = conversationLocked
  const readings = createReadings(rt, player, { blocked: conversationLocked })
  let conversationNemotron: any = null
  conversation.setBackend(createConversationBackend(rt, conversation, {
    historyUpdated: voiceDraft.refresh,
    transcriptUpdated: voiceDraft.setPartial,
    beforeStart: async () => {
      try { readings.autoCancel() } catch { /* read-aloud not active */ }
      try { readings.clear() } catch { /* read-aloud not active */ }
      try { player.stop() } catch { /* player not active */ }
      await dictate.suspendForConversation()
    },
    runtimeInput: async () => {
      conversationNemotron = await dictate.acquireNemotron()
      return { nemotron: conversationNemotron }
    },
    afterStop: () => {
      conversationNemotron = null
      dictate.releaseConversation()
      try { rt.refreshComposer?.(true) } catch { /* composer not mounted */ }
    },
  }))
  const settingsPage = createSettingsPage(ctx, rt)
  installDictationEnter(rt, dictate, conversationLocked)

  rt.hold = (held: boolean) => {
    readings.hold(held)
    player.hold(held)
  }
  rt.afterSettings = (previous, next) => {
    if (!next.enabled) {
      void conversation.stop()
      dictate.syncSettings()
      readings.autoCancel()
      readings.clear()
      player.stop()
      return
    }
    const onlyVolumeChanged = previous.tts.volume !== next.tts.volume
      && JSON.stringify({ ...previous, tts: { ...previous.tts, volume: next.tts.volume } }) === JSON.stringify(next)
    if (conversationLocked() && onlyVolumeChanged) {
      conversation.setVolume(next.tts.volume)
      return
    }
    if ((conversation.active() || conversation.busy()) && JSON.stringify(previous) !== JSON.stringify(next)) {
      // The resident engine and worker arguments belong to the settings that
      // started the conversation; stop cleanly before reconfiguring them.
      void conversation.stop().then(() => dictate.syncSettings())
      return
    }
    dictate.syncSettings()
    if (!previous.tts.autoSpeak && next.tts.autoSpeak) return
    if (!next.tts.autoSpeak) {
      readings.autoCancel()
      readings.cancelWhere((entry: any) => entry.automatic)
    }
  }

  task.spawn(() => rt.loadSettings())

  installComposerControls(rt, dictate, {
    player, readings,
    readLast: () => { void readLast() },
    canReadLast: () => !!S.Sessions.Routed()?.id,
  }, conversation)

  const connections: any[] = []
  const listen = (signal: any, callback: (...args: any[]) => void) => {
    try {
      if (signal && typeof signal.Connect === "function") connections.push(signal.Connect(callback))
    } catch {
      // optional host signal
    }
  }
  listen(S.Composer.TextChanged, () => rt.refresh())
  listen(S.Composer.FocusChanged, () => rt.refresh())
  listen(S.Composer.PickerChanged, () => rt.refresh())
  listen(S.Tabs.Changed, () => rt.refresh())
  listen(S.Sessions.RoutedChanged, () => rt.refresh())
  listen(S.Sessions.Changed, () => rt.refresh())

  const t = (key: string) => {
    try {
      return S.I18n.T(key)
    } catch {
      return key
    }
  }

  async function toggleAutoSpeak() {
    const current = rt.settings
    const autoSpeak = !current.tts.autoSpeak
    await rt.patch({ tts: { ...current.tts, autoSpeak } })
    if (rt.settings.tts.autoSpeak === autoSpeak) {
      try {
        S.Toast.Success(autoSpeak ? "Leitura automática ligada" : "Leitura automática desligada")
      } catch {
        // toast unavailable
      }
    }
  }

  ctx.AddCommand({
    id: "dictate",
    title: "Ditar mensagem",
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled && !conversationLocked(),
    run: () => {
      if (conversationLocked()) return
      void dictate.toggle(false)
    },
  })

  ctx.AddCommand({
    id: "dictate-and-send",
    title: "Ditar e enviar mensagem",
    group: "Voice",
    section: "prompt",
    bind: "mod+shift+u",
    editable: true,
    enabled: () => {
      if (!rt.settings.enabled || conversationLocked()) return false
      const routed = S.Sessions.Routed()
      if (routed && routed.id) return true
      return S.Tabs.List().some((tab: any) => tab.active && tab.kind === "draft")
    },
    run: () => {
      if (conversationLocked()) return
      void dictate.toggle(true)
    },
  })

  ctx.AddCommand({
    id: "conversation",
    title: "Iniciar ou encerrar conversa por voz",
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => {
      void conversation.toggle()
    },
  })

  ctx.AddCommand({
    id: "pause-resume",
    title: "Pausar ou retomar leitura",
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled && !conversationLocked(),
    run: () => {
      if (!conversationLocked()) player.togglePause()
    },
  })

  ctx.AddCommand({
    id: "toggle-autospeak",
    title: "Ligar ou desligar leitura automática",
    group: "Voice",
    section: "prompt",
    bind: rt.settings.tts.autoSpeakShortcut || "ctrl+alt+w",
    editable: true,
    enabled: () => rt.settings.enabled && !conversationLocked(),
    run: () => {
      if (!conversationLocked()) void toggleAutoSpeak()
    },
  })

  function sessionInfo(sessionId: string): { serverID: string; key: string; id: string; directory?: string } | null {
    const routed = S.Sessions.Routed()
    if (routed && routed.id === sessionId) {
      const serverID = routed.serverId || "local"
      return { serverID, key: `${serverID}|${routed.id}`, id: routed.id, directory: routed.directory }
    }
    const tab = S.Tabs.List().find((item: any) => item.sessionId === sessionId)
    const serverID = (tab && tab.server) || "local"
    return { serverID, key: `${serverID}|${sessionId}`, id: sessionId, directory: tab && tab.directory }
  }

  function readingMatches(sessionKey: string, messageId: string) {
    return (entry: any) => matchesReadingTurn(entry, sessionKey, messageId)
  }

  function timelineText(sessionId: string, messageId: string): string | undefined {
    try {
      const turns = S.Timeline.Turns(sessionId) || []
      for (const turn of turns) {
        if (turn.messageId === messageId && turn.role === "assistant" && typeof turn.text === "string" && turn.text.trim()) {
          return turn.text
        }
      }
    } catch {
      // Timeline is optional; fall back to the server RPC.
    }
    return undefined
  }

  function toggleMessageReading(sessionId: string, messageId: string, text?: string) {
    if (!rt.settings.enabled || conversationLocked()) return
    const info = sessionInfo(sessionId)
    if (!info) return
    const matches = readingMatches(info.key, messageId)
    const active = readings.state.active
    if ((active && matches(active)) || readings.state.waiting.some(matches)) {
      readings.cancelWhere(matches)
      return
    }
    try {
      const entry: any = {
        id: `${info.key}|${messageId}|full`,
        source: { sessionKey: info.key, messageID: messageId },
        automatic: false,
      }
      const plain = typeof text === "string" ? text.trim() : ""
      const fromTimeline = plain ? undefined : timelineText(sessionId, messageId)
      if (plain) entry.text = text
      else if (fromTimeline) entry.text = fromTimeline
      else {
        entry.load = async () => {
          const found = await rt.rpc("assistantText", { sessionID: sessionId, partID: `${messageId}:text:0` }, { timeout: 30 })
          if (!found || !found.text) throw new Error("A resposta selecionada não está disponível para leitura.")
          return found.text
        }
      }
      readings.enqueue(entry)
    } catch (error) {
      rt.toastError(errorMessage(error))
    }
  }

  async function readLast() {
    if (conversationLocked()) return
    const routed = S.Sessions.Routed()
    if (!routed || !routed.id) return
    try {
      const found = await rt.rpc("lastAssistantText", { sessionID: routed.id }, { timeout: 30 })
      const serverID = routed.serverId || "local"
      const key = `${serverID}|${routed.id}`
      readings.enqueue({
        id: `${key}|${found.messageID}|full`,
        source: { sessionKey: key, messageID: found.messageID },
        automatic: false,
        text: found.text,
      })
    } catch {
      try {
        S.Toast.Error("No assistant reply to read yet")
      } catch {
        // toast unavailable
      }
    }
  }

  installReadingShortcut(rt, player, readings, () => { void readLast() }, "Ouvir última resposta ou parar leitura")

  ctx.AddSlot({
    id: "auto-read-header",
    at: "session.header",
    order: 20,
    render(view: any) {
      return view.Memo("voice-header", `${rt.sig.Version()}`, () => {
        const on = rt.settings.tts.autoSpeak
        const label = on ? "Desligar leitura automática" : "Ligar leitura automática"
        return shortcutIconButton({
          key: "voice-autospeak",
          icon: "icon-wave-audio",
          label,
          help: label,
          disabled: !rt.settings.enabled || conversationLocked(),
          variant: on ? "ghost" : "ghost-muted",
          size: "small",
          keybind: `${ctx.id}.toggle-autospeak`,
          onPress: () => {
            if (!conversationLocked()) void toggleAutoSpeak()
          },
        }, S.Commands.Keybind(`${ctx.id}.toggle-autospeak`) ?? rt.settings.tts.autoSpeakShortcut, () => rt.refresh())
      })
    },
  })

  ctx.AddSlot({
    id: "message-read",
    at: "session.message.footer",
    order: 10,
    render(view: any, props: any) {
      const messageId = props && props.messageId
      const sessionId = props && props.sessionId
      if (!messageId || !sessionId) return null
      return view.Memo(`voice-message-${messageId}`, `${rt.sig.Version()}|${rt.settings.enabled}|${conversation.state.phase}`, () => {
        if (!rt.settings.enabled || conversationLocked()) return null
        const info = sessionInfo(sessionId)
        if (!info) return null
        const matches = readingMatches(info.key, messageId)
        const active = readings.state.active
        const playing = !!(active && matches(active))
        const queued = readings.state.waiting.some(matches)
        const loading = playing && player.state.phase !== "speaking" && player.state.phase !== "paused"
        const label = playing
          ? loading
            ? "Cancelar preparação da leitura"
            : "Parar leitura"
          : queued
            ? "Na fila de leitura. Clique para cancelar"
            : "Ouvir esta resposta"
        const icon = playing ? (loading ? "queued" : "stop") : queued ? "queued" : "speaker"
        return ui.row({ key: "voice-message-row", align: "center", justify: "start" }, [
          ui.iconButton({
            key: "voice-message-button",
            icon,
            label,
            help: label,
            pressed: playing || queued,
            variant: "ghost-muted",
            size: "small",
            onPress: () => toggleMessageReading(sessionId, messageId),
          }),
        ])
      })
    },
  })

  ctx.AddMenuItem({
    menu: "session.message",
    id: "read-aloud",
    title: "Ouvir esta resposta",
    order: 60,
    icon: "speaker",
    when: (_id: string, context: any) => !!context && context.role === "assistant" && !!context.text && !!context.text.trim(),
    enabled: (_id: string, context: any) => rt.settings.enabled && !conversationLocked() && !!context && !!context.role && context.role === "assistant" && !!context.text && !!context.text.trim(),
    run: (_id: string, context: any) => {
      if (!context || conversationLocked()) return
      const sessionId = context.sessionId || (S.Sessions.Routed() && S.Sessions.Routed().id) || ""
      if (!sessionId) return
      toggleMessageReading(sessionId, context.messageId || _id, context.text)
    },
  })

  ctx.AddSettingsPage({
    id: "voice",
    title: t("settings.title"),
    description: t("settings.description"),
    icon: "icon-wave-audio",
    render: (view: any) => settingsPage.render(view),
  })

  if (ctx.Disposing && typeof ctx.Disposing.Connect === "function") {
    ctx.Disposing.Connect(() => {
      voiceDraft.dispose()
      for (const connection of connections) {
        try {
          connection.Disconnect()
        } catch {
          // already disconnected
        }
      }
      connections.length = 0
      try {
        settingsPage.dispose()
      } catch {
        // ignore
      }
      try {
        readings.dispose()
      } catch {
        // ignore
      }
      try {
        dictate.dispose()
      } catch {
        // ignore
      }
      try {
        player.dispose()
      } catch {
        // ignore
      }
      try {
        conversation.dispose()
      } catch {
        // ignore
      }
    })
  }
})
