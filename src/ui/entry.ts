// @ts-nocheck
// Window half of OpenCode to Speech on the OpenCode Desktop plugin runtime.
// Keeps the original plugin's features: dictation in the composer, read-aloud,
// auto read-aloud, per-message reading, settings page and commands.

import { plugin, ui, createRuntime, errorMessage } from "./runtime.ts"
import { createDictationController } from "./dictation/controller.ts"
import { installDictationEnter } from "./dictation/enter.ts"
import { createPlayer } from "./reading/player.ts"
import { createReadings, matchesReadingTurn } from "./reading/controller.ts"
import { installReadingShortcut } from "./reading/controls.ts"
import { shortcutIconButton } from "./shortcut-tooltip.ts"
import { installComposerControls } from "./composer-controls.ts"
import { createSettingsPage } from "./settings/page.ts"
import { resolveI18n, hostLocale, localeTag } from "./i18n.ts"
import { isRemoteSession, isServerRemote } from "./remote.ts"

module.exports = plugin.defineWindow((ctx) => {
  const S = ctx.services
  const rt = createRuntime(ctx)
  const dictate = createDictationController(rt)
  const player = createPlayer(rt)
  const readings = createReadings(rt, player)
  const settingsPage = createSettingsPage(ctx, rt)
  installDictationEnter(rt, dictate)

  rt.hold = (held: boolean) => {
    readings.hold(held)
    player.hold(held)
  }
  rt.afterSettings = (previous, next) => {
    dictate.syncSettings()
    if (!next.enabled) {
      readings.autoCancel()
      readings.clear()
      player.stop()
      return
    }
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
    canReadLast: () => !isRemoteSession(S) && !!S.Sessions.Routed()?.id,
  })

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

  const t = (key: string, values?: Record<string, string | number>) => rt.i18n.t(key, values)
  const lateDispose: Array<() => void> = []
  rt.disposeLocale = () => {
    rt.disposeLocale()
    settingsPage.dispose()
    for (const dispose of lateDispose.splice(0)) {
      try { dispose() } catch { /* Already closed. */ }
    }
  }

  async function toggleAutoSpeak() {
    if (!rt.settings.enabled) return
    const current = rt.settings
    const autoSpeak = !current.tts.autoSpeak
    await rt.patch({ tts: { ...current.tts, autoSpeak } })
    if (rt.settings.tts.autoSpeak === autoSpeak) {
      try {
        S.Toast.Success(t(autoSpeak ? "reading.autoSpeakOn" : "reading.autoSpeakOff"))
      } catch {
        // toast unavailable
      }
    }
  }

  ctx.AddCommand({
    id: "dictate",
    get title() { return t("command.dictate") },
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled && !isRemoteSession(S),
    run: () => {
      void dictate.toggle(false)
    },
  })

  ctx.AddCommand({
    id: "dictate-and-send",
    get title() { return t("command.dictate-and-send") },
    group: "Voice",
    section: "prompt",
    bind: "mod+shift+u",
    editable: true,
    enabled: () => {
      if (!rt.settings.enabled || isRemoteSession(S)) return false
      const routed = S.Sessions.Routed()
      if (routed && routed.id) return true
      return S.Tabs.List().some((tab: any) => tab.active && tab.kind === "draft")
    },
    run: () => {
      void dictate.toggle(true)
    },
  })

  ctx.AddCommand({
    id: "pause-resume",
    get title() { return t("command.pause-resume") },
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => player.togglePause(),
  })

  ctx.AddCommand({
    id: "toggle-autospeak",
    get title() { return t("command.toggle-autospeak") },
    group: "Voice",
    section: "prompt",
    bind: rt.settings.tts.autoSpeakShortcut || "ctrl+alt+w",
    editable: true,
    enabled: () => rt.settings.enabled && !isRemoteSession(S),
    run: () => {
      void toggleAutoSpeak()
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
    if (!rt.settings.enabled) return
    const info = sessionInfo(sessionId)
    if (!info) return
    // Messages of a session on another machine have no reachable server half.
    if (isServerRemote(S, info.serverID)) return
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
          // Target the message's own session server, not the window's tab.
          const found = await rt.rpc("assistantText", { threadID: sessionId, segmentID: `${messageId}:text:0` }, { timeout: 30, server: info.serverID })
          if (!found || !found.content) throw new Error(t("errors.replyUnavailable"))
          return found.content
        }
      }
      readings.enqueue(entry)
    } catch (error) {
      rt.toastError(errorMessage(error))
    }
  }

  async function readLast() {
    if (!rt.settings.enabled) return
    if (isRemoteSession(S)) return
    const routed = S.Sessions.Routed()
    if (!routed || !routed.id) return
    try {
      const found = await rt.rpc("latestAssistantReply", { threadID: routed.id }, { timeout: 30, server: routed.serverId || "local" })
      if (!rt.settings.enabled) return
      const serverID = routed.serverId || "local"
      const key = `${serverID}|${routed.id}`
      readings.enqueue({
        id: `${key}|${found.replyID}|full`,
        source: { sessionKey: key, messageID: found.replyID },
        automatic: false,
        text: found.replyText,
      })
    } catch {
      try {
        S.Toast.Error(t("messages.noReply"))
      } catch {
        // toast unavailable
      }
    }
  }

  installReadingShortcut(rt, player, readings, () => { void readLast() })

  ctx.AddSlot({
    id: "auto-read-header",
    at: "session.header",
    order: 20,
    render(view: any) {
      return view.Memo("voice-header", `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}`, () => {
        if (!rt.settings.enabled) return null
        const on = rt.settings.tts.autoSpeak
        const remote = isRemoteSession(S)
        const label = remote ? t("errors.remoteSession") : t(on ? "reading.disableAuto" : "reading.enableAuto")
        return shortcutIconButton({
          key: "voice-autospeak",
          icon: "wave-audio",
          label,
          help: label,
          disabled: !rt.settings.enabled || remote,
          variant: on ? "ghost" : "ghost-muted",
          size: "small",
          keybind: `${ctx.id}.toggle-autospeak`,
          onPress: () => {
            void toggleAutoSpeak()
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
      return view.Memo(`voice-message-${messageId}`, `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}`, () => {
        if (!rt.settings.enabled) return null
        const info = sessionInfo(sessionId)
        if (!info) return null
        // No speaker button on messages whose session runs on another machine.
        if (isServerRemote(S, info.serverID)) return null
        const matches = readingMatches(info.key, messageId)
        const active = readings.state.active
        const playing = !!(active && matches(active))
        const queued = readings.state.waiting.some(matches)
        const loading = playing && player.state.phase !== "speaking" && player.state.phase !== "paused"
        const label = t(playing ? (loading ? "reading.cancelPreparing" : "reading.stop")
          : queued ? "reading.queued" : "reading.thisReply")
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
    get title() { return t("reading.thisReply") },
    order: 60,
    icon: "speaker",
    when: (_id: string, context: any) => rt.settings.enabled && !!context && context.role === "assistant" && !!context.text && !!context.text.trim(),
    enabled: (_id: string, context: any) => rt.settings.enabled && !!context && !!context.text && !!context.text.trim(),
    run: (_id: string, context: any) => {
      if (!context) return
      const sessionId = context.sessionId || (S.Sessions.Routed() && S.Sessions.Routed().id) || ""
      if (!sessionId) return
      toggleMessageReading(sessionId, context.messageId || _id, context.text)
    },
  })

  // The host captures the settings page label when the contribution is
  // registered; re-register it whenever the interface language changes so the
  // sidebar entry follows the language like everything drawn does.
  const settingsSpec = {
    id: "voice",
    get title() { return t("settings.title") },
    get description() { return t("settings.description") },
    icon: "wave-audio",
    render: (view: any) => settingsPage.render(view),
  }
  let settingsContribution: (() => void) | undefined
  const withdrawSettingsPage = () => {
    try { settingsContribution?.() } catch { /* Already gone. */ }
    settingsContribution = undefined
  }
  const registerSettingsPage = () => {
    withdrawSettingsPage()
    try { settingsContribution = ctx.AddSettingsPage(settingsSpec) } catch { settingsContribution = undefined }
  }
  registerSettingsPage()
  const I18nService = resolveI18n(ctx, S)
  let lastTag = localeTag(hostLocale(I18nService))
  try {
    if (typeof I18nService?.Changed?.Connect === "function") {
      const connection = I18nService.Changed.Connect(() => {
        const tag = localeTag(hostLocale(I18nService))
        if (tag === lastTag) return
        lastTag = tag
        registerSettingsPage()
      })
      lateDispose.push(() => { try { connection?.Disconnect() } catch { /* Already closed. */ } })
    }
  } catch { /* Optional service. */ }
  lateDispose.push(withdrawSettingsPage)

  if (ctx.Disposing && typeof ctx.Disposing.Connect === "function") {
    ctx.Disposing.Connect(() => {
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
    })
  }
})
