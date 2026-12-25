// Shared settings shape. No imports: this module is bundled into both the
// server part and the GUI, so it must stay free of runtime dependencies.

export type SttProvider = "openrouter" | "groq" | "local" | "whisper" | "nemotron"

export type TtsEngine = "libra"
export const LIBRA_STYLE_OPTIONS = [
  { value: "", label: "Natural (sem modo)" },
  { value: "cheerful and upbeat", label: "Alegre e animada" },
  { value: "bright and happy", label: "Radiante e feliz" },
  { value: "light and cheerful", label: "Leve e alegre" },
  { value: "measured documentary narration", label: "Documentário medido" },
  { value: "clear and informative", label: "Claro e informativo" },
  { value: "calm, factual narration", label: "Calmo e factual" },
  { value: "warm and gentle", label: "Acolhedora e gentil" },
  { value: "soft and kind", label: "Acolhedora suave e gentil" },
  { value: "gentle, like a bedtime story", label: "Acolhedora como história de dormir" },
  { value: "excited and energetic", label: "Animada e enérgica" },
  { value: "thrilled and lively", label: "Animada emocionada e viva" },
  { value: "bursting with excitement", label: "Animada transbordando de empolgação" },
  { value: "calm and soothing", label: "Calma e reconfortante" },
  { value: "relaxed and peaceful", label: "Calma relaxada e tranquila" },
  { value: "calm and steady", label: "Calma e firme" },
  { value: "serious and grave", label: "Séria e grave" },
  { value: "solemn and serious", label: "Séria solene" },
  { value: "grave and weighty", label: "Séria grave e pesada" },
  { value: "tender and intimate", label: "Carinhosa e íntima" },
  { value: "loving and tender", label: "Carinhosa amorosa" },
  { value: "soft and affectionate", label: "Carinhosa suave e afetuosa" },
  { value: "dramatic storytelling", label: "Dramática e narrativa" },
  { value: "animated and theatrical", label: "Dramática teatral" },
  { value: "vivid, dramatic narration", label: "Dramática vívida" },
  { value: "wry and amused", label: "Irônica e divertida" },
  { value: "dry, ironic humor", label: "Irônica de humor seco" },
  { value: "playfully sarcastic", label: "Irônica brincalhona" },
  { value: "sad and subdued", label: "Triste e contida" },
  { value: "sorrowful and quiet", label: "Triste e silenciosa" },
  { value: "heavy with sadness", label: "Triste e pesada" },
  { value: "frightened and anxious", label: "Assustada e ansiosa" },
  { value: "nervous and afraid", label: "Assustada e nervosa" },
  { value: "fearful, trembling", label: "Assustada e trêmula" },
  { value: "whispering", label: "Sussurrada" },
  { value: "hushed, almost whispering", label: "Sussurrada baixa" },
  { value: "in a soft whisper", label: "Sussurrada suave" },
] as const
export type LibraStyle = typeof LIBRA_STYLE_OPTIONS[number]["value"]
export const LIBRA_STYLES: readonly LibraStyle[] = LIBRA_STYLE_OPTIONS.map((option) => option.value)
export const LIBRA_VOICES = ["nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam"] as const
export const LIBRA_LANGUAGES = ["pt", "auto", "en", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur"] as const
export const NEMOTRON_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Automático" },
  { value: "en-US", label: "Inglês (Estados Unidos)" },
  { value: "en-GB", label: "Inglês (Reino Unido)" },
  { value: "es-ES", label: "Espanhol (Espanha)" },
  { value: "es-US", label: "Espanhol (Estados Unidos)" },
  { value: "zh-CN", label: "Chinês (simplificado)" },
  { value: "zh-TW", label: "Chinês (tradicional)" },
  { value: "hi-IN", label: "Hindi" },
  { value: "ar-AR", label: "Árabe" },
  { value: "fr-FR", label: "Francês (França)" },
  { value: "fr-CA", label: "Francês (Canadá)" },
  { value: "de-DE", label: "Alemão" },
  { value: "ja-JP", label: "Japonês" },
  { value: "ru-RU", label: "Russo" },
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "pt-PT", label: "Português (Portugal)" },
  { value: "ko-KR", label: "Coreano" },
  { value: "it-IT", label: "Italiano" },
  { value: "nl-NL", label: "Holandês" },
  { value: "pl-PL", label: "Polonês" },
  { value: "tr-TR", label: "Turco" },
  { value: "uk-UA", label: "Ucraniano" },
  { value: "ro-RO", label: "Romeno" },
  { value: "el-GR", label: "Grego" },
  { value: "cs-CZ", label: "Tcheco" },
  { value: "hu-HU", label: "Húngaro" },
  { value: "sv-SE", label: "Sueco" },
  { value: "da-DK", label: "Dinamarquês" },
  { value: "fi-FI", label: "Finlandês" },
  { value: "no-NO", label: "Norueguês" },
  { value: "nb-NO", label: "Norueguês Bokmål" },
  { value: "nn-NO", label: "Norueguês Nynorsk" },
  { value: "sk-SK", label: "Eslovaco" },
  { value: "hr-HR", label: "Croata" },
  { value: "bg-BG", label: "Búlgaro" },
  { value: "lt-LT", label: "Lituano" },
  { value: "et-EE", label: "Estoniano" },
  { value: "lv-LV", label: "Letão" },
  { value: "sl-SI", label: "Esloveno" },
  { value: "th-TH", label: "Tailandês" },
  { value: "vi-VN", label: "Vietnamita" },
  { value: "id-ID", label: "Indonésio" },
  { value: "ms-MY", label: "Malaio" },
  { value: "bn-IN", label: "Bengali" },
  { value: "ur-PK", label: "Urdu" },
  { value: "fa-IR", label: "Persa" },
  { value: "ta-IN", label: "Tâmil" },
  { value: "te-IN", label: "Telugu" },
  { value: "mr-IN", label: "Marata" },
  { value: "gu-IN", label: "Guzerate" },
  { value: "kn-IN", label: "Canarês" },
  { value: "ml-IN", label: "Malaiala" },
  { value: "si-LK", label: "Cingalês" },
  { value: "ne-NP", label: "Nepalês" },
  { value: "km-KH", label: "Khmer" },
  { value: "sw-KE", label: "Suaíli" },
  { value: "am-ET", label: "Amárico" },
  { value: "ha-NG", label: "Hauçá" },
  { value: "zu-ZA", label: "Zulu" },
  { value: "yo-NG", label: "Iorubá" },
  { value: "ig-NG", label: "Igbo" },
  { value: "af-ZA", label: "Africâner" },
  { value: "rw-RW", label: "Quiniaruanda" },
  { value: "so-SO", label: "Somali" },
  { value: "ny-MW", label: "Nianja" },
  { value: "ln-CD", label: "Lingala" },
  { value: "or-KE", label: "Oromo" },
  { value: "he-IL", label: "Hebraico" },
  { value: "ku-TR", label: "Curdo" },
  { value: "az-AZ", label: "Azerbaijano" },
  { value: "ka-GE", label: "Georgiano" },
  { value: "hy-AM", label: "Armênio" },
  { value: "uz-UZ", label: "Uzbeque" },
  { value: "tg-TJ", label: "Tajique" },
  { value: "ky-KG", label: "Quirguiz" },
  { value: "qu-PE", label: "Quíchua" },
  { value: "ay-BO", label: "Aimará" },
  { value: "gn-PY", label: "Guarani" },
  { value: "nah-MX", label: "Náuatle" },
  { value: "mi-NZ", label: "Maori" },
  { value: "haw-US", label: "Havaiano" },
  { value: "sm-WS", label: "Samoano" },
  { value: "to-TO", label: "Tonganês" },
  { value: "mt-MT", label: "Maltês" },
] as const
export type NemotronLanguage = typeof NEMOTRON_LANGUAGE_OPTIONS[number]["value"]

export interface SttSettings {
  provider: SttProvider
  openrouterModel: string
  groqModel: string
  localBaseUrl: string
  localModel: string
  localApiKey: string
  /** API keys saved from the settings page (plain text in plugin storage). */
  openrouterApiKey: string
  groqApiKey: string
  /** Derived on read: whether an effective key exists (any source). */
  hasOpenrouterKey: boolean
  hasGroqKey: boolean
  language: string
  prompt: string
  temperature: number
  /** CUDA device index for the local Whisper worker; null uses the default GPU. */
  whisperGpu: number | null
  /** CUDA device index for the local Nemotron worker; null uses the default GPU. */
  nemotronGpu: number | null
  /** Nemotron prompt language; auto uses the model's language detection. */
  nemotronLanguage: NemotronLanguage
}

export interface TtsSettings {
  engine: TtsEngine
  voice: string
  rate: number
  volume: number
  autoSpeak: boolean
  autoSpeakShortcut: string
  libraStyle: LibraStyle
  libraLanguage: string
  libraPace: "" | "slow" | "fast"
  libraSeed: number
  libraTemperature: number
  libraGap: number
  libraSampleText: string
  /** CUDA device index for the local Libra worker; null uses the default GPU. */
  libraGpu: number | null
  conversationModel: string
  /** Short mirrored chime when live conversation starts and stops. */
  liveSounds: boolean
}

export interface VoiceSettings {
  enabled: boolean
  stt: SttSettings
  tts: TtsSettings
}

export const DEFAULT_SETTINGS: VoiceSettings = {
  enabled: true,
  stt: {
    provider: "whisper",
    openrouterModel: "openai/whisper-large-v3-turbo",
    groqModel: "whisper-large-v3-turbo",
    localBaseUrl: "http://localhost:8000",
    localModel: "faster-whisper-large-v3-turbo",
    localApiKey: "",
    openrouterApiKey: "",
    groqApiKey: "",
    hasOpenrouterKey: false,
    hasGroqKey: false,
    language: "pt",
    prompt: "",
    temperature: 0,
    whisperGpu: null,
    nemotronGpu: null,
    nemotronLanguage: "auto",
  },
  tts: {
    engine: "libra",
    voice: "aliya",
    rate: 1,
    volume: 90,
    autoSpeak: true,
    autoSpeakShortcut: "ctrl+alt+w",
    libraStyle: "light and cheerful",
    libraLanguage: "pt",
    libraPace: "fast",
    libraSeed: 0,
    libraTemperature: 0.5,
    libraGap: 0.3,
    libraSampleText: "Olá! A leitura em voz alta está funcionando.",
    libraGpu: null,
    conversationModel: "",
    liveSounds: true,
  },
}

const MASK = "••••"

/** A key as the GUI sees it: dots plus the last 4 characters. */
export function maskKey(key: string): string {
  return key ? `${MASK}${key.slice(-4)}` : ""
}

/** True when a submitted value is the untouched masked key from getSettings. */
export function isMaskedKey(value: string): boolean {
  return value.startsWith(MASK)
}

/**
 * Merges arbitrary (possibly partial or stale) stored data onto the defaults.
 * Keys-only copies: unknown fields and derived flags never reach storage.
 */
export function normalizeSettings(value: unknown): VoiceSettings {
  const fallback = (): VoiceSettings => ({ ...DEFAULT_SETTINGS, stt: { ...DEFAULT_SETTINGS.stt }, tts: { ...DEFAULT_SETTINGS.tts } })
  if (!value || typeof value !== "object") return fallback()
  const raw = value as Partial<VoiceSettings>
  const stt = (raw.stt ?? {}) as Partial<SttSettings>
  const tts = (raw.tts ?? {}) as Partial<TtsSettings>
  const pick = <T>(field: keyof SttSettings, def: T): T => (stt[field] as T | undefined) ?? def
  const numeric = (value: unknown, minimum: number, maximum: number, fallback: number): number => typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum ? value : fallback
  const gpu = (value: unknown): number | null => typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null
  const libraStyle: LibraStyle = LIBRA_STYLES.includes(tts.libraStyle as LibraStyle) ? tts.libraStyle! : DEFAULT_SETTINGS.tts.libraStyle
  const libraPace: TtsSettings["libraPace"] = libraStyle === "" ? "" : tts.libraPace === "" || tts.libraPace === "slow" || tts.libraPace === "fast" ? tts.libraPace : DEFAULT_SETTINGS.tts.libraPace
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_SETTINGS.enabled,
    stt: {
      provider: pick("provider", DEFAULT_SETTINGS.stt.provider),
      openrouterModel: pick("openrouterModel", DEFAULT_SETTINGS.stt.openrouterModel),
      groqModel: pick("groqModel", DEFAULT_SETTINGS.stt.groqModel),
      localBaseUrl: pick("localBaseUrl", DEFAULT_SETTINGS.stt.localBaseUrl),
      localModel: pick("localModel", DEFAULT_SETTINGS.stt.localModel),
      localApiKey: pick("localApiKey", ""),
      openrouterApiKey: pick("openrouterApiKey", ""),
      groqApiKey: pick("groqApiKey", ""),
      hasOpenrouterKey: false,
      hasGroqKey: false,
      language: pick("language", DEFAULT_SETTINGS.stt.language),
      prompt: pick("prompt", ""),
      temperature: pick("temperature", 0),
      whisperGpu: gpu(stt.whisperGpu),
      nemotronGpu: gpu(stt.nemotronGpu),
      nemotronLanguage: NEMOTRON_LANGUAGE_OPTIONS.some(option => option.value === stt.nemotronLanguage)
        ? stt.nemotronLanguage as NemotronLanguage
        : DEFAULT_SETTINGS.stt.nemotronLanguage,
    },
    tts: {
      engine: "libra",
      voice: LIBRA_VOICES.includes(tts.voice as typeof LIBRA_VOICES[number]) ? tts.voice! : DEFAULT_SETTINGS.tts.voice,
      rate: tts.rate ?? DEFAULT_SETTINGS.tts.rate,
      volume: numeric(tts.volume, 0, 100, DEFAULT_SETTINGS.tts.volume),
      autoSpeak: tts.autoSpeak ?? DEFAULT_SETTINGS.tts.autoSpeak,
      // Migrate the former default: Ctrl+Alt+A now reads the last response.
      autoSpeakShortcut: typeof tts.autoSpeakShortcut === "string" && tts.autoSpeakShortcut !== "ctrl+alt+a" && /^(?:none|(?:(?:ctrl|mod|alt|shift)\+)+[a-z0-9])$/.test(tts.autoSpeakShortcut) ? tts.autoSpeakShortcut : DEFAULT_SETTINGS.tts.autoSpeakShortcut,
      libraStyle,
      libraLanguage: LIBRA_LANGUAGES.includes(tts.libraLanguage as typeof LIBRA_LANGUAGES[number]) ? tts.libraLanguage! : DEFAULT_SETTINGS.tts.libraLanguage,
      libraPace,
      libraSeed: Number.isInteger(tts.libraSeed) ? numeric(tts.libraSeed, 0, 2147483647, 0) : 0,
      libraTemperature: numeric(tts.libraTemperature, 0.05, 2, 0.5),
      libraGap: numeric(tts.libraGap, 0, 10, 0.3),
      libraSampleText: typeof tts.libraSampleText === "string" ? tts.libraSampleText.slice(0, 2000) : DEFAULT_SETTINGS.tts.libraSampleText,
      libraGpu: gpu(tts.libraGpu),
      conversationModel: typeof tts.conversationModel === "string" ? tts.conversationModel.trim() : "",
      liveSounds: typeof tts.liveSounds === "boolean" ? tts.liveSounds : DEFAULT_SETTINGS.tts.liveSounds,
    },
  }
}
