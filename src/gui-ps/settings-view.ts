// @ts-nocheck
// Voice settings page on the host's native settings controls.

import { LIBRA_VOICES, LIBRA_LANGUAGES, LIBRA_STYLE_OPTIONS, NEMOTRON_LANGUAGE_OPTIONS, type VoiceSettings } from "../settings"
import { ui, errorMessage, base64ToBytes, type Runtime } from "./core"
import { createModelInstallControls } from "./model-install"
import { filterConversationModels, loadConversationModels } from "./conversation-model"

const providerOptions = [
  { value: "whisper", label: "Whisper local (ditado gravado)" },
  { value: "nemotron", label: "Nemotron local (ditado em streaming)" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "groq", label: "Groq" },
  { value: "local", label: "Local server" },
]

const languageOptions = [
  { value: "", label: "Auto-detect" },
  { value: "pt", label: "Português" },
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
  { value: "ja", label: "日本語" },
  { value: "nl", label: "Nederlands" },
  { value: "ru", label: "Русский" },
]

const temperatureOptions = [
  { value: "0", label: "0 (model default)" },
  { value: "0.2", label: "0.2" },
  { value: "0.5", label: "0.5" },
  { value: "1", label: "1" },
]

const engineOptions = [{ value: "libra", label: "Libra TTS (local, offline)" }]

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
  const fields = new Map<string, Field>()
  const modelInstalls = createModelInstallControls(rt)
  const state: any = {
    models: [] as { id: string; name: string; price?: string }[],
    voices: [] as { shortName: string; name: string; gender: string; locale: string }[],
    conversationModels: [],
    conversationModelFilter: "",
    conversationModelError: "",
    loading: false,
    playingSample: false,
    micLevel: 0,
    micActive: false,
    micError: "",
    loadToken: 0,
    lastSelection: "",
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

  const settings = () => rt.settings as any
  const s = () => settings().stt
  const t = () => settings().tts

  const patchStt = (patch: any) =>
    void rt.patch({ stt: { ...s(), ...patch } })
  const patchTts = (patch: any) =>
    void rt.patch({ tts: { ...t(), ...patch } })

  const modelValue = (): string => {
    const current = s()
    if (current.provider === "openrouter") return current.openrouterModel
    if (current.provider === "groq") return current.groqModel
    return current.localModel
  }

  const modelField = addField("sttModel", modelValue(), (value) => setModel(value))

  function setModel(value: string) {
    const current = s()
    if (current.provider === "openrouter") patchStt({ openrouterModel: value })
    else if (current.provider === "groq") patchStt({ groqModel: value })
    else patchStt({ localModel: value })
  }

  addField("prompt", "", (value) => patchStt({ prompt: value }))
  addField("localBaseUrl", "", (value) => patchStt({ localBaseUrl: value }))
  addField("localApiKey", "", (value) => patchStt({ localApiKey: value }))
  addField("openrouterApiKey", "", (value) => patchStt({ openrouterApiKey: value }))
  addField("groqApiKey", "", (value) => patchStt({ groqApiKey: value }))
  addField("libraSeed", "0", (value) => {
    if (/^\d+$/.test(value) && Number(value) <= 2147483647) patchTts({ libraSeed: Number(value) })
  })
  addField("libraSampleText", "", (value) => patchTts({ libraSampleText: value.slice(0, 2000) }))
  addField("conversationModelFilter", "", (value) => {
    if (state.conversationModelFilter === value) return
    state.conversationModelFilter = value
    rt.refresh()
  })

  const CONVERSATION_MODEL_POPOVER = "conversation-model-picker"
  const CONVERSATION_MODEL_TRIGGER = "conversation-model-trigger"
  let pickerEnabled = false
  let conversationModelPopover: any = null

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

  const withCurrent = (list: { value: string; label: string }[], current: string) => {
    if (current && !list.some((option) => option.value === current)) {
      list = [{ value: current, label: current }, ...list]
    }
    return list
  }

  function conversationModelOptions(query: string) {
    const filtered = filterConversationModels(state.conversationModels, query)
    const options = [
      { value: "", label: "Modelo atual" },
      ...filtered.map(({ value, label }: any) => ({ value, label })),
    ]
    const current = t().conversationModel || ""
    if (current && !options.some((option) => option.value === current)) {
      const currentModel = state.conversationModels.find((model: any) => model.value === current)
      options.unshift({ value: current, label: currentModel?.label || current })
    }
    return { filtered, options }
  }

  function resetConversationModelFilter() {
    const field = fields.get("conversationModelFilter")
    if (field) field.sync("", true)
    if (state.conversationModelFilter !== "") state.conversationModelFilter = ""
  }

  function chooseConversationModel(value: string) {
    void patchTts({ conversationModel: value })
    resetConversationModelFilter()
    try {
      S.Popover?.Close?.()
    } catch {
      // popover already closed
    }
    rt.refresh()
  }

  function openConversationModelPicker() {
    if (state.loading || !pickerEnabled) return
    try {
      if (typeof S.Popover?.IsOpen === "function" && S.Popover.IsOpen(CONVERSATION_MODEL_POPOVER)) {
        S.Popover.Close?.()
        return
      }
      resetConversationModelFilter()
      rt.refresh()
      S.Popover.Toggle({
        id: CONVERSATION_MODEL_POPOVER,
        anchorKey: CONVERSATION_MODEL_TRIGGER,
        side: "bottom",
        align: "start",
        gap: 6,
      })
      const field = fields.get("conversationModelFilter")
      try {
        field?.editor?.Focus?.()
      } catch {
        // focus is optional
      }
    } catch {
      // the native selector remains available if the popover service is absent
    }
  }

  function conversationModelTrigger(value: string) {
    const options = conversationModelOptions("").options
    const selected = options.find((option) => option.value === value)
    const label = selected?.label || (value ? value : "Modelo atual")
    let open = false
    try {
      open = typeof S.Popover?.IsOpen === "function" && !!S.Popover.IsOpen(CONVERSATION_MODEL_POPOVER)
    } catch {
      open = false
    }
    return ui.row({
      key: CONVERSATION_MODEL_TRIGGER,
      role: "button",
      label: "Modelo da conversa",
      w: "full",
      h: 36,
      pl: 12,
      pr: 10,
      gap: 8,
      radius: 6,
      align: "center",
      fill: open ? "surface-press" : "surface-2",
      hover: "surface-hover",
      press: "surface-press",
      hoverTransition: "instant",
      menuTrigger: true,
      opacity: state.loading ? 0.5 : undefined,
      onPress: () => openConversationModelPicker(),
    }, [
      ui.text(label, {
        key: "conversation-model-trigger-label",
        size: 13,
        weight: 530,
        lineHeight: 16,
        tracking: -0.04,
        color: "text-base",
        noWrap: true,
        truncate: true,
        grow: 1,
        shrink: true,
        minW: 0,
      }),
      ui.icon("select-chevron", { key: "conversation-model-trigger-chevron", size: 16, color: "icon-weak" }),
    ])
  }

  function conversationModelRow(option: { value: string; label: string }, selected: boolean) {
    const children: any[] = [
      ui.text(option.label, {
        key: "label",
        size: 13,
        weight: 440,
        lineHeight: 16,
        tracking: -0.04,
        color: "text-base",
        noWrap: true,
        truncate: true,
        grow: 1,
        shrink: true,
        minW: 0,
      }),
    ]
    if (selected) {
      children.push(ui.icon("check", { key: "check", size: 14, color: "icon-base" }))
    }
    return ui.row({
      key: `conversation-model-option-${option.value || "current"}`,
      role: "radio",
      label: option.label,
      w: "full",
      h: 30,
      pl: 10,
      pr: 8,
      gap: 8,
      radius: 5,
      align: "center",
      hover: "surface-hover",
      press: "surface-press",
      hoverTransition: "instant",
      onPress: () => chooseConversationModel(option.value),
    }, children)
  }

  if (typeof ctx.AddPopover === "function" && S?.Popover && typeof S.Popover.Toggle === "function") {
    try {
      conversationModelPopover = ctx.AddPopover({
        id: CONVERSATION_MODEL_POPOVER,
        title: "Modelo da conversa",
        render(view: any) {
          return view.Memo("voice-conversation-model-picker", `${rt.sig.Version()}|${editorsKeyForFilter()}|${state.conversationModelFilter}|${state.conversationModels.length}|${state.loading}|${t().conversationModel || ""}`, () => {
            const query = state.conversationModelFilter
            const { filtered, options } = conversationModelOptions(query)
            const current = t().conversationModel || ""
            const rows = options.map((option) => conversationModelRow(option, option.value === current))
            if (query.trim() && filtered.length === 0) {
              rows.push(ui.text("Nenhum modelo encontrado com esse filtro.", {
                key: "conversation-model-empty",
                size: 13,
                lineHeight: 18,
                color: "text-weak",
                wrap: true,
              }))
            }
            return ui.col({
              key: "conversation-model-menu",
              role: "list",
              label: "Modelo da conversa",
              w: 420,
              pad: 6,
              gap: 6,
              radius: 10,
              fill: "bg-base",
              shadow: "floating",
            }, [
              fieldNode("conversationModelFilter", query, {
                label: "Filtrar modelos por nome",
                placeholder: "Filtrar por nome ou provider…",
              }),
              ui.col({
                key: "conversation-model-options",
                role: "list",
                label: "Modelos",
                w: "full",
                maxH: 300,
                scrollY: true,
                gap: 2,
              }, rows),
            ])
          })
        },
      })
      pickerEnabled = true
    } catch {
      pickerEnabled = false
    }
  }

  function editorsKeyForFilter() {
    const field = fields.get("conversationModelFilter")
    return field ? field.editor.Version() : 0
  }

  function gpuOptions(current: number | null | undefined) {
    const value = current == null ? "" : String(current)
    const options = [
      { value: "", label: "Automática" },
      ...state.gpus.map((gpu: any) => ({
        value: String(gpu.index),
        label: `${gpu.index} · ${gpu.name}`,
      })),
    ]
    if (value && !options.some((option) => option.value === value)) {
      options.push({ value, label: `GPU ${value} (indisponível)` })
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
      const [modelResult, voiceResult, gpuResult, conversationResult] = await Promise.all([
        rpc("listModels", { provider: s().provider }, { models: [] }),
        rpc("listVoices", {}, { voices: [] }),
        rpc("listGpus", {}, { gpus: [] }),
        loadConversationModels(S).then((models) => ({ models, error: "" }))
          .catch((error) => ({ models: [], error: errorMessage(error) })),
      ])
      if (token !== state.loadToken) return
      state.models = (modelResult && modelResult.models) || []
      state.voices = (voiceResult && voiceResult.voices) || []
      state.gpus = (gpuResult && gpuResult.gpus) || []
      state.conversationModels = conversationResult.models
      state.conversationModelError = conversationResult.error
    } finally {
      if (token === state.loadToken) {
        state.loading = false
        rt.refresh()
      }
    }
  }

  function syncSelection() {
    const selection = `${s().provider}|${t().engine}`
    if (selection !== state.lastSelection) {
      state.lastSelection = selection
      task.spawn(refreshLists)
    }
  }

  async function playSample() {
    if (state.playingSample) return
    state.playingSample = true
    rt.refresh()
    try {
      const result = await rt.rpc("speak", { text: t().libraSampleText }, { timeout: 120 })
      const bytes = await base64ToBytes(result.audioBase64)
      await S.Audio.PlayBytesAsync(bytes, result.mimeType || "audio/mpeg", {
        volume: Math.max(0, Math.min(1, (t().volume ?? 100) / 100)),
      })
    } catch (error) {
      rt.toastError(`TTS error: ${errorMessage(error)}`)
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
      if (!handle) throw new Error("Microfone indisponível nesta janela")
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
    try {
      conversationModelPopover?.Withdraw?.()
    } catch {
      // already withdrawn
    }
  }

  function render(view: any) {
    const micWidth = Math.max(0, Math.min(100, Math.round(state.micLevel * 400)))
    const editorsKey = Array.from(fields.values())
      .map((field) => field.editor.Version())
      .join(",")
    return view.Memo("voice-settings", `${rt.sig.Version()}|${editorsKey}|${state.loading}|${state.playingSample}|${state.micActive}|${micWidth}|${state.micError}|${modelInstalls.key()}|${state.models.length}|${state.voices.length}|${state.gpus.length}|${state.conversationModels.length}|${state.conversationModelError}`, () => {
      const current = settings()
      const stt = s()
      const tts = t()
      syncSelection()
      modelField.sync(modelValue(), true)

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
          "Ativar plugin de voz",
          "Inicia os modelos locais selecionados com o OpenCode e os mantém em memória. Ao desativar, o ditado e a leitura são desligados e a memória é liberada.",
          ui.switch({
            key: "switch-enabled",
            checked: settings().enabled,
            label: "Ativar plugin de voz",
            onChange: (event: any) => void rt.patch({ enabled: !!event.checked }),
          }),
        ),
      ]

      const models = state.models
      const voices = state.voices
      const modelOptions = withCurrent(
        models.map((model: any) => ({
          value: model.id,
          label: model.price ? `${model.id} · ${model.price}` : model.id,
        })),
        modelValue(),
      )
      const voiceOptions = withCurrent(
        voices.map((voice: any) => ({ value: voice.shortName, label: voice.shortName })),
        tts.voice,
      )
      const whisperGpu = gpuOptions(stt.whisperGpu)
      const nemotronGpu = gpuOptions(stt.nemotronGpu)
      const libraGpu = gpuOptions(tts.libraGpu)

      const modelRow = stt.provider === "whisper" || stt.provider === "nemotron"
        ? null : textRow(
            "stt-model",
            "Model",
            "Exact model id, or pick from the list.",
            ui.col({ key: "model-stack", w: "full", gap: 6 }, [
              fieldNode("sttModel", modelValue(), { label: "STT model", force: true }),
              settingsSelect({
                key: "stt-model-select",
                options: modelOptions,
                value: modelValue(),
                onChange: (event: any) => {
                  setModel(event.value)
                  modelField.sync(event.value, true)
                },
                disabled: !!state.loading,
                label: "Model list",
                w: 260,
              }),
            ]),
          )

      const rowsStt: any[] = [
        row(
          "stt-provider",
          "Provider",
          "Where audio is transcribed.",
          settingsSelect({
            key: "stt-provider-select",
            options: providerOptions,
            value: stt.provider,
            onChange: (event: any) => patchStt({ provider: event.value }),
            label: "STT provider",
            w: 280,
          }),
        ),
        ...(stt.provider === "whisper" || stt.provider === "nemotron"
          ? [modelInstalls.render(stt.provider)] : []),
        ...((stt.provider === "whisper" || stt.provider === "nemotron") && state.gpus.length > 1
          ? [
              row(
                "stt-gpu",
                stt.provider === "nemotron" ? "GPU do Nemotron" : "GPU do Whisper",
                stt.provider === "nemotron"
                  ? "Dispositivo CUDA usado pelo Nemotron local. Automática usa a GPU padrão do CUDA."
                  : "Dispositivo CUDA usado pelo Whisper local. Automática usa a GPU padrão do CUDA.",
                settingsSelect({
                  key: "stt-gpu-select",
                  options: (stt.provider === "nemotron" ? nemotronGpu : whisperGpu).options,
                  value: (stt.provider === "nemotron" ? nemotronGpu : whisperGpu).value,
                  onChange: (event: any) => patchStt(stt.provider === "nemotron"
                    ? { nemotronGpu: gpuValue(event) }
                    : { whisperGpu: gpuValue(event) }),
                  label: stt.provider === "nemotron" ? "GPU do Nemotron" : "GPU do Whisper",
                  w: 280,
                }),
              ),
            ]
          : []),
        ...(modelRow ? [modelRow] : []),
        row(
          "stt-language",
          "Language",
          stt.provider === "nemotron"
            ? "Language prompt for Nemotron; automatic detection is the default."
            : "ISO 639-1 code, or auto-detect.",
          settingsSelect({
            key: "stt-language-select",
            options: stt.provider === "nemotron" ? NEMOTRON_LANGUAGE_OPTIONS : languageOptions,
            value: stt.provider === "nemotron" ? stt.nemotronLanguage : stt.language,
            onChange: (event: any) => patchStt(stt.provider === "nemotron"
              ? { nemotronLanguage: event.value }
              : { language: event.value }),
            label: "Language",
            w: stt.provider === "nemotron" ? 280 : 220,
          }),
        ),
        textRow(
          "stt-prompt",
          "Prompt",
          "Optional vocabulary/context hint for transcription; it is not a reliable punctuation or formatting instruction.",
          fieldNode("prompt", stt.prompt, { label: "Prompt", placeholder: "e.g. technical terms: SolidJS, opencode" }),
        ),
        row(
          "stt-temperature",
          "Temperature",
          "Lower is more deterministic.",
          settingsSelect({
            key: "stt-temperature-select",
            options: temperatureOptions,
            value: String(stt.temperature),
            onChange: (event: any) => patchStt({ temperature: Number(event.value) }),
            label: "Temperature",
            w: 220,
          }),
        ),
      ]

      if (stt.provider === "local") {
        rowsStt.push(
          textRow(
            "stt-local-url",
            "Local server URL",
            "OpenAI-compatible endpoint, e.g. http://localhost:8000 (faster-whisper-server, whisper.cpp).",
            fieldNode("localBaseUrl", stt.localBaseUrl, { label: "Local base URL", placeholder: "http://localhost:8000" }),
          ),
          textRow(
            "stt-local-key",
            "Local API key",
            "Optional for local servers.",
            fieldNode("localApiKey", stt.localApiKey, { label: "Local API key", placeholder: "Optional", secure: true }),
          ),
        )
      }

      rowsStt.push(
        textRow(
          "stt-openrouter-key",
          "OpenRouter API key",
          stt.hasOpenrouterKey
            ? "Saved. Type a new key to replace it, or clear the field to remove."
            : "Saved in this plugin only. Or set OPENROUTER_API_KEY in the environment.",
          ui.row({ key: "openrouter-row", w: "full", gap: 8, align: "center" }, [
            fieldNode("openrouterApiKey", stt.openrouterApiKey, { label: "OpenRouter API key", placeholder: "sk-or-v1-…", secure: true }),
            ...(stt.hasOpenrouterKey
              ? [
                  ui.button({
                    key: "openrouter-remove",
                    text: "Remove",
                    onPress: () => {
                      patchStt({ openrouterApiKey: "" })
                      const field = fields.get("openrouterApiKey")
                      if (field) field.sync("", true)
                    },
                  }),
                ]
              : []),
          ]),
        ),
        textRow(
          "stt-groq-key",
          "Groq API key",
          stt.hasGroqKey
            ? "Saved. Type a new key to replace it, or clear the field to remove."
            : "Saved in this plugin only. Or set GROQ_API_KEY in the environment.",
          ui.row({ key: "groq-row", w: "full", gap: 8, align: "center" }, [
            fieldNode("groqApiKey", stt.groqApiKey, { label: "Groq API key", placeholder: "gsk_…", secure: true }),
            ...(stt.hasGroqKey
              ? [
                  ui.button({
                    key: "groq-remove",
                    text: "Remove",
                    onPress: () => {
                      patchStt({ groqApiKey: "" })
                      const field = fields.get("groqApiKey")
                      if (field) field.sync("", true)
                    },
                  }),
                ]
              : []),
          ]),
        ),
        row(
          "stt-mic",
          "Microphone",
          "Check the input level before dictating.",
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
              text: state.micActive ? "Stop test" : "Test microphone",
              onPress: () => void toggleMicTest(),
            }),
          ]),
        ),
      )
      if (state.micError) {
        rowsStt.push(row("stt-mic-error", "", state.micError))
      }

      const styleOptions = LIBRA_STYLE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))
      const rowsTts: any[] = [
        row(
          "tts-engine",
          "Engine",
          "Libra TTS: síntese local e offline. Escolha a voz e o estilo abaixo.",
          settingsSelect({
            key: "tts-engine-select",
            options: engineOptions,
            value: tts.engine,
            onChange: () => {},
            label: "TTS engine",
            w: 260,
          }),
        ),
      ]
      if (tts.engine === "libra") {
        rowsTts.push(
          modelInstalls.render("libra"),
          ...(state.gpus.length > 1
            ? [
                row(
                  "tts-gpu",
                  "GPU do Libra",
                  "Dispositivo CUDA usado pelo Libra TTS. Automática usa a GPU padrão do CUDA.",
                  settingsSelect({
                    key: "tts-gpu-select",
                    options: libraGpu.options,
                    value: libraGpu.value,
                    onChange: (event: any) => patchTts({ libraGpu: gpuValue(event) }),
                    label: "GPU do Libra",
                    w: 280,
                  }),
                ),
              ]
            : []),
          row(
            "tts-voice",
            "Voz",
            "Oito presets do Libra. Um único modelo residente, com síntese offline e streaming.",
            settingsSelect({
              key: "tts-voice-select",
              options: LIBRA_VOICES.map((voice) => ({ value: voice, label: voice[0].toUpperCase() + voice.slice(1) })),
              value: tts.voice,
              onChange: (event: any) => patchTts({ voice: event.value }),
              label: "Voz Libra TTS",
              w: 220,
            }),
          ),
          row(
            "tts-style",
            "Modo da voz",
            "Estilo próprio do Libra, sem filtros no áudio. Cada opção usa uma instrução treinada do modelo; as variações mudam o timbre e a entrega.",
            settingsSelect({
              key: "tts-style-select",
              options: styleOptions,
              value: tts.libraStyle,
              onChange: (event: any) =>
                patchTts({ libraStyle: event.value, ...(event.value ? {} : { libraPace: "" }) }),
              label: "Modo Libra TTS",
              w: 280,
            }),
          ),
          row(
            "tts-language-libra",
            "Idioma",
            "Português mantém a normalização PT-BR. Auto usa a detecção do Libra; texto latino é tratado como inglês.",
            settingsSelect({
              key: "tts-language-select",
              options: LIBRA_LANGUAGES.map((value) => ({
                value,
                label: value === "pt" ? "Português (pt)" : value === "auto" ? "Automático" : value,
              })),
              value: tts.libraLanguage,
              onChange: (event: any) => patchTts({ libraLanguage: event.value }),
              label: "Idioma Libra",
              w: 220,
            }),
          ),
          row(
            "tts-pace",
            "Ritmo do Libra",
            "Slow ou fast exigem um estilo. Não é alteração de velocidade do player.",
            settingsSelect({
              key: "tts-pace-select",
              options: [
                { value: "", label: "Original" },
                { value: "slow", label: "Lento (slow)" },
                { value: "fast", label: "Rápido (fast)" },
              ],
              value: tts.libraPace,
              onChange: (event: any) => patchTts({ libraPace: event.value }),
              disabled: !tts.libraStyle,
              label: "Ritmo Libra",
              w: 220,
            }),
          ),
          textRow(
            "tts-seed",
            "Seed",
            "Inteiro de 0 a 2147483647. Mesma seed, texto e parâmetros reproduzem a geração.",
            fieldNode("libraSeed", String(tts.libraSeed), { label: "Seed Libra", mono: true }),
          ),
          row(
            "tts-temperature-libra",
            "Temperatura",
            "De 0,05 a 2,0. Padrão do modelo: 0,5.",
            settingsSelect({
              key: "tts-temperature-select",
              options: withCurrent(
                Array.from({ length: 40 }, (_, index) => {
                  const value = String((index + 1) / 20)
                  return { value, label: value }
                }),
                String(tts.libraTemperature),
              ),
              value: String(tts.libraTemperature),
              onChange: (event: any) => patchTts({ libraTemperature: Number(event.value) }),
              label: "Temperatura Libra",
              w: 220,
            }),
          ),
          row(
            "tts-gap",
            "Intervalo entre frases",
            "Silêncio em segundos entre enunciados, de 0 a 10. Padrão: 0,3.",
            settingsSelect({
              key: "tts-gap-select",
              options: withCurrent(
                Array.from({ length: 101 }, (_, index) => {
                  const value = String(index / 10)
                  return { value, label: `${value} s` }
                }),
                String(tts.libraGap),
              ),
              value: String(tts.libraGap),
              onChange: (event: any) => patchTts({ libraGap: Number(event.value) }),
              label: "Gap Libra",
              w: 220,
            }),
          ),
          textRow(
            "tts-sample-text",
            "Texto para testar",
            "Até 2000 caracteres neste campo. A leitura automática continua usando o texto da resposta completa.",
            fieldNode("libraSampleText", tts.libraSampleText, { label: "Texto de teste Libra" }),
          ),
        )
      }
      rowsTts.push(
        row(
          "tts-volume",
          "Volume",
          "Somente o plugin: 0% silencia e 100% mantém o áudio original, sem amplificação. Não altera o volume do computador.",
          settingsSelect({
            key: "tts-volume-select",
            options: withCurrent(
              Array.from({ length: 21 }, (_, index) => ({ value: String(index * 5), label: `${index * 5}%` })),
              String(tts.volume),
            ),
            value: String(tts.volume),
            onChange: (event: any) => patchTts({ volume: Number(event.value) }),
            label: "Volume do plugin",
            w: 160,
          }),
        ),
        row(
          "tts-autospeak",
          "Auto read-aloud",
          "Lê mensagens intermediárias e finais das abas abertas, em uma fila única. Trocar de aba não interrompe a leitura.",
          ui.switch({
            key: "switch-autospeak",
            checked: tts.autoSpeak,
            label: "Auto read-aloud",
            onChange: (event: any) => patchTts({ autoSpeak: !!event.checked }),
          }),
        ),
        row(
          "tts-test",
          "Test",
          "Listen to a short sample in the current voice.",
          ui.button({
            key: "tts-play-sample",
            text: "Play sample",
            loading: !!state.playingSample,
            onPress: () => void playSample(),
          }),
        ),
      )

      return ui.box(
        { key: "voice-settings-root", w: "full", h: "full", scrollY: true, pad: 24, align: "center" },
        [
          ui.col({ key: "voice-settings-col", w: "full", gap: 18 }, [
            ui.settingsList({ key: "list-enabled", title: "Plugin de voz" }, rowsEnabled),
            ui.settingsList({ key: "list-conversation", title: "Conversa por voz" }, [
              textRow("conversation-model", "Modelo da conversa",
                state.conversationModelError || "Conversa por voz independente. Usa as ferramentas da sessão sem alterar o modelo do chat.",
                pickerEnabled
                  ? conversationModelTrigger(tts.conversationModel || "")
                  : ui.select({
                      key: "conversation-model-select",
                      label: "Modelo da conversa",
                      value: tts.conversationModel || "",
                      options: withCurrent([
                        { value: "", label: "Modelo atual" },
                        ...state.conversationModels.map(({ value, label }: any) => ({ value, label })),
                      ], tts.conversationModel),
                      disabled: !!state.loading,
                      onChange: (event: any) => patchTts({ conversationModel: event.value }),
                      w: "full",
                    })),
              row(
                "conversation-sounds",
                "Efeitos sonoros",
                "Toca um acorde curto de duas notas ao iniciar e ao encerrar a conversa por voz, no volume do plugin. No volume 0, nada toca.",
                ui.switch({
                  key: "switch-conversation-sounds",
                  checked: tts.liveSounds,
                  label: "Efeitos sonoros da conversa",
                  onChange: (event: any) => patchTts({ liveSounds: !!event.checked }),
                }),
              ),
            ]),
            ui.settingsList({ key: "list-stt", title: "Speech to Text (dictation)" }, rowsStt),
            ui.settingsList({ key: "list-tts", title: "Text to Speech" }, rowsTts),
          ]),
        ],
      )
    })
  }

  return { render, dispose }
}

