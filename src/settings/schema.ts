// Shared local-only settings shape for the server and the native GUI.
// Keep this module dependency-free and side-effect-free: it is bundled into
// both halves of the plugin.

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
export const LIBRA_STYLES: readonly string[] = LIBRA_STYLE_OPTIONS.map((option) => option.value)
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

export type SttSettings = {
  /** CUDA device index for the local Nemotron worker; null uses the default GPU. */
  nemotronGpu: number | null
  /** Prompt language hint for Nemotron; "auto" keeps model detection. */
  nemotronLanguage: NemotronLanguage
}

export type TtsSettings = {
  voice: string; volume: number
  autoSpeak: boolean; autoSpeakShortcut: string
  libraStyle: LibraStyle
  libraLanguage: string; libraPace: "" | "slow" | "fast"
  libraSeed: number; libraTemperature: number
  libraGap: number; libraSampleText: string
  /** CUDA device index for the local Libra worker; null uses the default GPU. */
  libraGpu: number | null
}

export type VoiceSettings = {
  enabled: boolean
  /** Interface feedback only; changing it never reloads recognition models. */
  dictationSounds: boolean
  stt: SttSettings; tts: TtsSettings
}

const DEFAULTS: VoiceSettings = {
  enabled: true,
  dictationSounds: true,
  stt: { nemotronGpu: null, nemotronLanguage: "auto" },
  tts: { voice: "aliya", volume: 90,
    autoSpeak: true, autoSpeakShortcut: "ctrl+alt+w",
    libraStyle: "light and cheerful",
    libraLanguage: "pt", libraPace: "fast",
    libraSeed: 0, libraTemperature: 0.5,
    libraGap: 0.3, libraSampleText: "Olá! Teste de leitura em voz alta concluído.",
    libraGpu: null,
  },
}
export const DEFAULT_SETTINGS: VoiceSettings = DEFAULTS

const SHORTCUT_PATTERN = /^(?:none|(?:(?:ctrl|mod|alt|shift)\+)+[a-z0-9])$/

type RecordLike = Record<string, unknown>

const isRecord = (value: unknown): value is RecordLike => typeof value === "object" && value !== null && !Array.isArray(value)

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback
}

function boundedNumber(value: unknown, low: number, high: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : fallback
}

function optionalGpuIndex(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null
}

function knownLanguage(value: unknown): SttSettings["nemotronLanguage"] {
  const match = NEMOTRON_LANGUAGE_OPTIONS.find((option) => option.value === value)
  return match ? match.value : DEFAULT_SETTINGS.stt.nemotronLanguage
}

function styleValue(value: unknown): LibraStyle {
  const match = LIBRA_STYLE_OPTIONS.find((option) => option.value === value)
  return match ? match.value : DEFAULT_SETTINGS.tts.libraStyle
}

function paceValue(style: LibraStyle, value: unknown): TtsSettings["libraPace"] {
  // Pace depends on a trained style; the empty style always resets it.
  if (style === "") return ""
  return value === "" || value === "slow" || value === "fast" ? value : DEFAULT_SETTINGS.tts.libraPace
}

function shortcutValue(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_SETTINGS.tts.autoSpeakShortcut
  // Ctrl+Alt+A belonged to the old default and now opens the read-last action.
  if (value === "ctrl+alt+a") return DEFAULT_SETTINGS.tts.autoSpeakShortcut
  return SHORTCUT_PATTERN.test(value) ? value : DEFAULT_SETTINGS.tts.autoSpeakShortcut
}

/** Rebuilds a complete, validated settings object from any stored value. */
export function normalizeSettings(stored: unknown): VoiceSettings {
  const source = isRecord(stored) ? stored : {}
  const stt = isRecord(source.stt) ? source.stt : {}
  const tts = isRecord(source.tts) ? source.tts : {}
  const libraStyle = styleValue(tts.libraStyle)
  const voice = LIBRA_VOICES.find((candidate) => candidate === tts.voice) ?? DEFAULT_SETTINGS.tts.voice
  const language = LIBRA_LANGUAGES.find((candidate) => candidate === tts.libraLanguage) ?? DEFAULT_SETTINGS.tts.libraLanguage
  return {
    enabled: boolOr(source.enabled, DEFAULT_SETTINGS.enabled),
    dictationSounds: boolOr(source.dictationSounds, DEFAULT_SETTINGS.dictationSounds),
    stt: { nemotronGpu: optionalGpuIndex(stt.nemotronGpu), nemotronLanguage: knownLanguage(stt.nemotronLanguage) },
    tts: { voice, volume: boundedNumber(tts.volume, 0, 100, DEFAULT_SETTINGS.tts.volume),
      autoSpeak: boolOr(tts.autoSpeak, DEFAULT_SETTINGS.tts.autoSpeak),
      autoSpeakShortcut: shortcutValue(tts.autoSpeakShortcut),
      libraStyle,
      libraLanguage: language,
      libraPace: paceValue(libraStyle, tts.libraPace),
      libraSeed: Number.isInteger(tts.libraSeed) ? boundedNumber(tts.libraSeed, 0, 2147483647, 0) : 0,
      libraTemperature: boundedNumber(tts.libraTemperature, 0.05, 2, DEFAULT_SETTINGS.tts.libraTemperature),
      libraGap: boundedNumber(tts.libraGap, 0, 10, DEFAULT_SETTINGS.tts.libraGap),
      libraSampleText: typeof tts.libraSampleText === "string" ? tts.libraSampleText.slice(0, 2000) : DEFAULT_SETTINGS.tts.libraSampleText,
      libraGpu: optionalGpuIndex(tts.libraGpu),
    },
  }
}
