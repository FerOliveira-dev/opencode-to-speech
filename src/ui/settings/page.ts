// @ts-nocheck
// Voice settings page on the host's native settings controls.
// The plugin has exactly two local engines: Nemotron (streaming dictation) and
// Libra TTS (read-aloud). No providers, API keys or engine selectors.

import { LIBRA_VOICES, LIBRA_LANGUAGES, LIBRA_STYLE_OPTIONS, NEMOTRON_LANGUAGE_OPTIONS } from "../../settings/schema.ts"
import { ui, errorMessage, base64ToBytes, type Runtime } from "../runtime.ts"
import { createModelInstallControls } from "./model-install.ts"
import { isRemoteSession } from "../remote.ts"

// Size the control to its label, rather than reserving a fixed column that
// squeezes descriptions into narrow lines. The settings row keeps it right-aligned.
function settingsSelect(props: any) {
  const { w, ...selectProps } = props
  return ui.row({ key: `${props.key}-align`, maxW: w, shrink: true, align: "center", justify: "end" }, [
    ui.select(selectProps),
  ])
}

interface Field {
  editor: any
  sync: (value: string, force?: boolean) => void
}

export function createSettingsPage(ctx: any, rt: Runtime) {
  const S = rt.S
  const language = (key: string, values?: Record<string, string | number>) => rt.i18n.t(key, values)
  const fields = new Map<string, Field>()
  const modelInstalls = createModelInstallControls(rt, language)
  const state: any = {
    voices: [] as { id: string; label: string; gender: string; language: string }[],
    loading: false,
    playingSample: false,
    micLevel: 0,
    micActive: false,
    micError: "",
    loadToken: 0,
    micCapture: null as any,
    micLevelAt: 0,
    gpus: [] as { index: number; name: string; memoryMb?: number }[],
  }

  function addField(key: string, initial: string, onInput: (value: string) => void): Field {
    const editor = ctx.CreateEditor(initial)
    let applying = false
    editor.Changed.Connect((text: string) => {
      if (applying) return
      onInput(text)
    })
    const field: Field = {
      editor,
      sync(value: string, force = false) {
        if (applying) return
        if (!force && editor.Focused()) return
        if (editor.Text() === value) return
        applying = true
        try {
          editor.SetText(value)
        } finally {
          applying = false
        }
      },
    }
    fields.set(key, field)
    return field
  }

  const settings = () => rt.settings
  const s = () => settings().stt
  const t = () => settings().tts

  const patchStt = (patch: any) =>
    void rt.patch({ stt: { ...s(), ...patch } })
  const patchTts = (patch: any) =>
    void rt.patch({ tts: { ...t(), ...patch } })

  addField("libraSeed", "0", (value) => {
    if (/^\d+$/.test(value) && Number(value) <= 2147483647) patchTts({ libraSeed: Number(value) })
  })
  addField("libraSampleText", "", (value) => patchTts({ libraSampleText: value.slice(0, 2000) }))

  function ttsLanguageLabel(value: string) {
    if (value === "auto") return language("options.auto")
    return language(`libraLanguages.${value}`)
  }

  function fieldNode(key: string, value: string, props: any = {}) {
    const field = fields.get(key)!
    field.sync(value, !!props.force)
    const { force: _force, ...rest } = props
    return ui.field({
      key: `field-${key}`,
      editor: field.editor,
      w: "full",
      shrink: true,
      minW: 0,
      ...rest,
    })
  }

  // Keeps the active value selectable even when the host did not list it.
  function optionListWithFallback(base: readonly { value: string; label: string }[], current: string) {
    const options = [...base]
    if (!current) return options
    const available = new Set(options.map((option) => option.value))
    if (!available.has(current)) options.unshift({ value: current, label: current })
    return options
  }

  function gpuOptions(current: number | null | undefined) {
    const value = current == null ? "" : String(current)
    const options = [
      { value: "", label: language("options.autoGpu") },
      ...state.gpus.map((gpu: any) => ({
        value: String(gpu.index),
        label: `${gpu.index} · ${gpu.name}`,
      })),
    ]
    if (value && !options.some((option) => option.value === value)) {
      options.push({ value, label: language("options.unavailableGpu", { index: value }) })
    }
    return { options, value }
  }

  const gpuValue = (event: any): number | null => event.value === "" ? null : Number(event.value)

  async function refreshLists() {
    const token = ++state.loadToken
    state.loading = true
    rt.refresh()
    const rpc = (method: string, input: any, fallback: any) =>
      typeof rt.rpc === "function" ? rt.rpc(method, input).catch(() => fallback) : Promise.resolve(fallback)
    try {
      const [voiceResult, gpuResult] = await Promise.all([
        rpc("listLibraVoices", {}, { presets: [] }),
        rpc("listGpus", {}, { gpus: [] }),
      ])
      if (token !== state.loadToken) return
      state.voices = (voiceResult && voiceResult.presets) || []
      state.gpus = (gpuResult && gpuResult.gpus) || []
    } finally {
      if (token === state.loadToken) {
        state.loading = false
        rt.refresh()
      }
    }
  }

  task.spawn(refreshLists)

  async function playSample() {
    if (state.playingSample) return
    state.playingSample = true
    rt.refresh()
    try {
      const result = await rt.rpc("synthesizeReply", { content: t().libraSampleText }, { timeout: 120 })
      const bytes = await base64ToBytes(result.audioData)
      await S.Audio.PlayBytesAsync(bytes, result.mediaType || "audio/wav", {
        volume: Math.max(0, Math.min(1, (t().volume ?? 100) / 100)),
      })
    } catch (error) {
      rt.toastError(language("errors.tts", { error: errorMessage(error) }))
    } finally {
      state.playingSample = false
      rt.refresh()
    }
  }

  async function toggleMicTest() {
    if (state.micActive) {
      stopMicTest()
      return
    }
    state.micError = ""
    try {
      const handle = await S.Audio.StartCaptureAsync({ format: "wav", sampleRate: 16000, channels: 1, maxSeconds: 600 })
      if (!handle) throw new Error(language("errors.microphoneUnavailable"))
      state.micCapture = handle
      state.micActive = true
      try {
        handle.Level.Connect((level: any) => {
          if (!state.micActive) return
          const value = typeof level === "number" ? level : Array.isArray(level) ? Number(level[0]) || 0 : 0
          state.micLevel = value
          const now = Date.now()
          if (now - state.micLevelAt >= 80) {
            state.micLevelAt = now
            rt.refresh()
          }
        })
      } catch {
        // level meter is cosmetic
      }
      rt.refresh()
    } catch (error) {
      state.micError = errorMessage(error)
      rt.refresh()
    }
  }

  function stopMicTest() {
    state.micActive = false
    state.micLevel = 0
    const capture = state.micCapture
    state.micCapture = null
    try {
      if (capture) capture.Cancel()
    } catch {
      // already stopped
    }
    rt.refresh()
  }

  function dispose() {
    modelInstalls.dispose()
    stopMicTest()
  }

  function render(view: any) {
    const micWidth = Math.max(0, Math.min(100, Math.round(state.micLevel * 400)))
    const editorsKey = Array.from(fields.values())
      .map((field) => field.editor.Version())
      .join(",")
    return view.Memo("voice-settings", `${rt.sig.Version()}|${rt.i18n.locale()}|${editorsKey}|${state.loading}|${state.playingSample}|${state.micActive}|${micWidth}|${state.micError}|${modelInstalls.key()}|${state.voices.length}|${state.gpus.length}`, () => {
      const current = settings()
      const stt = s()
      const tts = t()

      const row = (id: string, title: string, description: string | undefined, control?: any) =>
        ui.settingsRow({ key: `row-${id}`, id, title, ...(description ? { description } : {}) }, control)
      const textRow = (id: string, title: string, description: string, control: any) =>
        ui.col({ key: `row-${id}`, w: "full", py: 20, gap: 8 }, [
          ui.col({ key: `heading-${id}`, w: "full", gap: 4 }, [
            ui.text(title, { key: `title-${id}`, size: 13, weight: 530, lineHeight: 16, tracking: -0.04, color: "text-base", wrap: true }),
            ui.text(description, { key: `description-${id}`, size: 13, weight: 440, lineHeight: 18, tracking: -0.04, color: "text-weak", wrap: true }),
          ]),
          control,
        ])

      const rowsEnabled = [
        row(
          "enabled",
          language("settings.enabled.title"),
          language("settings.enabled.description"),
          ui.switch({
            key: "switch-enabled",
            checked: current.enabled,
            label: language("settings.enabled.title"),
            onChange: (event: any) => void rt.patch({ enabled: !!event.checked }),
          }),
        ),
      ]

      const nemotronGpu = gpuOptions(stt.nemotronGpu)
      const libraGpu = gpuOptions(tts.libraGpu)
      const voiceOptions = optionListWithFallback(
        LIBRA_VOICES.map((voice) => ({ value: voice, label: voice.charAt(0).toUpperCase() + voice.slice(1) })),
        tts.voice,
      )

      const rowsStt: any[] = [
        modelInstalls.render("nemotron"),
        ...(state.gpus.length > 1
          ? [
              row(
                "stt-gpu",
                language("settings.nemotronGpu.title"),
                language("settings.nemotronGpu.description"),
                settingsSelect({
                  key: "stt-gpu-select",
                  options: nemotronGpu.options,
                  value: nemotronGpu.value,
                  onChange: (event: any) => patchStt({ nemotronGpu: gpuValue(event) }),
                  label: language("settings.nemotronGpu.title"),
                  w: 280,
                }),
              ),
            ]
          : []),
        row(
          "stt-language",
          language("settings.sttLanguage.title"),
          language("settings.sttLanguage.description"),
          settingsSelect({
            key: "stt-language-select",
            options: NEMOTRON_LANGUAGE_OPTIONS.map((option) => ({
              ...option,
              label: option.value === "auto" ? language("options.auto") : option.label,
            })),
            value: stt.nemotronLanguage,
            onChange: (event: any) => patchStt({ nemotronLanguage: event.value }),
            label: language("settings.sttLanguage.title"),
            w: 280,
          }),
        ),
        row(
          "dictation-sounds",
          language("settings.sounds.title"),
          language("settings.sounds.description"),
          ui.switch({
            key: "dictation-sounds-switch",
            checked: current.dictationSounds,
            label: language("settings.sounds.enable"),
            onChange: (event: any) => void rt.patch({ dictationSounds: !!event.checked }),
          }),
        ),
        row(
          "stt-mic",
          language("settings.microphone.title"),
          language("settings.microphone.description"),
          ui.row({ key: "mic-row", gap: 10, align: "center" }, [
            ui.box(
              {
                key: "mic-meter",
                w: 140,
                h: 8,
                radius: 4,
                fill: "surface-3",
                clip: 4,
              },
              [
                ui.box({
                  key: "mic-meter-fill",
                  w: `${Math.max(0, Math.min(100, micWidth))}%`,
                  h: 8,
                  fill: state.micActive ? "accent" : "text-weaker",
                }),
              ],
            ),
            ui.button({
              key: "mic-test-button",
              text: language(state.micActive ? "settings.stopTest" : "settings.testMicrophone"),
              onPress: () => void toggleMicTest(),
            }),
          ]),
        ),
      ]
      if (state.micError) {
        rowsStt.push(row("stt-mic-error", "", state.micError))
      }

      const styleOptions = LIBRA_STYLE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.value ? language(`styles.${option.value}`) : language("styles.natural"),
      }))
      const rowsTts: any[] = [
        modelInstalls.render("libra"),
        ...(state.gpus.length > 1
          ? [
              row(
                "tts-gpu",
                language("settings.libraGpu.title"),
                language("settings.libraGpu.description"),
                settingsSelect({
                  key: "tts-gpu-select",
                  options: libraGpu.options,
                  value: libraGpu.value,
                  onChange: (event: any) => patchTts({ libraGpu: gpuValue(event) }),
                  label: language("settings.libraGpu.title"),
                  w: 280,
                }),
              ),
            ]
          : []),
        row(
          "tts-voice",
          language("settings.voice.title"),
          language("settings.voice.description"),
          settingsSelect({
            key: "tts-voice-select",
            options: voiceOptions,
            value: tts.voice,
            onChange: (event: any) => patchTts({ voice: event.value }),
            label: language("settings.voice.label"),
            w: 220,
          }),
        ),
        row(
          "tts-style",
          language("settings.style.title"),
          language("settings.style.description"),
          settingsSelect({
            key: "tts-style-select",
            options: styleOptions,
            value: tts.libraStyle,
            onChange: (event: any) =>
              patchTts({ libraStyle: event.value, ...(event.value ? {} : { libraPace: "" }) }),
            label: language("settings.style.label"),
            w: 280,
          }),
        ),
        row(
          "tts-language-libra",
          language("settings.ttsLanguage.title"),
          language("settings.ttsLanguage.description"),
          settingsSelect({
            key: "tts-language-select",
            options: LIBRA_LANGUAGES.map((value) => ({
              value,
              label: ttsLanguageLabel(value),
            })),
            value: tts.libraLanguage,
            onChange: (event: any) => patchTts({ libraLanguage: event.value }),
            label: language("settings.ttsLanguage.label"),
            w: 220,
          }),
        ),
        row(
          "tts-pace",
          language("settings.pace.title"),
          language("settings.pace.description"),
          settingsSelect({
            key: "tts-pace-select",
            options: [
              { value: "", label: language("options.original") },
              { value: "slow", label: language("options.slow") },
              { value: "fast", label: language("options.fast") },
            ],
            value: tts.libraPace,
            onChange: (event: any) => patchTts({ libraPace: event.value }),
            disabled: !tts.libraStyle,
            label: language("settings.pace.label"),
            w: 220,
          }),
        ),
        textRow(
          "tts-seed",
          language("settings.seed.title"),
          language("settings.seed.description"),
          fieldNode("libraSeed", String(tts.libraSeed), { label: language("settings.seed.label"), mono: true }),
        ),
        row(
          "tts-temperature-libra",
          language("settings.temperature.title"),
          language("settings.temperature.description"),
          settingsSelect({
            key: "tts-temperature-select",
            options: optionListWithFallback(
              Array.from({ length: 40 }, (_, index) => {
                const value = String((index + 1) / 20)
                return { value, label: value }
              }),
              String(tts.libraTemperature),
            ),
            value: String(tts.libraTemperature),
            onChange: (event: any) => patchTts({ libraTemperature: Number(event.value) }),
            label: language("settings.temperature.label"),
            w: 220,
          }),
        ),
        row(
          "tts-gap",
          language("settings.gap.title"),
          language("settings.gap.description"),
          settingsSelect({
            key: "tts-gap-select",
            options: optionListWithFallback(
              Array.from({ length: 101 }, (_, index) => {
                const value = String(index / 10)
                return { value, label: language("options.seconds", { value }) }
              }),
              String(tts.libraGap),
            ),
            value: String(tts.libraGap),
            onChange: (event: any) => patchTts({ libraGap: Number(event.value) }),
            label: language("settings.gap.label"),
            w: 220,
          }),
        ),
        textRow(
          "tts-sample-text",
          language("settings.sample.title"),
          language("settings.sample.description"),
          fieldNode("libraSampleText", tts.libraSampleText, { label: language("settings.sample.label") }),
        ),
        row(
          "tts-volume",
          language("settings.volume.title"),
          language("settings.volume.description"),
          settingsSelect({
            key: "tts-volume-select",
            options: optionListWithFallback(
              Array.from({ length: 21 }, (_, index) => ({ value: String(index * 5), label: `${index * 5}%` })),
              String(tts.volume),
            ),
            value: String(tts.volume),
            onChange: (event: any) => patchTts({ volume: Number(event.value) }),
            label: language("settings.volume.label"),
            w: 160,
          }),
        ),
        row(
          "tts-autospeak",
          language("settings.autoRead.title"),
          language("settings.autoRead.description"),
          ui.switch({
            key: "switch-autospeak",
            checked: tts.autoSpeak,
            label: language("settings.autoRead.title"),
            onChange: (event: any) => patchTts({ autoSpeak: !!event.checked }),
          }),
        ),
        row(
          "tts-test",
          language("settings.test.title"),
          language("settings.test.description"),
          ui.button({
            key: "tts-play-sample",
            text: language("settings.test.button"),
            loading: !!state.playingSample,
            onPress: () => void playSample(),
          }),
        ),
      ]

      // Every voice control needs the server half on this machine; say so
      // before the user meets a failed save or an empty list.
      const remoteNotice = isRemoteSession(S)
        ? ui.text(language("settings.remoteNotice"), { key: "remote-notice", size: 13, weight: 440, lineHeight: 18, tracking: -0.04, color: "text-weak", wrap: true })
        : null
      return ui.box(
        { key: "voice-settings-root", w: "full", h: "full", scrollY: true, pad: 24, align: "center" },
        [
          ui.col({ key: "voice-settings-col", w: "full", gap: 18 }, [
            ...(remoteNotice ? [remoteNotice] : []),
            ui.settingsList({ key: "list-enabled", title: language("settings.pluginSection") }, rowsEnabled),
            ui.settingsList({ key: "list-stt", title: language("settings.nemotronSection") }, rowsStt),
            ui.settingsList({ key: "list-tts", title: language("settings.libraSection") }, rowsTts),
          ]),
        ],
      )
    })
  }

  return { render, dispose }
}
