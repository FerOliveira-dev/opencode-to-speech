"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/settings/schema.ts
var LIBRA_STYLE_OPTIONS = [
  { value: "", label: "Natural (sem modo)" },
  { value: "cheerful and upbeat", label: "Alegre e animada" },
  { value: "bright and happy", label: "Radiante e feliz" },
  { value: "light and cheerful", label: "Leve e alegre" },
  { value: "measured documentary narration", label: "Document\xE1rio medido" },
  { value: "clear and informative", label: "Claro e informativo" },
  { value: "calm, factual narration", label: "Calmo e factual" },
  { value: "warm and gentle", label: "Acolhedora e gentil" },
  { value: "soft and kind", label: "Acolhedora suave e gentil" },
  { value: "gentle, like a bedtime story", label: "Acolhedora como hist\xF3ria de dormir" },
  { value: "excited and energetic", label: "Animada e en\xE9rgica" },
  { value: "thrilled and lively", label: "Animada emocionada e viva" },
  { value: "bursting with excitement", label: "Animada transbordando de empolga\xE7\xE3o" },
  { value: "calm and soothing", label: "Calma e reconfortante" },
  { value: "relaxed and peaceful", label: "Calma relaxada e tranquila" },
  { value: "calm and steady", label: "Calma e firme" },
  { value: "serious and grave", label: "S\xE9ria e grave" },
  { value: "solemn and serious", label: "S\xE9ria solene" },
  { value: "grave and weighty", label: "S\xE9ria grave e pesada" },
  { value: "tender and intimate", label: "Carinhosa e \xEDntima" },
  { value: "loving and tender", label: "Carinhosa amorosa" },
  { value: "soft and affectionate", label: "Carinhosa suave e afetuosa" },
  { value: "dramatic storytelling", label: "Dram\xE1tica e narrativa" },
  { value: "animated and theatrical", label: "Dram\xE1tica teatral" },
  { value: "vivid, dramatic narration", label: "Dram\xE1tica v\xEDvida" },
  { value: "wry and amused", label: "Ir\xF4nica e divertida" },
  { value: "dry, ironic humor", label: "Ir\xF4nica de humor seco" },
  { value: "playfully sarcastic", label: "Ir\xF4nica brincalhona" },
  { value: "sad and subdued", label: "Triste e contida" },
  { value: "sorrowful and quiet", label: "Triste e silenciosa" },
  { value: "heavy with sadness", label: "Triste e pesada" },
  { value: "frightened and anxious", label: "Assustada e ansiosa" },
  { value: "nervous and afraid", label: "Assustada e nervosa" },
  { value: "fearful, trembling", label: "Assustada e tr\xEAmula" },
  { value: "whispering", label: "Sussurrada" },
  { value: "hushed, almost whispering", label: "Sussurrada baixa" },
  { value: "in a soft whisper", label: "Sussurrada suave" }
];
var LIBRA_STYLES = LIBRA_STYLE_OPTIONS.map((option) => option.value);
var LIBRA_VOICES = ["nina", "sofia", "aliya", "maya", "omar", "jon", "bob", "sam"];
var LIBRA_LANGUAGES = ["pt", "auto", "en", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur"];
var NEMOTRON_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Autom\xE1tico" },
  { value: "en-US", label: "Ingl\xEAs (Estados Unidos)" },
  { value: "en-GB", label: "Ingl\xEAs (Reino Unido)" },
  { value: "es-ES", label: "Espanhol (Espanha)" },
  { value: "es-US", label: "Espanhol (Estados Unidos)" },
  { value: "zh-CN", label: "Chin\xEAs (simplificado)" },
  { value: "zh-TW", label: "Chin\xEAs (tradicional)" },
  { value: "hi-IN", label: "Hindi" },
  { value: "ar-AR", label: "\xC1rabe" },
  { value: "fr-FR", label: "Franc\xEAs (Fran\xE7a)" },
  { value: "fr-CA", label: "Franc\xEAs (Canad\xE1)" },
  { value: "de-DE", label: "Alem\xE3o" },
  { value: "ja-JP", label: "Japon\xEAs" },
  { value: "ru-RU", label: "Russo" },
  { value: "pt-BR", label: "Portugu\xEAs (Brasil)" },
  { value: "pt-PT", label: "Portugu\xEAs (Portugal)" },
  { value: "ko-KR", label: "Coreano" },
  { value: "it-IT", label: "Italiano" },
  { value: "nl-NL", label: "Holand\xEAs" },
  { value: "pl-PL", label: "Polon\xEAs" },
  { value: "tr-TR", label: "Turco" },
  { value: "uk-UA", label: "Ucraniano" },
  { value: "ro-RO", label: "Romeno" },
  { value: "el-GR", label: "Grego" },
  { value: "cs-CZ", label: "Tcheco" },
  { value: "hu-HU", label: "H\xFAngaro" },
  { value: "sv-SE", label: "Sueco" },
  { value: "da-DK", label: "Dinamarqu\xEAs" },
  { value: "fi-FI", label: "Finland\xEAs" },
  { value: "no-NO", label: "Noruegu\xEAs" },
  { value: "nb-NO", label: "Noruegu\xEAs Bokm\xE5l" },
  { value: "nn-NO", label: "Noruegu\xEAs Nynorsk" },
  { value: "sk-SK", label: "Eslovaco" },
  { value: "hr-HR", label: "Croata" },
  { value: "bg-BG", label: "B\xFAlgaro" },
  { value: "lt-LT", label: "Lituano" },
  { value: "et-EE", label: "Estoniano" },
  { value: "lv-LV", label: "Let\xE3o" },
  { value: "sl-SI", label: "Esloveno" },
  { value: "th-TH", label: "Tailand\xEAs" },
  { value: "vi-VN", label: "Vietnamita" },
  { value: "id-ID", label: "Indon\xE9sio" },
  { value: "ms-MY", label: "Malaio" },
  { value: "bn-IN", label: "Bengali" },
  { value: "ur-PK", label: "Urdu" },
  { value: "fa-IR", label: "Persa" },
  { value: "ta-IN", label: "T\xE2mil" },
  { value: "te-IN", label: "Telugu" },
  { value: "mr-IN", label: "Marata" },
  { value: "gu-IN", label: "Guzerate" },
  { value: "kn-IN", label: "Canar\xEAs" },
  { value: "ml-IN", label: "Malaiala" },
  { value: "si-LK", label: "Cingal\xEAs" },
  { value: "ne-NP", label: "Nepal\xEAs" },
  { value: "km-KH", label: "Khmer" },
  { value: "sw-KE", label: "Sua\xEDli" },
  { value: "am-ET", label: "Am\xE1rico" },
  { value: "ha-NG", label: "Hau\xE7\xE1" },
  { value: "zu-ZA", label: "Zulu" },
  { value: "yo-NG", label: "Iorub\xE1" },
  { value: "ig-NG", label: "Igbo" },
  { value: "af-ZA", label: "Afric\xE2ner" },
  { value: "rw-RW", label: "Quiniaruanda" },
  { value: "so-SO", label: "Somali" },
  { value: "ny-MW", label: "Nianja" },
  { value: "ln-CD", label: "Lingala" },
  { value: "or-KE", label: "Oromo" },
  { value: "he-IL", label: "Hebraico" },
  { value: "ku-TR", label: "Curdo" },
  { value: "az-AZ", label: "Azerbaijano" },
  { value: "ka-GE", label: "Georgiano" },
  { value: "hy-AM", label: "Arm\xEAnio" },
  { value: "uz-UZ", label: "Uzbeque" },
  { value: "tg-TJ", label: "Tajique" },
  { value: "ky-KG", label: "Quirguiz" },
  { value: "qu-PE", label: "Qu\xEDchua" },
  { value: "ay-BO", label: "Aimar\xE1" },
  { value: "gn-PY", label: "Guarani" },
  { value: "nah-MX", label: "N\xE1uatle" },
  { value: "mi-NZ", label: "Maori" },
  { value: "haw-US", label: "Havaiano" },
  { value: "sm-WS", label: "Samoano" },
  { value: "to-TO", label: "Tongan\xEAs" },
  { value: "mt-MT", label: "Malt\xEAs" }
];
var DEFAULTS = {
  enabled: true,
  dictationSounds: true,
  stt: { nemotronGpu: null, nemotronLanguage: "auto" },
  tts: {
    voice: "aliya",
    volume: 90,
    autoSpeak: true,
    autoSpeakShortcut: "ctrl+alt+w",
    libraStyle: "cheerful and upbeat",
    libraLanguage: "pt",
    libraPace: "fast",
    libraSeed: 0,
    libraTemperature: 0.5,
    libraGap: 0,
    libraSampleText: "Ol\xE1! Teste de leitura em voz alta conclu\xEDdo.",
    libraGpu: null
  }
};
var DEFAULT_SETTINGS = DEFAULTS;
var SHORTCUT_PATTERN = /^(?:none|(?:(?:ctrl|mod|alt|shift)\+)+[a-z0-9])$/;
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function boolOr(value, fallback2) {
  return typeof value === "boolean" ? value : fallback2;
}
function boundedNumber(value, low, high, fallback2) {
  return typeof value === "number" && Number.isFinite(value) && value >= low && value <= high ? value : fallback2;
}
function optionalGpuIndex(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}
function knownLanguage(value) {
  const match = NEMOTRON_LANGUAGE_OPTIONS.find((option) => option.value === value);
  return match ? match.value : DEFAULT_SETTINGS.stt.nemotronLanguage;
}
function styleValue(value) {
  const match = LIBRA_STYLE_OPTIONS.find((option) => option.value === value);
  return match ? match.value : DEFAULT_SETTINGS.tts.libraStyle;
}
function paceValue(style, value) {
  if (style === "") return "";
  return value === "" || value === "slow" || value === "fast" ? value : DEFAULT_SETTINGS.tts.libraPace;
}
function shortcutValue(value) {
  if (typeof value !== "string") return DEFAULT_SETTINGS.tts.autoSpeakShortcut;
  if (value === "ctrl+alt+a") return DEFAULT_SETTINGS.tts.autoSpeakShortcut;
  return SHORTCUT_PATTERN.test(value) ? value : DEFAULT_SETTINGS.tts.autoSpeakShortcut;
}
function normalizeSettings(stored) {
  const source = isRecord(stored) ? stored : {};
  const stt = isRecord(source.stt) ? source.stt : {};
  const tts = isRecord(source.tts) ? source.tts : {};
  const libraStyle = styleValue(tts.libraStyle);
  const voice = LIBRA_VOICES.find((candidate) => candidate === tts.voice) ?? DEFAULT_SETTINGS.tts.voice;
  const language = LIBRA_LANGUAGES.find((candidate) => candidate === tts.libraLanguage) ?? DEFAULT_SETTINGS.tts.libraLanguage;
  return {
    enabled: boolOr(source.enabled, DEFAULT_SETTINGS.enabled),
    dictationSounds: boolOr(source.dictationSounds, DEFAULT_SETTINGS.dictationSounds),
    stt: { nemotronGpu: optionalGpuIndex(stt.nemotronGpu), nemotronLanguage: knownLanguage(stt.nemotronLanguage) },
    tts: {
      voice,
      volume: boundedNumber(tts.volume, 0, 100, DEFAULT_SETTINGS.tts.volume),
      autoSpeak: boolOr(tts.autoSpeak, DEFAULT_SETTINGS.tts.autoSpeak),
      autoSpeakShortcut: shortcutValue(tts.autoSpeakShortcut),
      libraStyle,
      libraLanguage: language,
      libraPace: paceValue(libraStyle, tts.libraPace),
      libraSeed: Number.isInteger(tts.libraSeed) ? boundedNumber(tts.libraSeed, 0, 2147483647, 0) : 0,
      libraTemperature: boundedNumber(tts.libraTemperature, 0.05, 2, DEFAULT_SETTINGS.tts.libraTemperature),
      libraGap: boundedNumber(tts.libraGap, 0, 10, DEFAULT_SETTINGS.tts.libraGap),
      libraSampleText: typeof tts.libraSampleText === "string" ? tts.libraSampleText.slice(0, 2e3) : DEFAULT_SETTINGS.tts.libraSampleText,
      libraGpu: optionalGpuIndex(tts.libraGpu)
    }
  };
}

// gui/locales/en.json
var en_default = {
  "command.dictate": "Dictate text into a message",
  "command.dictate-and-send": "Dictate and send a message",
  "command.read-aloud": "Read the latest reply aloud",
  "command.readLastOrStop": "Read the last reply or stop playback",
  "command.dictationEnter": "Start dictation or transcribe and send",
  "command.pause-resume": "Pause or resume speaking",
  "command.toggle-autospeak": "Turn auto read-aloud on or off",
  "command.liveDictation": "Live dictation ({{engine}})",
  "settings.title": "Voice",
  "settings.description": "Local continuous dictation (Nemotron) and local read-aloud (Libra TTS) for the composer and session replies.",
  "pill.dictate": "Dictate",
  "settings.pluginSection": "Voice plugin",
  "settings.nemotronSection": "Local dictation (Nemotron)",
  "settings.libraSection": "Local read-aloud (Libra TTS)",
  "settings.enabled.title": "Enable the voice plugin",
  "settings.enabled.description": "Starts the local models with OpenCode and keeps them in memory. Disabling turns off dictation and playback and releases their memory.",
  "settings.sounds.title": "Dictation sounds",
  "settings.sounds.description": "Signals for starting, sending, keeping a transcript, cancelling and errors. Does not change read-aloud playback.",
  "settings.sounds.enable": "Enable dictation sounds",
  "settings.nemotronGpu.title": "Nemotron GPU",
  "settings.nemotronGpu.description": "CUDA device used by the local Nemotron model. Automatic uses the default CUDA GPU.",
  "settings.libraGpu.title": "Libra GPU",
  "settings.libraGpu.description": "CUDA device used by the local Libra model. Automatic uses the default CUDA GPU.",
  "settings.sttLanguage.title": "Dictation language",
  "settings.sttLanguage.description": "Language hint for Nemotron. Automatic uses the model's detection.",
  "settings.microphone.title": "Microphone",
  "settings.microphone.description": "Verify the microphone input level before starting dictation.",
  "settings.testMicrophone": "Check microphone",
  "settings.stopTest": "End microphone check",
  "settings.voice.title": "Voice",
  "settings.voice.description": "Eight Libra voice presets. A single resident model, with offline synthesis and streaming.",
  "settings.voice.label": "Libra TTS voice",
  "settings.style.title": "Voice mode",
  "settings.style.description": "Libra's own style, without audio filters. Each option uses a trained instruction from the model; variations change timbre and delivery.",
  "settings.style.label": "Libra TTS mode",
  "settings.ttsLanguage.title": "Language",
  "settings.ttsLanguage.description": "Portuguese uses PT-BR preparation. Automatic uses Libra's detection; Latin text is treated as English.",
  "settings.ttsLanguage.label": "Libra language",
  "settings.pace.title": "Libra pace",
  "settings.pace.description": "Slow or fast requires a style. This does not change player speed.",
  "settings.pace.label": "Libra pace",
  "settings.seed.title": "Seed",
  "settings.seed.description": "An integer from 0 to 2147483647. The same seed, text and parameters reproduce the generation.",
  "settings.seed.label": "Libra seed",
  "settings.temperature.title": "Temperature",
  "settings.temperature.description": "From 0.05 to 2.0. Model default: 0.5.",
  "settings.temperature.label": "Libra temperature",
  "settings.gap.title": "Gap between phrases",
  "settings.gap.description": "Silence in seconds between utterances, from 0 to 10. Default: 0 seconds.",
  "settings.gap.label": "Libra gap",
  "settings.sample.title": "Test text",
  "settings.sample.description": "Up to 2000 characters in this field. Automatic read-aloud continues using the full reply text.",
  "settings.sample.label": "Libra test text",
  "settings.volume.title": "Volume",
  "settings.volume.description": "Plugin only: 0% mutes and 100% keeps the original audio, without amplification. Does not change computer volume.",
  "settings.volume.label": "Plugin volume",
  "settings.autoRead.title": "Automatic read-aloud",
  "settings.autoRead.description": "Reads intermediate and final messages in open tabs, in a single queue. Switching tabs does not interrupt playback.",
  "settings.test.title": "Test",
  "settings.test.description": "Listen to a short sample using the current voice.",
  "settings.test.button": "Listen to sample",
  "settings.remoteNotice": "Read-aloud, dictation and voice settings need a session on the local machine.",
  "options.auto": "Automatic",
  "options.original": "Original",
  "options.slow": "Slow",
  "options.fast": "Fast",
  "options.portuguese": "Portuguese",
  "libraLanguages.pt": "Portuguese",
  "libraLanguages.en": "English",
  "libraLanguages.de": "German",
  "libraLanguages.fr": "French",
  "libraLanguages.es": "Spanish",
  "libraLanguages.it": "Italian",
  "libraLanguages.ru": "Russian",
  "libraLanguages.ja": "Japanese",
  "libraLanguages.ko": "Korean",
  "libraLanguages.zh": "Chinese",
  "libraLanguages.hi": "Hindi",
  "libraLanguages.pa": "Punjabi",
  "libraLanguages.ar": "Arabic",
  "libraLanguages.id": "Indonesian",
  "libraLanguages.bn": "Bengali",
  "libraLanguages.ur": "Urdu",
  "options.seconds": "{{value}} s",
  "options.unavailableGpu": "GPU {{index}} (unavailable)",
  "models.libra.title": "Libra TTS model",
  "models.libra.description": "Read-aloud with eight voices. About 1 GB of models, plus dependencies.",
  "models.nemotron.title": "Nemotron model",
  "models.nemotron.description": "Official NVIDIA 0.6B checkpoint (about 2.55 GB), with PyTorch and Transformers. Linux: CUDA. Mac Apple Silicon: MPS when available, otherwise CPU. Continuous streaming dictation with local final punctuation.",
  "models.installed": "Installed.",
  "models.notInstalled": "Not installed.",
  "models.install": "Install model",
  "models.use": "Use",
  "models.retry": "Try again",
  "models.cancel": "Cancel",
  "models.cancelling": "Cancelling\u2026",
  "models.refresh": "Refresh",
  "models.details": "Details",
  "models.hideDetails": "Hide details",
  "models.checking": "Checking installation\u2026",
  "models.unsupported": "Installation is available on Apple Silicon Mac and Linux x64.",
  "models.otherInstalling": "Wait for the installation in progress.",
  "models.otherInstallingReady": "Installed. Another installation is in progress.",
  "models.installFailed": "Installation failed: {{error}}",
  "dictation.dictate": "Dictate",
  "dictation.send": "Transcribe and send",
  "dictation.keep": "Keep text",
  "dictation.keepHelp": "Stop dictation and keep the text without sending",
  "dictation.cancelRecording": "Cancel recording",
  "dictation.cancelLoading": "Cancel loading",
  "dictation.retry": "Try again",
  "dictation.discard": "Discard audio",
  "dictation.returnToConversation": "Return to the original conversation",
  "dictation.recording": "Continuous dictation \u2014 {{engine}}",
  "dictation.microphoneActive": "Microphone active \u2014 {{engine}}",
  "dictation.loading": "Loading {{engine}}",
  "dictation.preparing": "Preparing continuous capture \u2014 allow microphone access if requested",
  "dictation.finishing": "Finishing dictation",
  "dictation.transcriptReady": "Transcript ready",
  "dictation.sent": "Dictation sent",
  "dictation.readyToFinish": "Transcript ready \u2014 send or finish without sending",
  "dictation.failedPartial": "Failed \u2014 partial text kept",
  "reading.lastReply": "Read the last reply",
  "reading.thisReply": "Read this reply",
  "reading.stopAll": "Stop all playback",
  "reading.stop": "Stop playback",
  "reading.cancelPreparing": "Cancel playback preparation",
  "reading.queued": "In the playback queue. Click to cancel",
  "reading.enableAuto": "Enable auto read-aloud",
  "reading.disableAuto": "Disable auto read-aloud",
  "reading.playing": "Playing",
  "reading.playingReply": "Playing reply",
  "errors.unknown": "unknown",
  "errors.save": "Could not save voice settings: {{error}}",
  "errors.tts": "TTS error: {{error}}",
  "errors.installStatus": "Could not refresh the installation: {{error}}",
  "errors.replyUnavailable": "The selected reply is not available for playback.",
  "errors.noReply": "No assistant response available to read yet",
  "errors.enqueueReply": "Could not add this reply to the playback queue.",
  "errors.audioPreparation": "Could not prepare audio streaming.",
  "errors.reading": "Could not play aloud: {{error}}",
  "errors.readingInterrupted": "Playback interrupted",
  "errors.pcmControl": "Could not control the PCM player.",
  "errors.nativePlayback": "The native player could not play the audio stream.",
  "errors.audioProcess": "OpenCode did not provide the supervised audio process.",
  "errors.pcm": "PCM player failure.",
  "errors.audioIncomplete": "The audio player finished without completing the audio ({{code}}).",
  "errors.chatEdited": "The chat text was edited during dictation. The transcript was kept in the preview.",
  "errors.capture": "Capture failure",
  "errors.recognizerChanged": "The recognizer changed an already confirmed segment",
  "errors.noSpeech": "No speech recognized. The partial text was kept.",
  "errors.microphoneStart": "The microphone did not confirm the start. The draft was kept; try again.",
  "errors.captureFinished": "Capture ended without a final transcript (exit {{code}}, {{count}} events). {{diagnostics}}",
  "errors.noSpeechToSend": "No recognized speech to send. The draft was kept.",
  "errors.returnToSend": "Return to the original conversation to send the dictation",
  "errors.returnToRecover": "Return to the original conversation to recover the transcript",
  "errors.previousRecording": "The previous recording was kept. Copy the preview or discard it before starting another.",
  "errors.microphoneUnavailable": "Microphone unavailable in this window",
  "errors.remoteSession": "Voice unavailable in remote sessions.",
  "styles.cheerful and upbeat": "Cheerful and upbeat",
  "styles.bright and happy": "Bright and happy",
  "styles.light and cheerful": "Light and cheerful",
  "styles.measured documentary narration": "Measured documentary narration",
  "styles.clear and informative": "Clear and informative",
  "styles.calm, factual narration": "Calm, factual narration",
  "styles.warm and gentle": "Warm and gentle",
  "styles.soft and kind": "Soft and kind",
  "styles.gentle, like a bedtime story": "Gentle, like a bedtime story",
  "styles.excited and energetic": "Excited and energetic",
  "styles.thrilled and lively": "Thrilled and lively",
  "styles.bursting with excitement": "Bursting with excitement",
  "styles.calm and soothing": "Calm and soothing",
  "styles.relaxed and peaceful": "Relaxed and peaceful",
  "styles.calm and steady": "Calm and steady",
  "styles.serious and grave": "Serious and grave",
  "styles.solemn and serious": "Solemn and serious",
  "styles.grave and weighty": "Grave and weighty",
  "styles.tender and intimate": "Tender and intimate",
  "styles.loving and tender": "Loving and tender",
  "styles.soft and affectionate": "Soft and affectionate",
  "styles.dramatic storytelling": "Dramatic storytelling",
  "styles.animated and theatrical": "Animated and theatrical",
  "styles.vivid, dramatic narration": "Vivid, dramatic narration",
  "styles.wry and amused": "Wry and amused",
  "styles.dry, ironic humor": "Dry, ironic humor",
  "styles.playfully sarcastic": "Playfully sarcastic",
  "styles.sad and subdued": "Sad and subdued",
  "styles.sorrowful and quiet": "Sorrowful and quiet",
  "styles.heavy with sadness": "Heavy with sadness",
  "styles.frightened and anxious": "Frightened and anxious",
  "styles.nervous and afraid": "Nervous and afraid",
  "styles.fearful, trembling": "Fearful, trembling",
  "styles.whispering": "Whispering",
  "styles.hushed, almost whispering": "Hushed, almost whispering",
  "styles.in a soft whisper": "In a soft whisper",
  "messages.noReply": "No assistant response available to read yet",
  "reading.autoSpeakOn": "Automatic read-aloud on",
  "reading.autoSpeakOff": "Automatic read-aloud off",
  "options.autoGpu": "Automatic",
  "styles.natural": "Natural (no mode)",
  "dictation.sendHelp": "Transcribe and send a message"
};

// gui/locales/pt-BR.json
var pt_BR_default = {
  "command.dictate": "Ditar mensagem",
  "command.dictate-and-send": "Ditar e enviar mensagem",
  "command.read-aloud": "Ler em voz alta a \xFAltima resposta",
  "command.readLastOrStop": "Ouvir \xFAltima resposta ou parar leitura",
  "command.dictationEnter": "Iniciar ditado ou transcrever e enviar",
  "command.pause-resume": "Pausar ou retomar leitura",
  "command.toggle-autospeak": "Ligar ou desligar leitura autom\xE1tica",
  "command.liveDictation": "Ditado ao vivo ({{engine}})",
  "settings.title": "Voz",
  "settings.description": "Ditado cont\xEDnuo local (Nemotron) e leitura em voz alta local (Libra TTS) para o campo de mensagem e as respostas das sess\xF5es.",
  "pill.dictate": "Ditar",
  "settings.pluginSection": "Plugin de voz",
  "settings.nemotronSection": "Nemotron local (ditado)",
  "settings.libraSection": "Libra TTS (leitura em voz alta)",
  "settings.enabled.title": "Ativar plugin de voz",
  "settings.enabled.description": "Inicia os modelos locais com o OpenCode e os mant\xE9m em mem\xF3ria. Ao desativar, o ditado e a leitura s\xE3o desligados e a mem\xF3ria \xE9 liberada.",
  "settings.sounds.title": "Sons do ditado",
  "settings.sounds.description": "Sinais ao iniciar, enviar, manter a transcri\xE7\xE3o, cancelar ou ocorrer um erro. N\xE3o altera a leitura em voz alta.",
  "settings.sounds.enable": "Ativar sons do ditado",
  "settings.nemotronGpu.title": "GPU do Nemotron",
  "settings.nemotronGpu.description": "Dispositivo CUDA usado pelo Nemotron local. Autom\xE1tica usa a GPU padr\xE3o do CUDA.",
  "settings.libraGpu.title": "GPU do Libra",
  "settings.libraGpu.description": "Dispositivo CUDA usado pelo Libra TTS. Autom\xE1tica usa a GPU padr\xE3o do CUDA.",
  "settings.sttLanguage.title": "Idioma do ditado",
  "settings.sttLanguage.description": "Idioma sugerido ao Nemotron; o modo autom\xE1tico usa a detec\xE7\xE3o do modelo.",
  "settings.microphone.title": "Microfone",
  "settings.microphone.description": "Confira o n\xEDvel de entrada antes de ditar.",
  "settings.testMicrophone": "Testar microfone",
  "settings.stopTest": "Parar teste",
  "settings.voice.title": "Voz",
  "settings.voice.description": "Oito presets do Libra. Um \xFAnico modelo residente, com s\xEDntese offline e streaming.",
  "settings.voice.label": "Voz Libra TTS",
  "settings.style.title": "Modo da voz",
  "settings.style.description": "Estilo pr\xF3prio do Libra, sem filtros no \xE1udio. Cada op\xE7\xE3o usa uma instru\xE7\xE3o treinada do modelo; as varia\xE7\xF5es mudam o timbre e a entrega.",
  "settings.style.label": "Modo Libra TTS",
  "settings.ttsLanguage.title": "Idioma",
  "settings.ttsLanguage.description": "Portugu\xEAs mant\xE9m a normaliza\xE7\xE3o PT-BR. Auto usa a detec\xE7\xE3o do Libra; texto latino \xE9 tratado como ingl\xEAs.",
  "settings.ttsLanguage.label": "Idioma Libra",
  "settings.pace.title": "Ritmo do Libra",
  "settings.pace.description": "Slow ou fast exigem um estilo. N\xE3o \xE9 altera\xE7\xE3o de velocidade do player.",
  "settings.pace.label": "Ritmo Libra",
  "settings.seed.title": "Seed",
  "settings.seed.description": "Inteiro de 0 a 2147483647. Mesma seed, texto e par\xE2metros reproduzem a gera\xE7\xE3o.",
  "settings.seed.label": "Seed Libra",
  "settings.temperature.title": "Temperatura",
  "settings.temperature.description": "De 0,05 a 2,0. Padr\xE3o do modelo: 0,5.",
  "settings.temperature.label": "Temperatura Libra",
  "settings.gap.title": "Intervalo entre frases",
  "settings.gap.description": "Sil\xEAncio em segundos entre enunciados, de 0 a 10. Padr\xE3o: 0 segundos.",
  "settings.gap.label": "Gap Libra",
  "settings.sample.title": "Texto para testar",
  "settings.sample.description": "At\xE9 2000 caracteres neste campo. A leitura autom\xE1tica continua usando o texto da resposta completa.",
  "settings.sample.label": "Texto de teste Libra",
  "settings.volume.title": "Volume",
  "settings.volume.description": "Somente o plugin: 0% silencia e 100% mant\xE9m o \xE1udio original, sem amplifica\xE7\xE3o. N\xE3o altera o volume do computador.",
  "settings.volume.label": "Volume do plugin",
  "settings.autoRead.title": "Leitura autom\xE1tica",
  "settings.autoRead.description": "L\xEA mensagens intermedi\xE1rias e finais das abas abertas, em uma fila \xFAnica. Trocar de aba n\xE3o interrompe a leitura.",
  "settings.test.title": "Teste",
  "settings.test.description": "Ou\xE7a uma amostra curta com a voz atual.",
  "settings.test.button": "Ouvir amostra",
  "settings.remoteNotice": "Leitura em voz alta, ditado e configura\xE7\xF5es de voz exigem uma sess\xE3o na m\xE1quina local.",
  "options.auto": "Autom\xE1tico",
  "options.original": "Original",
  "options.slow": "Lento (slow)",
  "options.fast": "R\xE1pido (fast)",
  "options.portuguese": "Portugu\xEAs",
  "libraLanguages.pt": "Portugu\xEAs",
  "libraLanguages.en": "Ingl\xEAs",
  "libraLanguages.de": "Alem\xE3o",
  "libraLanguages.fr": "Franc\xEAs",
  "libraLanguages.es": "Espanhol",
  "libraLanguages.it": "Italiano",
  "libraLanguages.ru": "Russo",
  "libraLanguages.ja": "Japon\xEAs",
  "libraLanguages.ko": "Coreano",
  "libraLanguages.zh": "Chin\xEAs",
  "libraLanguages.hi": "Hindi",
  "libraLanguages.pa": "Panjabi",
  "libraLanguages.ar": "\xC1rabe",
  "libraLanguages.id": "Indon\xE9sio",
  "libraLanguages.bn": "Bengali",
  "libraLanguages.ur": "Urdu",
  "options.seconds": "{{value}} s",
  "options.unavailableGpu": "GPU {{index}} (indispon\xEDvel)",
  "models.libra.title": "Modelo Libra TTS",
  "models.libra.description": "Leitura em voz alta, com oito vozes. Cerca de 1 GB de modelos, al\xE9m das depend\xEAncias.",
  "models.nemotron.title": "Modelo Nemotron",
  "models.nemotron.description": "Checkpoint oficial NVIDIA 0,6B (cerca de 2,55 GB), com PyTorch e Transformers. Linux: CUDA. Mac Apple Silicon: MPS quando dispon\xEDvel, sen\xE3o CPU. Ditado cont\xEDnuo em streaming com pontua\xE7\xE3o final local.",
  "models.installed": "Instalado.",
  "models.notInstalled": "N\xE3o instalado.",
  "models.install": "Instalar modelo",
  "models.use": "Usar",
  "models.retry": "Tentar novamente",
  "models.cancel": "Cancelar",
  "models.cancelling": "Cancelando\u2026",
  "models.refresh": "Atualizar",
  "models.details": "Detalhes",
  "models.hideDetails": "Ocultar detalhes",
  "models.checking": "Verificando instala\xE7\xE3o\u2026",
  "models.unsupported": "Instala\xE7\xE3o dispon\xEDvel no Mac Apple Silicon e Linux x64.",
  "models.otherInstalling": "Aguarde a instala\xE7\xE3o em andamento.",
  "models.otherInstallingReady": "Instalado. Outra instala\xE7\xE3o est\xE1 em andamento.",
  "models.installFailed": "Falha na instala\xE7\xE3o: {{error}}",
  "dictation.dictate": "Ditar",
  "dictation.send": "Transcrever e enviar",
  "dictation.keep": "Manter texto",
  "dictation.keepHelp": "Parar o ditado e manter o texto sem enviar",
  "dictation.cancelRecording": "Cancelar grava\xE7\xE3o",
  "dictation.cancelLoading": "Cancelar carregamento",
  "dictation.retry": "Tentar novamente",
  "dictation.discard": "Descartar \xE1udio",
  "dictation.returnToConversation": "Volte \xE0 conversa original",
  "dictation.recording": "Ditado cont\xEDnuo \u2014 {{engine}}",
  "dictation.microphoneActive": "Microfone ativo \u2014 {{engine}}",
  "dictation.loading": "Carregando {{engine}}",
  "dictation.preparing": "Preparando captura cont\xEDnua \u2014 autorize o microfone se solicitado",
  "dictation.finishing": "Finalizando ditado",
  "dictation.transcriptReady": "Transcri\xE7\xE3o pronta",
  "dictation.sent": "Ditado enviado",
  "dictation.readyToFinish": "Transcri\xE7\xE3o pronta \u2014 envie ou finalize sem enviar",
  "dictation.failedPartial": "Falha \u2014 texto parcial mantido",
  "reading.lastReply": "Ouvir \xFAltima resposta",
  "reading.thisReply": "Ouvir esta resposta",
  "reading.stopAll": "Parar toda a leitura",
  "reading.stop": "Parar leitura",
  "reading.cancelPreparing": "Cancelar prepara\xE7\xE3o da leitura",
  "reading.queued": "Na fila de leitura. Clique para cancelar",
  "reading.enableAuto": "Ligar leitura autom\xE1tica",
  "reading.disableAuto": "Desligar leitura autom\xE1tica",
  "reading.playing": "Lendo",
  "reading.playingReply": "Lendo resposta",
  "errors.unknown": "desconhecido",
  "errors.save": "N\xE3o foi poss\xEDvel salvar as configura\xE7\xF5es de voz: {{error}}",
  "errors.tts": "Erro no TTS: {{error}}",
  "errors.installStatus": "N\xE3o foi poss\xEDvel atualizar a instala\xE7\xE3o: {{error}}",
  "errors.replyUnavailable": "A resposta selecionada n\xE3o est\xE1 dispon\xEDvel para leitura.",
  "errors.noReply": "Nenhuma resposta do assistente para ler",
  "errors.enqueueReply": "N\xE3o foi poss\xEDvel adicionar esta resposta \xE0 fila de leitura.",
  "errors.audioPreparation": "N\xE3o foi poss\xEDvel preparar o streaming de \xE1udio.",
  "errors.reading": "N\xE3o foi poss\xEDvel ler em voz alta: {{error}}",
  "errors.readingInterrupted": "Leitura interrompida",
  "errors.pcmControl": "N\xE3o foi poss\xEDvel controlar o player PCM.",
  "errors.nativePlayback": "O player nativo n\xE3o conseguiu reproduzir o streaming de \xE1udio.",
  "errors.audioProcess": "O OpenCode n\xE3o disponibilizou o processo supervisionado de \xE1udio.",
  "errors.pcm": "Falha no player PCM.",
  "errors.audioIncomplete": "O player de \xE1udio terminou sem concluir o \xE1udio ({{code}}).",
  "errors.chatEdited": "O texto do chat foi editado durante o ditado. A transcri\xE7\xE3o foi mantida na pr\xE9via.",
  "errors.capture": "Falha no capturador",
  "errors.recognizerChanged": "O reconhecedor alterou um trecho j\xE1 confirmado",
  "errors.noSpeech": "Nenhuma fala reconhecida. O texto parcial foi mantido.",
  "errors.microphoneStart": "O microfone n\xE3o confirmou o in\xEDcio. O rascunho foi mantido; tente novamente.",
  "errors.captureFinished": "A captura terminou sem a transcri\xE7\xE3o final (sa\xEDda {{code}}, {{count}} eventos). {{diagnostics}}",
  "errors.noSpeechToSend": "Nenhuma fala reconhecida para enviar. O rascunho foi mantido.",
  "errors.returnToSend": "Volte \xE0 conversa original para enviar o ditado",
  "errors.returnToRecover": "Volte \xE0 conversa original para recuperar a transcri\xE7\xE3o",
  "errors.previousRecording": "A grava\xE7\xE3o anterior foi mantida. Copie a pr\xE9via ou descarte antes de iniciar outra.",
  "errors.microphoneUnavailable": "Microfone indispon\xEDvel nesta janela",
  "errors.remoteSession": "Voz indispon\xEDvel em sess\xE3o remota.",
  "styles.cheerful and upbeat": "Alegre e animada",
  "styles.bright and happy": "Radiante e feliz",
  "styles.light and cheerful": "Leve e alegre",
  "styles.measured documentary narration": "Document\xE1rio medido",
  "styles.clear and informative": "Claro e informativo",
  "styles.calm, factual narration": "Calmo e factual",
  "styles.warm and gentle": "Acolhedora e gentil",
  "styles.soft and kind": "Acolhedora suave e gentil",
  "styles.gentle, like a bedtime story": "Acolhedora como hist\xF3ria de dormir",
  "styles.excited and energetic": "Animada e en\xE9rgica",
  "styles.thrilled and lively": "Animada emocionada e viva",
  "styles.bursting with excitement": "Animada transbordando de empolga\xE7\xE3o",
  "styles.calm and soothing": "Calma e reconfortante",
  "styles.relaxed and peaceful": "Calma relaxada e tranquila",
  "styles.calm and steady": "Calma e firme",
  "styles.serious and grave": "S\xE9ria e grave",
  "styles.solemn and serious": "S\xE9ria solene",
  "styles.grave and weighty": "S\xE9ria grave e pesada",
  "styles.tender and intimate": "Carinhosa e \xEDntima",
  "styles.loving and tender": "Carinhosa amorosa",
  "styles.soft and affectionate": "Carinhosa suave e afetuosa",
  "styles.dramatic storytelling": "Dram\xE1tica e narrativa",
  "styles.animated and theatrical": "Dram\xE1tica teatral",
  "styles.vivid, dramatic narration": "Dram\xE1tica v\xEDvida",
  "styles.wry and amused": "Ir\xF4nica e divertida",
  "styles.dry, ironic humor": "Ir\xF4nica de humor seco",
  "styles.playfully sarcastic": "Ir\xF4nica brincalhona",
  "styles.sad and subdued": "Triste e contida",
  "styles.sorrowful and quiet": "Triste e silenciosa",
  "styles.heavy with sadness": "Triste e pesada",
  "styles.frightened and anxious": "Assustada e ansiosa",
  "styles.nervous and afraid": "Assustada e nervosa",
  "styles.fearful, trembling": "Assustada e tr\xEAmula",
  "styles.whispering": "Sussurrada",
  "styles.hushed, almost whispering": "Sussurrada baixa",
  "styles.in a soft whisper": "Sussurrada suave",
  "messages.noReply": "Nenhuma resposta do assistente para ler",
  "reading.autoSpeakOn": "Leitura autom\xE1tica ligada",
  "reading.autoSpeakOff": "Leitura autom\xE1tica desligada",
  "options.autoGpu": "Autom\xE1tica",
  "styles.natural": "Natural (sem modo)",
  "dictation.sendHelp": "Transcrever e enviar mensagem"
};

// src/ui/i18n.ts
var catalogs = { en: { ...en_default }, "pt-BR": { ...pt_BR_default } };
var fallback = en_default;
var bundled = new Set(Object.keys(fallback));
function localeTag(locale) {
  if (typeof locale === "string") return locale.trim();
  if (locale && typeof locale === "object") {
    for (const field of ["tag", "id", "locale", "language", "code"]) {
      const value = locale[field];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return "";
}
function interfaceLanguage(locale) {
  const tag = localeTag(locale).toLowerCase();
  return /^pt(?:[-_]|$)/i.test(tag) ? "pt-BR" : "en";
}
function resolveI18n(ctx, S) {
  try {
    if (S?.I18n) return S.I18n;
  } catch {
  }
  try {
    if (typeof ctx?.GetService === "function") return ctx.GetService("I18n");
  } catch {
  }
  return void 0;
}
function hostLocale(I18n) {
  try {
    if (typeof I18n?.Locale === "function") return I18n.Locale();
    if (typeof I18n?.locale === "function") return I18n.locale();
  } catch {
  }
  return "";
}
function translateWith(I18n, key, values) {
  const language = interfaceLanguage(hostLocale(I18n));
  let text;
  try {
    const host = typeof I18n?.T === "function" ? I18n.T(key, values) : void 0;
    if (typeof host === "string" && host !== key) text = host;
  } catch {
  }
  const mine = catalogs[language][key] ?? (bundled.has(key) ? fallback[key] : void 0);
  if (text === void 0 || language !== "en" && mine !== void 0 && text === fallback[key]) text = mine;
  if (text === void 0) return key;
  return text.replace(/\{\{(\w+)\}\}/g, (match, name) => {
    const value = values?.[name];
    return value === void 0 ? match : String(value);
  });
}
function installLocaleInvalidation(I18n, signal) {
  let current = localeTag(hostLocale(I18n));
  const changed = () => {
    const next = localeTag(hostLocale(I18n));
    if (next === current) return;
    current = next;
    signal.Fire();
  };
  let connection;
  try {
    connection = I18n?.Changed?.Connect(changed);
  } catch {
  }
  return () => {
    try {
      connection?.Disconnect();
    } catch {
    }
  };
}

// src/ui/remote.ts
var LOCAL_SERVER_KEYS = /* @__PURE__ */ new Set(["local", "sidecar"]);
function normalizeID(serverID) {
  return typeof serverID === "string" ? serverID.trim() : "";
}
function isServerRemote(S, serverID) {
  const id = normalizeID(serverID);
  if (!id || LOCAL_SERVER_KEYS.has(id)) return false;
  try {
    const ref = S?.Servers?.get?.(id);
    if (ref && typeof ref.local === "boolean") return !ref.local;
  } catch {
  }
  return true;
}
function currentServerID(S) {
  try {
    const routed = S?.Sessions?.Routed?.();
    if (routed?.id) return normalizeID(routed.serverId);
    const tab = S?.Tabs?.List?.().find((item) => item.active);
    return normalizeID(tab?.server);
  } catch {
  }
  return "";
}
function isRemoteSession(S) {
  return isServerRemote(S, currentServerID(S));
}
function rpcReachesRemote(S, opts) {
  const explicit = normalizeID(opts?.server);
  if (explicit) return isServerRemote(S, explicit);
  return isRemoteSession(S);
}
function onServerEvents(S, prefix, callback) {
  for (const options of [{ server: "*" }, void 0]) {
    try {
      const signal = options ? S?.Server?.OnEvent?.(prefix, options) : S?.Server?.OnEvent?.(prefix);
      if (signal && typeof signal.Connect === "function") return signal.Connect(callback);
      return null;
    } catch {
    }
  }
  return null;
}

// src/ui/runtime.ts
var plugin = require("@opencode/plugin");
var ui = require("@opencode/ui");
function defaults() {
  return normalizeSettings({ ...DEFAULT_SETTINGS, stt: { ...DEFAULT_SETTINGS.stt }, tts: { ...DEFAULT_SETTINGS.tts } });
}
async function base64ToBytes(text, signal) {
  signal?.throwIfAborted();
  const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4) - padding);
  const chunkSize = 4096;
  let written = 0;
  for (let offset = 0; offset < text.length; offset += chunkSize) {
    await task.wait();
    signal?.throwIfAborted();
    const binary = atob(text.slice(offset, offset + chunkSize));
    for (let index = 0; index < binary.length; index++) bytes[written++] = binary.charCodeAt(index);
  }
  return bytes;
}
function errorMessage(error) {
  if (!error) return "Erro desconhecido";
  if (typeof error === "string") return error;
  const value = error;
  if (typeof value.message === "string" && value.message) return value.message;
  if (typeof value.data && typeof value.data.message === "string") return value.data.message;
  if (typeof value.error === "string" && value.error) return value.error;
  if (value.error && typeof value.error.message === "string") return value.error.message;
  try {
    return JSON.stringify(value).slice(0, 300);
  } catch {
    return String(value);
  }
}
function createRuntime(ctx) {
  const S = ctx.services;
  const signal = ctx.CreateSignal();
  const sig = {
    Version() {
      return signal.Version();
    },
    Fire() {
      signal.Fire();
    }
  };
  const I18n = resolveI18n(ctx, S);
  const disposeLocale = installLocaleInvalidation(I18n, sig);
  const i18n = {
    locale: () => localeTag(hostLocale(I18n)),
    t: (key, values) => translateWith(I18n, key, values),
    changed: () => signal.Version()
  };
  let saveChain = Promise.resolve();
  const rt = {
    ctx,
    S,
    sig,
    i18n,
    settings: defaults(),
    refresh() {
      try {
        sig.Fire();
        rt.refreshComposer?.();
      } catch {
      }
    },
    async rpc(method, input, opts) {
      if (rpcReachesRemote(S, opts)) throw new Error(rt.i18n.t("errors.remoteSession"));
      const response = await S.Server.RpcAsync("opencode-to-speech.rpc", method, input ?? {}, opts || void 0);
      if (!response || !response.ok) {
        const detail = response ? response.error || response.text || response.json : "sem resposta";
        throw new Error(typeof detail === "string" ? detail : errorMessage(detail));
      }
      return response.json ? response.json.output : void 0;
    },
    async loadSettings() {
      try {
        const loaded = await rt.rpc("readVoiceConfig");
        if (loaded) {
          const previous = rt.settings;
          rt.settings = normalizeSettings(loaded);
          rt.afterSettings?.(previous, rt.settings);
          rt.refresh();
        }
      } catch {
      }
    },
    saveSettings(next) {
      const normalized = normalizeSettings(next);
      const previous = rt.settings;
      rt.settings = normalized;
      rt.refresh();
      if (rt.afterSettings) rt.afterSettings(previous, normalized);
      const run = async () => {
        try {
          await rt.rpc("writeVoiceConfig", normalized);
          return true;
        } catch (error) {
          if (rt.settings === normalized) {
            rt.settings = previous;
            rt.refresh();
          }
          rt.toastError(translate(ctx.services, "errors.save", { error: errorMessage(error) }));
          return false;
        }
      };
      const pending = saveChain.then(run, run);
      saveChain = pending.then(() => void 0, () => void 0);
      return pending;
    },
    async patch(patch) {
      const current = rt.settings;
      await rt.saveSettings({
        enabled: patch.enabled ?? current.enabled,
        dictationSounds: patch.dictationSounds ?? current.dictationSounds,
        stt: { ...current.stt, ...patch.stt ?? {} },
        tts: { ...current.tts, ...patch.tts ?? {} }
      });
    },
    toastError(title, description) {
      try {
        S.Toast.Error(title, description);
      } catch {
      }
    },
    toast(title) {
      try {
        S.Toast.Info(title);
      } catch {
      }
    },
    hold() {
    },
    disposeLocale
  };
  return rt;
}

// src/ui/dictation/chat-text.ts
function chatTarget(S) {
  const routed = S.Sessions.Routed();
  if (routed?.id) return `session:${routed.serverId || "local"}:${routed.id}`;
  const tab = S.Tabs.List().find((item) => item.active && item.kind === "draft");
  return tab ? `draft:${tab.server || "local"}:${tab.directory || S.Composer.Directory()}` : "";
}
function createChatText(S) {
  let destination = "", base = "", rendered = "";
  return {
    begin(owner) {
      destination = owner;
      base = String(S.Composer.Text() || "");
      rendered = base;
    },
    get rendered() {
      return rendered;
    },
    update(preview) {
      if (chatTarget(S) !== destination || !S.Composer.Active()) return "unavailable";
      const current = String(S.Composer.Text() || "");
      if (current !== rendered) return !current && rendered ? "cleared" : "edited";
      const next = `${base}${base && !/\s$/.test(base) && preview ? " " : ""}${preview}`;
      if (next !== rendered) S.Composer.SetText(next);
      rendered = next;
      return "updated";
    },
    restore() {
      if (chatTarget(S) === destination && String(S.Composer.Text() || "") === rendered) S.Composer.SetText(base);
    },
    insert(text) {
      S.Composer.Focus();
      S.Composer.InsertText(text);
    }
  };
}

// src/ui/dictation/sounds.ts
var clips = /* @__PURE__ */ new Map();
var latestPlayback = /* @__PURE__ */ new WeakMap();
var profiles = {
  ready: { duration: 0.18, frequency: 740, partial: 1183, decay: 22, gain: 1 },
  sent: { duration: 0.14, frequency: 880, partial: 1407, decay: 26, gain: 0.95 },
  kept: { duration: 0.1, frequency: 620, partial: 991, decay: 34, gain: 0.8 },
  cancelled: { duration: 0.1, frequency: 520, partial: 831, decay: 38, gain: 0.65 },
  error: { duration: 0.16, frequency: 430, partial: 687, decay: 24, gain: 0.85 }
};
function dictationCueBytes(cue) {
  const cached = clips.get(cue);
  if (cached) return cached;
  const rate = 16e3;
  const { duration, frequency, partial, decay, gain } = profiles[cue];
  const count = Math.round(rate * duration);
  const bytes = new Uint8Array(44 + count * 2);
  const write = (offset, value, size) => {
    for (let i = 0; i < size; i++) bytes[offset + i] = value >>> i * 8 & 255;
  };
  const text = (offset, value) => {
    for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
  };
  text(0, "RIFF");
  write(4, bytes.length - 8, 4);
  text(8, "WAVE");
  text(12, "fmt ");
  write(16, 16, 4);
  write(20, 1, 2);
  write(22, 1, 2);
  write(24, rate, 4);
  write(28, rate * 2, 4);
  write(32, 2, 2);
  write(34, 16, 2);
  text(36, "data");
  write(40, count * 2, 4);
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    const edge = Math.min(1, t / 6e-3, (duration - t) / 0.018);
    const sample = (Math.sin(2 * Math.PI * frequency * t) * 0.7 + Math.sin(2 * Math.PI * partial * t) * 0.19 * Math.exp(-t * 28)) * Math.exp(-t * decay);
    write(44 + i * 2, Math.round(sample * edge * 14e3 * gain), 2);
  }
  clips.set(cue, bytes);
  return bytes;
}
function playDictationCue(rt, cue, stillRelevant = () => true) {
  const request = {};
  latestPlayback.set(rt, request);
  const allowed = () => latestPlayback.get(rt) === request && rt.settings?.enabled !== false && rt.settings?.dictationSounds !== false && stillRelevant();
  void (async () => {
    for (let attempt = 0; attempt < (cue === "ready" ? 2 : 1); attempt++) {
      if (!allowed()) return;
      try {
        const completed = await rt.S.Audio.PlayBytesAsync(dictationCueBytes(cue), "audio/wav", { volume: 0.35 });
        if (completed !== false) return;
      } catch {
      }
    }
  })().catch(() => {
  });
}
function reportDictationError(rt, message) {
  playDictationCue(rt, "error");
  rt.toastError(message);
}

// src/ui/dictation/delivery.ts
function createDelivery(rt) {
  const S = rt.S;
  const chat = createChatText(S);
  const apiPrefix = (server) => server === "local" || !server ? "local:" : "";
  function composerModel() {
    try {
      const model = S.Composer.Model();
      return model ? {
        providerID: model.providerId || model.providerID,
        modelID: model.modelId || model.modelID,
        ...model.variant ? { variant: model.variant } : {}
      } : null;
    } catch {
      return null;
    }
  }
  async function request(url, payload, opts, message) {
    const response = await S.Server.RequestAsync("POST", url, payload, opts);
    if (!response?.ok) throw new Error(response?.error || response?.text || message);
    return response;
  }
  async function deliver(pending) {
    if (chatTarget(S) !== pending.target) throw new Error(pending.submit ? "A transcri\xE7\xE3o est\xE1 salva. Volte \xE0 conversa original para enviar junto com o texto do chat." : "A transcri\xE7\xE3o est\xE1 salva. Volte \xE0 conversa original para inserir o texto.");
    const text = pending.transcript || "";
    if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a grava\xE7\xE3o.");
    if (!pending.submit && !S.Composer.Active()) throw new Error("Campo de mensagem indispon\xEDvel. O \xE1udio foi mantido.");
    if (!pending.inserted) {
      chat.insert(text);
      pending.inserted = true;
    }
    if (!pending.submit) {
      playDictationCue(rt, "kept");
      return;
    }
    const routed = S.Sessions.Routed();
    let outbound = text;
    try {
      const current = String(S.Composer.Text() || "");
      if (current.trim()) outbound = current;
    } catch {
    }
    const tab = !routed?.id ? S.Tabs.List().find((item) => item.active && item.kind === "draft") : null;
    const server = routed?.id ? routed.serverId || "local" : tab?.server || "local";
    const directory = routed?.id ? routed.directory : tab?.directory || S.Composer.Directory();
    const opts = { timeout: 30, ...directory ? { directory } : {}, ...server !== "local" ? { server } : {} };
    const model = composerModel();
    let id = routed?.id || pending.draftSessionId;
    if (!id) {
      const created = await request(`${apiPrefix(server)}/api/session`, {
        title: text.slice(0, 80),
        ...directory ? { location: { directory } } : {},
        ...model ? { model: { id: model.modelID, providerID: model.providerID, ...model.variant ? { variant: model.variant } : {} } } : {}
      }, opts, "N\xE3o foi poss\xEDvel criar a sess\xE3o");
      id = created.json?.data?.id;
      if (!id) throw new Error("N\xE3o foi poss\xEDvel criar a sess\xE3o");
      pending.draftSessionId = String(id);
    }
    await request(`${apiPrefix(server)}/api/session/${S.Server.EncodeUri(id)}/prompt`, {
      id: `msg_${S.System.RandomId()}`,
      text: outbound,
      delivery: "queue",
      metadata: model ? { model } : {}
    }, opts, "N\xE3o foi poss\xEDvel enviar a mensagem");
    playDictationCue(rt, "sent");
    if (!routed?.id) {
      if (tab?.id && tab.kind === "draft") S.Tabs.Close(tab.id);
      S.Tabs.Open({ sessionId: id, server });
    }
    try {
      if ((!routed?.id || chatTarget(S) === pending.target) && String(S.Composer.Text() || "") === outbound) S.Composer.SetText("");
    } catch {
    }
  }
  return {
    deliver,
    sendTranscript: (transcript, target) => deliver({ transcript, target, submit: true, inserted: true })
  };
}

// src/ui/dictation/streaming.ts
function createStreaming(rt, adapter) {
  const S = rt.S;
  const t = (key, values) => rt.i18n.t(key, values);
  let disposed = false;
  let active = false;
  let stopping = false;
  let submit = false;
  let destination = "";
  let text = "";
  let status = "";
  let process = null;
  let finalSeen = false;
  let failure = "";
  let generation = 0;
  let delivering = false;
  let confirmed = "";
  let microphoneReady = false;
  let nativeSendPending = false;
  let startedAt = 0;
  const nativeSendSessions = /* @__PURE__ */ new Set();
  let sentConnection = null;
  let createdConnection = null;
  let endCapture = null;
  let streaming = false;
  const engine = adapter.createSession(rt);
  const chat = createChatText(S);
  const delivery = createDelivery(rt);
  function syncSettings() {
    if (!engine.syncSettings()) return;
    generation++;
    endCapture?.({ code: 0 });
    endCapture = null;
    process = null;
    active = false;
    stopping = false;
    microphoneReady = false;
    text = "";
    destination = "";
    failure = "";
    rt.hold(false);
    refresh();
  }
  function releaseCapture() {
    generation++;
    engine.output = null;
    endCapture?.({ code: 0 });
    endCapture = null;
    engine.release();
    process = null;
    active = false;
    stopping = false;
    microphoneReady = false;
    text = "";
    destination = "";
    failure = "";
    rt.hold(false);
    refresh();
  }
  function target() {
    return chatTarget(S);
  }
  function refresh() {
    if (!disposed) rt.refresh();
  }
  function render(preview = text) {
    if (disposed) return false;
    const result = chat.update(preview);
    if (result === "unavailable") return false;
    if (result !== "updated") {
      if (result === "cleared" && active) {
        nativeSendPending = true;
        stopping = true;
        submit = false;
        process?.Write("stop\n");
        return false;
      }
      failure = t("errors.chatEdited");
      stopping = true;
      submit = false;
      process?.Write("stop\n");
      return false;
    }
    return true;
  }
  async function run() {
    const gen = ++generation;
    let connection = null;
    let current = null;
    let received = 0;
    let diagnostics = "";
    let persistent = false;
    let finishCapture = null;
    try {
      const prepared = await engine.prepare();
      const runtime = prepared.runtime;
      streaming = !!runtime.resident;
      if (disposed || gen !== generation) return;
      if (stopping) return;
      persistent = !!prepared.child;
      current = prepared.child || S.Process.Spawn({ program: runtime.program, args: runtime.args, ...runtime.env ? { env: runtime.env } : {}, stdin: "start\n", keepStdin: true });
      const completed = persistent ? new Promise((resolve) => {
        finishCapture = resolve;
      }) : current.WaitAsync();
      if (persistent) endCapture = finishCapture;
      if (persistent) void prepared.exit.then((exit2) => finishCapture(exit2));
      process = current;
      const receive = (_stream, line) => {
        if (disposed || gen !== generation) return;
        try {
          if (Array.isArray(_stream) && line === void 0) [_stream, line] = _stream;
          if (_stream === "stderr") {
            diagnostics = (diagnostics + String(line)).slice(-1200);
            return;
          }
          const event = JSON.parse(line);
          received++;
          if (persistent && event.event === "ready") {
            finishCapture({ code: 0 });
          }
          if (event.event === "started") {
            const firstStart = !microphoneReady;
            microphoneReady = true;
            if (firstStart && !stopping) {
              playDictationCue(rt, "ready", () => !disposed && gen === generation && active && microphoneReady && !stopping);
            }
            status = t("dictation.microphoneActive", { engine: adapter.label });
            refresh();
          }
          if (event.event === "loading") {
            status = t("dictation.loading", { engine: adapter.label });
            refresh();
          }
          if (event.event === "error") {
            failure = event.message || t("errors.capture");
            if (persistent) finishCapture({ code: 1, error: failure });
          }
          if (event.event === "transcript") {
            const decoded = adapter.transcriptText(event);
            const stable = decoded.confirmed;
            if (confirmed && stable !== confirmed && !stable.startsWith(`${confirmed} `)) {
              failure = t("errors.recognizerChanged");
              submit = false;
              current.Write("stop\n");
              return;
            }
            confirmed = stable;
            const hypothesis = decoded.text;
            finalSeen ||= event.final === true;
            if (hypothesis) {
              text = hypothesis;
              if (!nativeSendPending) render();
            }
            if (event.final && !hypothesis) {
              failure = t("errors.noSpeech");
              submit = false;
            }
            status = event.final ? t("dictation.transcriptReady") : t("dictation.recording", { engine: adapter.label });
            refresh();
          }
        } catch {
          diagnostics = (diagnostics + String(line)).slice(-1200);
        }
      };
      if (persistent) engine.output = receive;
      else connection = current.Output.Connect(receive);
      if (persistent) engine.start();
      if (persistent && typeof task !== "undefined") void (async () => {
        await task.wait(10);
        if (disposed || gen !== generation || microphoneReady) return;
        failure = t("errors.microphoneStart");
        finishCapture({ code: 1, error: failure });
        current.Kill();
      })();
      const exit = await completed;
      if (disposed || gen !== generation) return;
      stopping = true;
      if (!persistent && !finalSeen || exit.code !== 0) throw new Error(failure || exit.error || t("errors.captureFinished", { code: exit.code ?? t("errors.unknown"), count: received, diagnostics }));
      if (failure) throw new Error(failure);
      if (nativeSendPending) {
        text = "";
        destination = "";
        return;
      }
      if (submit) {
        if (!text) throw new Error(t("errors.noSpeechToSend"));
        if (target() !== destination) throw new Error(t("errors.returnToSend"));
        await delivery.sendTranscript(text, destination);
      } else if (target() !== destination) throw new Error(t("errors.returnToRecover"));
      status = submit ? t("dictation.sent") : t("dictation.readyToFinish");
      if (!submit && text) playDictationCue(rt, "kept");
      if (submit) {
        text = "";
        destination = "";
      }
    } catch (error) {
      if (disposed || gen !== generation) return;
      status = t("dictation.failedPartial");
      failure = errorMessage(error);
      reportDictationError(rt, failure);
    } finally {
      connection?.Disconnect();
      if (!persistent) {
        try {
          current?.Kill();
        } catch {
        }
      }
      if (gen === generation) {
        if (persistent) {
          engine.output = null;
          endCapture = null;
        }
        if (streaming) {
          text = "";
          destination = "";
          failure = "";
        }
        process = null;
        active = false;
        stopping = false;
        microphoneReady = false;
        rt.hold(false);
        refresh();
        if (persistent && !disposed && rt.settings.enabled) void engine.prepare().catch(() => {
        });
      }
    }
  }
  async function stop(send = false) {
    if (active && streaming && !microphoneReady) {
      playDictationCue(rt, "cancelled");
      if (process && engine.resident) releaseCapture();
      else {
        generation++;
        active = false;
        stopping = false;
        text = "";
        destination = "";
        failure = "";
        rt.hold(false);
        refresh();
      }
      return;
    }
    if (!active) {
      if (!text || delivering) return;
      if (target() !== destination) {
        reportDictationError(rt, t("errors.returnToSend"));
        return;
      }
      if (send) {
        delivering = true;
        refresh();
        try {
          await delivery.sendTranscript(text, destination);
          text = "";
          destination = "";
        } catch (error) {
          reportDictationError(rt, errorMessage(error));
        } finally {
          delivering = false;
          refresh();
        }
      } else {
        playDictationCue(rt, "kept");
        text = "";
        destination = "";
        refresh();
      }
      return;
    }
    submit ||= send;
    if (stopping) return;
    stopping = true;
    status = t("dictation.finishing");
    process?.Write("stop\n");
    refresh();
  }
  async function toggle(send = false) {
    if (disposed) return;
    if (delivering) return;
    if (!active && destination && destination !== target()) {
      text = "";
      destination = "";
      failure = "";
    }
    if (!active && streaming) {
      text = "";
      destination = "";
      failure = "";
    }
    if (active || text && !failure) {
      await stop(send);
      return;
    }
    if (isRemoteSession(S)) {
      reportDictationError(rt, t("errors.remoteSession"));
      return;
    }
    if (!rt.settings.enabled || !target() || !S.Composer.Active()) return;
    if (text) {
      reportDictationError(rt, t("errors.previousRecording"));
      return;
    }
    destination = target();
    chat.begin(destination);
    active = true;
    nativeSendPending = false;
    startedAt = Date.now();
    nativeSendSessions.clear();
    microphoneReady = false;
    stopping = false;
    submit = false;
    finalSeen = false;
    failure = "";
    confirmed = "";
    status = t("dictation.preparing");
    rt.hold(true);
    refresh();
    void run();
  }
  function discard(feedback = true) {
    if (feedback && (active || text || failure)) playDictationCue(rt, "cancelled");
    if (active && process && process === engine.resident) {
      releaseCapture();
      chat.restore();
      return;
    }
    generation++;
    if (process && process !== engine.resident) process.Kill();
    process = null;
    endCapture?.({ code: 0 });
    endCapture = null;
    text = "";
    active = false;
    microphoneReady = false;
    chat.restore();
    destination = "";
    rt.hold(false);
    refresh();
  }
  rt.ctx.AddCommand({
    id: "dictate-live-experiment",
    get title() {
      return t("command.liveDictation", { engine: adapter.label });
    },
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => {
      void toggle(false);
    }
  });
  function rememberCreated(event) {
    if (disposed || !event?.data || event.type !== "session.created") return;
    const id = String(event.data.sessionID || "");
    if (!id || event.data.parentID) return;
    nativeSendSessions.add(id);
    while (nativeSendSessions.size > 32) nativeSendSessions.delete(nativeSendSessions.values().next().value);
  }
  createdConnection = onServerEvents(S, "session.created", rememberCreated);
  try {
    sentConnection = onServerEvents(S, "session.inbox.enqueued", (event) => {
      if (disposed || !active || submit || delivering || !event?.data) return;
      if (event.type !== "session.inbox.enqueued") return;
      const data = event.data;
      const item = data.item;
      if (item?.type !== "user") return;
      const raw = Number(event.created);
      let stampMs = 0;
      if (Number.isFinite(raw) && raw > 0) {
        const nowMs = Date.now();
        if (Math.abs(raw - nowMs) <= 864e5) stampMs = raw;
        else if (Math.abs(raw * 1e3 - nowMs) <= 864e5) stampMs = Math.round(raw * 1e3);
      }
      if (stampMs > 0 && stampMs < startedAt) return;
      const server = event.serverId || "local";
      const owner = `session:${server}:${data.sessionID}`;
      let owned = owner === destination;
      if (!owned && destination.startsWith("draft:")) {
        let draftServer = "";
        try {
          const tab = S.Tabs.List().find((entry) => entry.active && entry.kind === "draft");
          draftServer = String(tab?.server || "");
        } catch {
        }
        if (!draftServer) draftServer = destination.split(":")[1] || "local";
        owned = server === draftServer && nativeSendSessions.has(String(data.sessionID || ""));
      }
      if (!owned) return;
      const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ");
      const sentText = normalize(item.payload?.text);
      const renderedText = normalize(chat.rendered);
      if (!renderedText || sentText !== renderedText && !sentText.startsWith(renderedText) && !renderedText.startsWith(sentText)) {
        return;
      }
      playDictationCue(rt, "sent");
      nativeSendPending = true;
      submit = false;
      if (engine.resident) releaseCapture();
      else {
        discard(false);
      }
    });
  } catch {
  }
  if (rt.settings.enabled) void engine.prepare().catch(() => {
  });
  return {
    active: () => active || !!text,
    recording: () => active && microphoneReady && !stopping,
    state: () => ({
      phase: delivering ? "sending" : active ? stopping ? "transcribing" : microphoneReady ? "recording" : "starting" : text && !failure ? "recording" : "idle",
      target: destination,
      progress: status,
      pending: null,
      experimental: true
    }),
    toggle,
    stop,
    discard,
    syncSettings,
    dispose() {
      disposed = true;
      generation++;
      endCapture?.({ code: 0 });
      endCapture = null;
      if (process !== engine.resident) process?.Kill();
      engine.dispose();
      sentConnection?.Disconnect();
      createdConnection?.Disconnect();
      rt.hold(false);
    }
  };
}

// src/dictation/nemotron/session.ts
function createNemotronSession(rt) {
  let resident = null, warm = null, retiring = null;
  let connection = null, output = null;
  let idleReady = null, idleFailed = null;
  let stopAcknowledged = false;
  let disposed = false, lifecycle = 0;
  let recovery = null;
  function recover(version) {
    if (typeof task === "undefined" || !enabled() || version !== lifecycle) return;
    if (recovery?.version === version) {
      recovery.requested = true;
      return;
    }
    const request = { version, requested: false };
    recovery = request;
    void (async () => {
      try {
        let attempt = 0;
        while (enabled() && version === lifecycle) {
          await task.wait([1, 2, 4, 8, 16, 30][Math.min(attempt++, 5)]);
          if (!enabled() || version !== lifecycle) return;
          request.requested = false;
          try {
            if (warm) await warm;
            else await prepare();
            if (!request.requested && resident) return;
          } catch {
          }
        }
      } finally {
        if (recovery === request) recovery = null;
      }
    })().catch(() => {
    });
  }
  let settingsKey = JSON.stringify(rt.settings.stt);
  const enabled = () => !disposed && rt.settings.enabled;
  function retire(child) {
    child.Kill();
    const exit = child.WaitAsync().finally(() => {
      if (retiring === exit) retiring = null;
    });
    retiring = exit;
    return exit;
  }
  function invalidate(message) {
    lifecycle++;
    output = null;
    idleFailed?.(new Error(message));
    idleReady = null;
    idleFailed = null;
    connection?.Disconnect();
    if (resident) retire(resident);
    resident = null;
    warm = null;
  }
  function syncSettings() {
    const key = JSON.stringify(rt.settings.stt);
    const changed = key !== settingsKey || !enabled();
    settingsKey = key;
    if (changed) invalidate("Motor desativado ou configura\xE7\xE3o alterada");
    if (enabled()) void prepare().catch(() => {
    });
    return changed;
  }
  async function prepare() {
    const version = lifecycle;
    if (idleReady && resident) resident.Write("status\n");
    const prepared = warm;
    if (prepared) {
      const previous = await prepared;
      await Promise.resolve();
      if (disposed || version !== lifecycle || !enabled()) throw new Error("Configura\xE7\xE3o do ditado alterada");
      if (!previous.child || resident === previous.child) return previous;
      if (warm === prepared) warm = null;
    }
    if (disposed || version !== lifecycle) throw new Error("Configura\xE7\xE3o do ditado alterada");
    if (warm) return warm;
    let owned = null;
    const pending = (async () => {
      if (retiring) await retiring;
      const runtime = await rt.rpc("captureRuntime", {}, { timeout: 90 });
      if (disposed || version !== lifecycle || !enabled()) throw new Error("Configura\xE7\xE3o do ditado alterada");
      if (!runtime.resident) return { runtime };
      const child = rt.S.Process.Spawn({ program: runtime.program, args: runtime.args, ...runtime.env ? { env: runtime.env } : {}, stdin: "warm\n", keepStdin: true });
      owned = child;
      resident = child;
      let exit;
      const ready = new Promise((resolve, reject) => {
        let readySeen = false;
        connection = child.Output.Connect((stream, line) => {
          if (Array.isArray(stream) && line === void 0) [stream, line] = stream;
          output?.(stream, line);
          if (stream === "stderr") return;
          try {
            const event = JSON.parse(line);
            if (event.event === "stop-forwarded") stopAcknowledged = true;
            if (event.event === "ready") {
              readySeen = true;
              resolve();
              idleReady?.();
              idleReady = null;
              idleFailed = null;
            }
            if (event.event === "error") {
              const error = new Error(event.message);
              reject(error);
              idleFailed?.(error);
              idleReady = null;
              idleFailed = null;
            }
          } catch {
          }
        });
        exit = child.WaitAsync();
        if (typeof task !== "undefined") void (async () => {
          await task.wait(30);
          if (!readySeen && resident === child && !disposed) reject(new Error("O Nemotron n\xE3o ficou pronto a tempo"));
        })();
        void exit.then(() => {
          if (resident === child) {
            resident = null;
            warm = null;
            connection?.Disconnect();
            idleFailed?.(new Error("O processo residente do Nemotron encerrou"));
            idleReady = null;
            idleFailed = null;
            recover(version);
          }
          reject(new Error("O processo residente do Nemotron encerrou"));
        });
      });
      await ready;
      return { runtime, child, exit };
    })().catch((error) => {
      if (warm === pending) warm = null;
      if (owned && resident === owned) {
        retire(owned);
        resident = null;
        connection?.Disconnect();
      }
      recover(version);
      throw error;
    });
    warm = pending;
    return warm;
  }
  function release() {
    output = null;
    const prepared = warm;
    if (!resident || !prepared || idleReady) return;
    warm = new Promise((resolve, reject) => {
      idleReady = resolve;
      idleFailed = reject;
    }).then(() => prepared);
    void warm.catch(() => {
    });
    resident.Write("stop\n");
    const waiting = idleReady, child = resident;
    if (typeof task !== "undefined") void (async () => {
      await task.wait(2);
      if (disposed || resident !== child || idleReady !== waiting) return;
      child.Write("status\n");
      await task.wait(2);
      if (disposed || resident !== child || idleReady !== waiting) return;
      if (stopAcknowledged) {
        await task.wait(86);
        if (disposed || resident !== child || idleReady !== waiting) return;
      }
      await retire(child);
      if (resident === child) {
        connection?.Disconnect();
        resident = null;
        warm = null;
        idleFailed?.(new Error("O Nemotron n\xE3o confirmou o encerramento da captura. Tente iniciar novamente."));
        idleReady = null;
        idleFailed = null;
      }
      if (enabled()) void prepare().catch(() => {
      });
    })().catch(() => {
    });
  }
  return {
    prepare,
    release,
    syncSettings,
    start() {
      stopAcknowledged = false;
      resident?.Write("start\n");
    },
    get resident() {
      return resident;
    },
    set output(value) {
      output = value;
    },
    cancel: release,
    dispose() {
      disposed = true;
      invalidate("Plugin encerrado");
    }
  };
}

// src/dictation/nemotron/protocol.ts
function transcriptText(event) {
  const confirmed = String(event.confirmed || "").trim();
  return { confirmed, text: [confirmed, String(event.partial || "").trim()].filter(Boolean).join(" ") };
}

// src/dictation/nemotron/adapter.ts
var nemotronAdapter = {
  provider: "nemotron",
  label: "Nemotron local",
  createSession: createNemotronSession,
  transcriptText
};

// src/ui/dictation/controller.ts
function createDictationController(rt) {
  const streaming = createStreaming(rt, nemotronAdapter);
  return {
    target: () => chatTarget(rt.S),
    syncSettings: () => streaming.syncSettings(),
    get state() {
      return streaming.state();
    },
    active: () => streaming.active(),
    recording: () => streaming.recording(),
    toggle: (submit = false) => streaming.toggle(submit),
    finish: (submit) => streaming.stop(submit),
    discard: () => streaming.discard(),
    retry: () => streaming.toggle(),
    dispose: () => streaming.dispose()
  };
}

// src/ui/dictation/enter.ts
function installDictationEnter(rt, dictate) {
  const S = rt.S;
  function available() {
    rt.sig.Version();
    try {
      if (!S.Composer.Active() || S.Composer.Delivery() == null) return false;
      if (S.Composer.Composing() || S.Composer.Picker() || S.Dialog.AnyOpen()) return false;
      return true;
    } catch {
      return false;
    }
  }
  function canDictate() {
    if (!rt.settings.enabled || !dictate.target()) return false;
    if (isRemoteSession(S)) return false;
    try {
      if (dictate.state.phase === "recording") return dictate.state.target === dictate.target();
      if (dictate.state.phase !== "idle" || dictate.state.pending) return false;
      return true;
    } catch {
      return false;
    }
  }
  rt.ctx.AddCommand({
    id: "dictation-enter",
    get title() {
      return rt.i18n.t("command.dictationEnter");
    },
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+s",
    editable: true,
    enabled: () => available() && canDictate(),
    run: () => {
      if (!available() || !canDictate()) return false;
      if (!S.Composer.Focused()) S.Composer.Focus();
      if (dictate.state.phase === "recording") void dictate.finish(true);
      else void dictate.toggle(false);
    }
  });
}

// src/speech/lang/pt-BR.json
var pt_BR_default2 = {
  language: "pt-BR",
  letters: {
    A: "\xE1",
    B: "b\xEA",
    C: "c\xEA",
    D: "d\xEA",
    E: "\xE9",
    F: "\xE9fe",
    G: "g\xEA",
    H: "ag\xE1",
    I: "\xED",
    J: "jota",
    K: "c\xE1",
    L: "\xE9le",
    M: "\xEAme",
    N: "\xEAne",
    O: "\xF3",
    P: "p\xEA",
    Q: "qu\xEA",
    R: "\xE9rre",
    S: "\xE9sse",
    T: "t\xEA",
    U: "\xFA",
    V: "v\xEA",
    W: "d\xE1blio",
    X: "chiz",
    Y: "\xEDpsol\xF4n",
    Z: "z\xEA"
  },
  digits: {
    "0": "zero",
    "1": "um",
    "2": "dois",
    "3": "tr\xEAs",
    "4": "quatro",
    "5": "cinco",
    "6": "seis",
    "7": "sete",
    "8": "oito",
    "9": "nove"
  },
  units: {
    per: "por",
    version: "vers\xE3o",
    point: "ponto",
    range: "a",
    multiplier: "vezes",
    nativeSymbols: ["kg", "mg", "km", "cm", "mm", "ml", "g", "m", "l"],
    storage: {
      KiB: ["kibibyte", "kibibytes"],
      MiB: ["mebibyte", "mebibytes"],
      GiB: ["gibibyte", "gibibytes"],
      TiB: ["tebibyte", "tebibytes"],
      kB: ["kilobyte", "kilobytes"],
      KB: ["kilobyte", "kilobytes"],
      MB: ["megabyte", "megabytes"],
      GB: ["gigabyte", "gigabytes"],
      TB: ["terabyte", "terabytes"],
      PB: ["petabyte", "petabytes"],
      kb: ["kilobit", "kilobits"],
      Kb: ["kilobit", "kilobits"],
      Mb: ["megabit", "megabits"],
      Gb: ["gigabit", "gigabits"],
      Tb: ["terabit", "terabits"],
      Pb: ["petabit", "petabits"],
      B: ["byte", "bytes"],
      b: ["bit", "bits"],
      kbit: ["kilobit", "kilobits"],
      Kbit: ["kilobit", "kilobits"],
      Mbit: ["megabit", "megabits"],
      Gbit: ["gigabit", "gigabits"],
      Tbit: ["terabit", "terabits"],
      Kibit: ["kibibit", "kibibits"],
      Mibit: ["mebibit", "mebibits"],
      Gibit: ["gibibit", "gibibits"],
      Tibit: ["tebibit", "tebibits"],
      TFLOP: ["teraflop", "teraflops"],
      GFLOP: ["gigaflop", "gigaflops"],
      MFLOP: ["megaflop", "megaflops"],
      KFLOP: ["kiloflop", "kiloflops"],
      FLOP: ["flop", "flops"]
    },
    rates: {
      bps: ["bit por segundo", "bits por segundo"],
      kbps: ["kilobit por segundo", "kilobits por segundo"],
      Kbps: ["kilobit por segundo", "kilobits por segundo"],
      Mbps: ["megabit por segundo", "megabits por segundo"],
      Gbps: ["gigabit por segundo", "gigabits por segundo"],
      Tbps: ["terabit por segundo", "terabits por segundo"],
      KBps: ["kilobyte por segundo", "kilobytes por segundo"],
      MBps: ["megabyte por segundo", "megabytes por segundo"],
      GBps: ["gigabyte por segundo", "gigabytes por segundo"],
      TBps: ["terabyte por segundo", "terabytes por segundo"],
      GbE: ["gigabit por segundo", "gigabits por segundo"],
      MbE: ["megabit por segundo", "megabits por segundo"],
      kbE: ["kilobit por segundo", "kilobits por segundo"],
      bE: ["bit por segundo", "bits por segundo"],
      Bps: ["byte por segundo", "bytes por segundo"],
      TFLOPs: ["teraflop por segundo", "teraflops por segundo"],
      GFlops: ["gigaflop por segundo", "gigaflops por segundo"],
      MFlops: ["megaflop por segundo", "megaflops por segundo"],
      KFlops: ["kiloflop por segundo", "kiloflops por segundo"],
      FLOPs: ["flop por segundo", "flops por segundo"]
    },
    durations: {
      ms: ["milissegundo", "milissegundos"],
      min: ["minuto", "minutos"],
      s: ["segundo", "segundos"],
      h: ["hora", "horas"]
    },
    speeds: {
      "km/h": ["quil\xF4metro", "quil\xF4metros", "hora"],
      "m/s": ["metro", "metros", "segundo"]
    },
    rateTimes: {
      h: "hora",
      hora: "hora",
      min: "minuto",
      minuto: "minuto",
      s: "segundo",
      segundo: "segundo",
      dia: "dia",
      semana: "semana",
      m\u00EAs: "m\xEAs",
      mes: "m\xEAs",
      ano: "ano"
    },
    rateLeft: {
      req: "requisi\xE7\xF5es",
      reqs: "requisi\xE7\xF5es"
    },
    rateCountable: [
      "ops",
      "tokens",
      "tok",
      "itens",
      "linhas",
      "eventos",
      "mensagens",
      "msgs",
      "msg",
      "quadros",
      "frames"
    ]
  },
  operators: {
    "+": "mais",
    "-": "menos",
    "*": "vezes",
    "/": "dividido por",
    "=": "igual",
    "==": "igual a",
    "===": "estritamente igual a",
    "!=": "diferente de",
    "!==": "estritamente diferente de",
    "<": "menor que",
    ">": "maior que",
    "<=": "menor ou igual a",
    ">=": "maior ou igual a",
    "\u2264": "menor ou igual a",
    "\u2265": "maior ou igual a",
    "\u2260": "diferente de",
    "&&": "e",
    "||": "ou"
  },
  symbols: {
    "-": "h\xEDfen",
    "|": "barra vertical"
  },
  currencies: ["R$", "US$", "$", "\u20AC", "\xA3"],
  currencyAliases: {
    US$: "$"
  },
  nomenclature: {
    months: ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"],
    nonPath: ["e/ou", "ou/e", "and/or", "n/a", "s/n", "i/o"],
    routePrevious: [
      "get",
      "post",
      "put",
      "patch",
      "delete",
      "head",
      "options",
      "trace",
      "rota",
      "rotas",
      "route",
      "routes",
      "endpoint",
      "endpoints",
      "branch",
      "ramo"
    ],
    routeRoots: [
      "api",
      "graphql",
      "rest",
      "health",
      "healthz",
      "metrics",
      "oauth",
      "webhooks",
      "v1",
      "v2",
      "v3",
      "v4",
      "v5",
      "v6",
      "v7",
      "v8",
      "v9"
    ],
    fileExtensions: [
      "ts",
      "tsx",
      "js",
      "mjs",
      "cjs",
      "jsx",
      "json",
      "jsonc",
      "py",
      "md",
      "wav",
      "mp3",
      "bin",
      "log",
      "sh",
      "yml",
      "yaml",
      "toml",
      "ini",
      "txt",
      "csv",
      "png",
      "jpg",
      "jpeg",
      "svg",
      "html",
      "cpp",
      "css",
      "lock",
      "safetensors",
      "onnx",
      "wasm"
    ],
    spokenExtensions: ["cpp"],
    romanContexts: ["s\xE9culo", "inciso", "cap\xEDtulo", "artigo", "t\xEDtulo"],
    labels: {
      "${VAR}": "vari\xE1vel",
      $VAR: "vari\xE1vel",
      ":VAR": "vari\xE1vel",
      "{VAR}": "vari\xE1vel",
      "[VAR]": "vari\xE1vel",
      "@VAR/VAR": "pacote",
      "~/VAR": "diret\xF3rio pessoal"
    }
  },
  agreement: {
    numerals: [
      "zero",
      "um",
      "uma",
      "dois",
      "duas",
      "tr\xEAs",
      "quatro",
      "cinco",
      "seis",
      "sete",
      "oito",
      "nove",
      "dez",
      "onze",
      "doze",
      "treze",
      "catorze",
      "quatorze",
      "quinze",
      "dezesseis",
      "dezessete",
      "dezoito",
      "dezenove",
      "vinte",
      "trinta",
      "quarenta",
      "cinquenta",
      "sessenta",
      "setenta",
      "oitenta",
      "noventa",
      "cem",
      "cento",
      "duzentos",
      "duzentas",
      "trezentos",
      "trezentas",
      "quatrocentos",
      "quatrocentas",
      "quinhentos",
      "quinhentas",
      "seiscentos",
      "seiscentas",
      "setecentos",
      "setecentas",
      "oitocentos",
      "oitocentas",
      "novecentos",
      "novecentas",
      "mil",
      "milh\xE3o",
      "milh\xF5es",
      "bilh\xE3o",
      "bilh\xF5es",
      "trilh\xE3o",
      "trilh\xF5es",
      "menos",
      "mais"
    ],
    scales: ["milh\xE3o", "milh\xF5es", "bilh\xE3o", "bilh\xF5es", "trilh\xE3o", "trilh\xF5es"],
    connectives: { and: "e", decimal: "v\xEDrgula", scaleLink: "de" },
    quantityModifiers: ["menos", "mais"],
    one: ["um", "uma"],
    zero: "zero",
    feminineNumerals: {
      um: "uma",
      dois: "duas",
      duzentos: "duzentas",
      trezentos: "trezentas",
      quatrocentos: "quatrocentas",
      quinhentos: "quinhentas",
      seiscentos: "seiscentas",
      setecentos: "setecentas",
      oitocentos: "oitocentas",
      novecentos: "novecentas"
    },
    singularExceptions: { itens: "item" },
    morphology: {
      singularRules: [
        { suffix: "\xE7\xF5es", replacement: "\xE7\xE3o" },
        { suffix: "gens", replacement: "gem" }
      ],
      wordStripSuffix: "s",
      feminineSuffixes: ["\xE7\xF5es", "agens", "linhas"]
    }
  },
  lexical: {
    vowels: ["a", "e", "i", "o", "u", "\xE1", "\xE0", "\xE2", "\xE3", "\xE9", "\xEA", "\xED", "\xF3", "\xF4", "\xF5", "\xFA", "\xFC"],
    candidateLetters: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z"],
    candidateMinRun: 2,
    loneLetterMax: 2,
    wordShapedMin: 4,
    hexRunMin: 6,
    pluralSuffix: "s",
    phonology: {
      onsets: [
        "bl",
        "br",
        "cl",
        "cr",
        "dl",
        "dr",
        "fl",
        "fr",
        "gl",
        "gr",
        "pl",
        "pr",
        "tl",
        "tr",
        "vl",
        "vr",
        "ch",
        "lh",
        "nh",
        "qu",
        "gu",
        "ps",
        "pn",
        "pt",
        "gn"
      ],
      onsetConsonants: ["b", "c", "\xE7", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "q", "r", "s", "t", "v", "w", "x", "y", "z"],
      codaGroups: ["ls", "ms", "ns", "rs"],
      codaConsonants: ["l", "m", "n", "r", "s", "x", "z"],
      codaStops: ["b", "c", "d", "f", "g", "p", "t"]
    }
  },
  contextual: {
    digitReadings: [
      { trigger: "CEP", groups: [5, 3], hyphen: true }
    ]
  },
  clocks: {
    readings: [
      { from: "meia-noite", to: "zero horas" }
    ],
    zeroHour: { hour: "h", minute: "min", second: ["sec", "s"] }
  },
  respelling: {
    notationCharacters: ["\u0101", "\u0113", "\u012B", "\u014D", "\u016B"],
    digraphs: ["TH", "SH", "ZH", "CH", "NG", "KH"]
  },
  abbreviations: {
    marks: [".", "\xBA", "\xB0"]
  },
  decades: {
    centuries: ["19", "20"],
    endDigit: "0",
    suffix: "s"
  },
  numbers: {
    groupSeparator: ".",
    groupSize: 3,
    decimalSeparator: ",",
    decimalInputs: [",", "."]
  },
  words: {
    MED: "m\xE9di",
    GMUD: "g\xEAm\xFAdi",
    GMUDs: "g\xEAm\xFAdis",
    CPU: "c\xEApe\xFA",
    CPUs: "c\xEApe\xFAs",
    GPU: "g\xEApe\xFA",
    GPUs: "g\xEApe\xFAs",
    SSD: "\xE9ss\xE9ssed\xEA",
    SSDs: "\xE9ss\xE9ssed\xEAs",
    HDD: "ag\xE1d\xEAd\xEA",
    HDDs: "ag\xE1d\xEAd\xEAs",
    RAM: "r\xE2m",
    WAV: "u\xEAiv",
    RPC: "\xE9rrep\xEAc\xEA",
    AI: "\xEAi \xE1i",
    DICT: "d\xEDquiti",
    CEP: "c\xE9pe",
    SHA: "ch\xE1",
    CANCELLED: "c\xE2nsseld",
    CANCELED: "c\xE2nsseld",
    CREATED: "cri\xEAitid",
    REFUNDING: "rif\xE2ndin",
    COMPLETED: "compl\xEDtid",
    PENDING: "pendim",
    OK: "\xF3 qu\xEAi",
    credit: "cr\xE9-di-ti",
    debit: "d\xE9bit",
    GET: "gu\xE9t",
    POST: "p\xF3ust",
    PUT: "p\xFAt",
    DELETE: "d\xEAl\xEDt",
    PATCH: "p\xE9tch",
    HEAD: "r\xE9d",
    OPTIONS: "\xF3ptiuns",
    PIB: "p\xEDbi",
    ONU: "\xF4nu",
    ONG: "\xF4ngui",
    ONGs: "\xF4ngues",
    SUS: "s\xFAs",
    PIX: "p\xEDquis",
    TED: "t\xE9di",
    INSS: "\xED\xEAn\xE9sse\xE9sse",
    risc: "r\xEDsqui",
    riscv: "r\xEDsqui v\xEA",
    powerpc: "power p\xEA c\xEA",
    aarch: "a arch",
    loongarch: "loongarch",
    git: "guiti",
    gitignore: "guiti ign\xF3r",
    Python: "p\xE1itom",
    Node: "n\xF4de",
    "Node.js": "n\xF4de",
    PHPStan: "p\xEA ag\xE1 p\xEA st\xE9n",
    CMake: "c\xEA m\xEAique",
    PyTorch: "pait\xF3rti",
    "Hugging Face": "r\xE2guim feice",
    GitHub: "guitirr\xE2bi",
    NVIDIA: "\xEAnev\xEDdia",
    opencode: "\xF3upenkode",
    README: "ridmi",
    JSON: "dj\xEAis\xF4n",
    YAML: "i\xE2mol",
    src: "s\xF3rs",
    model: "m\xF3 d\xEAl",
    codec: "c\xF3dec",
    tokenizer: "toquen\xE1izer",
    toolkit: "t\xF4lquite",
    typecheck: "t\xE1ipe tch\xE9k",
    setup: "s\xE9 t\xE2p",
    normalizer: "n\xF4rmal\xE1izer",
    Apple: "\xE9pou",
    Mac: "m\xE9qui",
    MacBook: "m\xE9qui b\xFAqui",
    iMac: "ai m\xE9qui",
    iPhone: "aif\xF4ne",
    iPad: "aip\xE9di",
    "Apple Watch": "\xE9pou u\xF3tch",
    "Apple Silicon": "\xE9pou s\xEDlicom",
    AirPods: "\xE9r p\xF3ds",
    "Vision Pro": "v\xEDjan pr\xF3",
    iOS: "\xE1i \xF3\xE9s",
    iPadOS: "aip\xE9di \xF4\xE9s",
    macOS: "m\xE9qui \xF4\xE9s",
    watchOS: "u\xF3tch \xF4\xE9s",
    tvOS: "tivi \xF4\xE9s",
    visionOS: "v\xEDjan \xF4\xE9s",
    Darwin: "d\xE1rvin",
    Rosetta: "roz\xEAta",
    Swift: "su\xEDfti",
    SwiftUI: "su\xEDfti iu \xE1i",
    Xcode: "\xE9quiz c\xF4ud",
    "Objective-C": "obdj\xE9tivi c\xEA",
    "App Store": "\xE9p st\xF3r",
    TestFlight: "t\xE9stiflait",
    type: "t\xE1ipe",
    check: "tch\xE9k",
    venv: "venvi",
    env: "envi",
    main: "m\xEAin",
    deploy: "dipl\xF3i",
    branch: "br\xE9ntch",
    commit: "co mit",
    push: "p\xFAch",
    pull: "p\xFAl",
    merge: "m\xE2rdj",
    rebase: "rib\xEAis",
    diff: "d\xEDf",
    patch: "p\xE9tch",
    path: "p\xE9ti",
    paths: "p\xE9tis",
    sync: "s\xEDnc",
    draft: "dr\xE1ft",
    lint: "l\xEDnt",
    build: "bild",
    debug: "dib\xE2g",
    bug: "b\xE2g",
    release: "ril\xEDs",
    releases: "ril\xEDssis",
    rollback: "r\xF4lb\xE9c",
    fallback: "f\xF3lb\xE9c",
    feature: "f\xEDtcher",
    flag: "fl\xE9g",
    request: "ricu\xE9st",
    response: "risp\xF3ns",
    payload: "p\xEAiloud",
    header: "r\xE9der",
    headers: "r\xE9ders",
    body: "b\xF3ri",
    query: "cu\xEDri",
    endpoint: "\xE9ndpoint",
    timeout: "t\xE1imaut",
    retry: "ritr\xE1i",
    callback: "c\xF3lb\xE9c",
    webhook: "u\xE9brr\xFAk",
    token: "t\xF4uken",
    worker: "\u02C8w\u0259rk\u0259r",
    consumer: "cons\xFAmer",
    producer: "prod\xFAsser",
    queue: "qu\xEDu",
    topic: "t\xF3pic",
    cache: "k\xE9ch",
    batch: "b\xE9tch",
    stream: "str\xEDm",
    streaming: "str\xEDmin",
    buffer: "b\xE2fer",
    mock: "m\xF3c",
    fixture: "f\xEDkstcher",
    assert: "ass\xE2rt",
    framework: "\u02C8fr\u0101m\u02CCw\u0259rk",
    backend: "\u02C8bak\u02CCend",
    frontend: "\u02CCfr\u0259nt\u02C8end",
    case: "k\xE9is",
    docker: "d\xF3quer",
    core: "c\xF3r",
    kernel: "k\xE9rnel",
    module: "m\xF3djul",
    plugin: "pl\xE2guin",
    htaccess: "ag\xE1 t\xEA \xE1quices",
    nginx: "\xE9nj\xEDn\xE9quis",
    apache: "ap\xE1chi",
    mysql: "m\xE1i \xE9sse que \xE9le",
    log: "l\xF3g",
    logs: "l\xF3gs",
    code: "c\xF4ud",
    title: "t\xE1itol",
    detail: "dit\xEAil",
    details: "dit\xEAils",
    large: "l\xE1rdji",
    contestation: "cont\xEAsteichan",
    source: "s\xF3rs",
    destination: "d\xE9stin\xEAichan",
    internal: "int\xE2rnal",
    external: "\xE9xt\xE2rnal",
    override: "\xF4verr\xE1idi",
    deny: "d\xEAnai",
    allow: "al\xE1u",
    enable: "in\xEAibou",
    disable: "dis\xEAibou",
    all: "\xF3ul",
    any: "\xE9ni",
    none: "n\xE2n",
    each: "\xEDtch",
    every: "\xE9vrri",
    forbidden: "f\xF4r\u02C8b\xE1i\u02CCd\xEAm",
    unauthorized: "\xE2n\xF4th\xE2raizd",
    not: "n\xF3t",
    found: "f\xE1und",
    error: "\xE9rror",
    success: "s\xE2ks\xE9s",
    failed: "f\xE9ild",
    normalize: "\u02C8n\xF4rm\u0259\u02CCl\xE1iz",
    private: "\u02C8pr\xE1ivit",
    device: "di\u02C8v\xE1is",
    example: "i\u0261\u02C8zamp\u0259l",
    executei: "ez\xEAkut\xEAi",
    execute: "ezek\xFAtchi",
    reexecutei: "r\xEA-ez\xEAkut\xEAi",
    hexadecimal: "\xE9ksa\u02CCd\xEAssimal",
    hexadecimais: "\xE9ksa\u02CCd\xEAssimais",
    "ex.": "exemplo",
    "p.ex.": "por exemplo",
    "p. ex.": "por exemplo",
    "obs.": "observa\xE7\xE3o",
    "etc.": "etc\xE9tera",
    "a.C.": "antes de Cristo",
    "d.C.": "depois de Cristo",
    "Av.": "avenida",
    "aprox.": "aproximadamente",
    "m\xE1x.": "m\xE1ximo",
    "m\xEDn.": "m\xEDnimo",
    n\u00BA: "n\xFAmero",
    "n.\xBA": "n\xFAmero",
    "n\xB0": "n\xFAmero",
    "p\xE1g.": "p\xE1gina",
    "p\xE1gs.": "p\xE1ginas",
    "cap.": "cap\xEDtulo",
    "ed.": "edi\xE7\xE3o",
    "vol.": "volume",
    "Dr.": "doutor",
    "Dra.": "doutora",
    "Sr.": "senhor",
    "Sra.": "senhora",
    "Prof.": "professor",
    "Profa.": "professora",
    "Eng.": "engenheiro",
    "Enga.": "engenheira",
    "tel.": "telefone",
    "cel.": "celular",
    "fig.": "figura",
    "figs.": "figuras",
    "tab.": "tabela",
    "art.": "artigo",
    "inc.": "inciso",
    "qtd.": "quantidade",
    "qtde.": "quantidade",
    "vlr.": "valor",
    "orig.": "original",
    "apto.": "apartamento",
    "bl.": "bloco",
    "pp.": "p\xE1ginas",
    "i.e.": "isto \xE9",
    "e.g.": "por exemplo",
    "vs.": "versus",
    "cf.": "confira",
    "s\xE9c.": "s\xE9culo",
    "Ltda.": "limitada",
    "S.A.": "sociedade an\xF4nima",
    "p.s.": "post scriptum"
  }
};

// src/speech/numbers.ts
var NEUTRAL_SOURCE = String.raw`[-+]?\d+`;
var neutral = {
  source: NEUTRAL_SOURCE,
  separators: "",
  quantityText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  rangeText: new RegExp(`^${NEUTRAL_SOURCE}[-\u2013\u2014]${NEUTRAL_SOURCE}$`, "u"),
  chainText: new RegExp(`^[-+]?\\d+(?:[\\/:]\\d+)*$`, "u"),
  groupedText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  quantityLikeText: new RegExp(`^${NEUTRAL_SOURCE}$`, "u"),
  standalone: void 0
};

// src/speech/lexical.ts
var VACUOUS_LEXICAL = {
  vowel: /(?!)/u,
  loneVowel: /(?!)/u,
  singleLetter: /(?!)/u,
  uppercaseRun: /(?!)/u,
  uppercaseLetterRun: /(?!)/u,
  candidateLowerRun: /(?!)/u,
  candidateExactRun: /(?!)/u,
  pluralSuffix: "",
  loneLetterMax: -1,
  wordShapedMin: Number.POSITIVE_INFINITY,
  hexRunMin: Number.POSITIVE_INFINITY
};

// src/speech/tokens.ts
var IDENT_SOURCE = String.raw`[\p{L}_][\p{L}\p{N}_]*`;
var IDENT_FULL = new RegExp(`^${IDENT_SOURCE}$`, "u");

// src/speech/pronunciations.ts
var PACKS = {
  "pt-BR": pt_BR_default2
};
var engines = /* @__PURE__ */ new Map();
function packKey(language) {
  const tag = language.trim().toLowerCase();
  return /^pt(?:[-_][a-z0-9]+)*$/.test(tag) ? "pt-BR" : tag;
}
function speechEngine(language = "pt-BR") {
  const key = packKey(language);
  const existing = engines.get(key);
  if (existing) return existing;
  const pack = PACKS[key];
  if (!pack) return void 0;
  const engine = buildSpeechEngine(pack);
  engines.set(key, engine);
  return engine;
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function compileTerms(terms, flags) {
  const source = terms.map((term, index) => `(?<t${index}>${term.source})`).join("|");
  return {
    pattern: new RegExp(source || "(?!)", flags),
    terms: new Map(terms.map((term, index) => [`t${index}`, term]))
  };
}
function spokenWord(key, spoken) {
  return {
    source: `(?<![\\p{L}\\p{N}_])${escapeRegExp(key)}(?![\\p{L}\\p{N}_])`,
    spoken,
    preserveCase: key.toLowerCase() === spoken.toLowerCase()
  };
}
function buildSpeechEngine(pack) {
  const byLength = (a, b) => b.length - a.length;
  const dictionary = { ...pack.words };
  const words = Object.keys(dictionary).sort(byLength);
  const terms = words.map((key) => spokenWord(key, dictionary[key]));
  const marks = pack.abbreviations?.marks ?? [];
  const abbreviationKeys = words.filter((key) => marks.some((mark) => key.endsWith(mark))).sort(byLength);
  return {
    pack,
    before: compileTerms([], "giu"),
    after: compileTerms(terms, "giu"),
    abbreviations: compileTerms(abbreviationKeys.map((key) => spokenWord(key, dictionary[key])), "giu"),
    spellings: compileTerms([], "giu"),
    sourceTerms: compileTerms(terms, "giu"),
    inlinePhrases: compileTerms(words.filter((key) => key.includes(" ")).map((key) => {
      const term = spokenWord(key, dictionary[key]);
      return { ...term, source: term.source.replace(/ +/g, "[\\s_]+") };
    }), "giu"),
    spokenLower: new Set(words.map((key) => key.toLowerCase())),
    spokenValues: new Set([
      ...Object.values(dictionary).flatMap((spoken) => String(spoken).split(/\s+/)),
      ...Object.values(pack.letters)
    ].map((spoken) => spoken.toLowerCase()))
  };
}

// src/speech/markup.ts
var HTML_ELEMENTS = new Set("a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr svg math acronym applet basefont big center dir font frame frameset marquee noembed noframes param plaintext strike tt xmp".split(" "));

// src/speech/blocks.ts
var abbreviationCache = /* @__PURE__ */ new WeakMap();
function abbreviationsOf(pack) {
  let keys = abbreviationCache.get(pack);
  if (!keys) {
    const marks = pack.abbreviations?.marks ?? [];
    keys = Object.keys(pack.words).filter((word) => marks.some((mark) => word.endsWith(mark))).map((word) => word.toLowerCase());
    abbreviationCache.set(pack, keys);
  }
  return keys;
}
function speechBlocks(source, final = false, target = 320, language) {
  const engine = speechEngine(language);
  const abbreviations = engine ? abbreviationsOf(engine.pack) : [];
  const blocks = [];
  let start = 0;
  let inline = 0;
  let fence = "";
  let brackets = 0;
  let parentheses = 0;
  let lineStart = 0;
  let structural = false;
  const emit = (end) => {
    blocks.push(source.slice(start, end));
    start = end;
    structural = false;
  };
  for (let index = 0; index < source.length; index++) {
    if (index === lineStart && !inline) {
      const lineEnd = source.indexOf("\n", index);
      const line = source.slice(index, lineEnd < 0 ? void 0 : lineEnd);
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length && /^\s*$/.test(line.slice(line.indexOf(marker) + marker.length))) fence = "";
        structural = true;
        index += line.length - 1;
        continue;
      }
      if (/^(?: {4}|\t| {0,3}(?:[#>|]|[-+*]\s|\d+[.)]\s))/.test(line) || /[|*_~]/.test(line) || /<\/?[A-Za-z!]/.test(line)) structural = true;
    }
    const character = source[index];
    if (character === "\n") lineStart = index + 1;
    if (fence) continue;
    if (character === "\\") {
      index++;
      continue;
    }
    if (character === "`") {
      const run = /^`+/.exec(source.slice(index))[0].length;
      if (!inline) inline = run;
      else if (inline === run) inline = 0;
      index += run - 1;
      continue;
    }
    if (inline) continue;
    if (character === "[") brackets++;
    if (character === "]") brackets = Math.max(0, brackets - 1);
    if (character === "(") parentheses++;
    if (character === ")") parentheses = Math.max(0, parentheses - 1);
    if (brackets || parentheses) continue;
    const boundary = /^\n[ \t\r]*\n(?:[ \t\r]*\n)*/.exec(source.slice(index));
    if (boundary) {
      const end = index + boundary[0].length;
      const fragment = source.slice(start, end);
      const continuesList = /^\s*(?:[-+*]|\d+[.)])\s/.test(fragment) && /^(?:[ \t]|[-+*]|\d)/.test(source.slice(end));
      if ((end < source.length || final) && !continuesList && !needsDocumentContext(fragment)) emit(end);
      index = end - 1;
      lineStart = end;
      continue;
    }
    if (structural || !/[.!?…]/.test(character) || index - start < target || needsDocumentContext(source.slice(start, index + 1))) continue;
    const whitespace = /^\s+/.exec(source.slice(index + 1))?.[0];
    if (!whitespace || index + 1 + whitespace.length >= source.length) continue;
    if (character === ".") {
      const prefix = source.slice(start, index + 1).toLowerCase();
      if (abbreviations.some((word) => prefix.endsWith(word) && !/[\p{L}\p{N}_]/u.test(prefix[prefix.length - word.length - 1] ?? ""))) continue;
      if (/(?:^|\s)(?:[A-Za-z]|\d+)\.$/.test(prefix)) continue;
    }
    emit(index + 1 + whitespace.length);
  }
  if (final && start < source.length) emit(source.length);
  return { blocks, rest: source.slice(start) };
}
function needsDocumentContext(source) {
  const prose = source.replace(/(`+)[\s\S]*?\1/g, "");
  if (/(?<!!)\[[^\]\n]+\](?!\()/u.test(prose)) return true;
  const tags = [];
  for (const match of prose.matchAll(/<(\/?)([A-Za-z][\w-]*)\b[^>]*>/g)) {
    const name = match[2].toLowerCase();
    if (/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name) || /\/>$/.test(match[0])) continue;
    if (!match[1] && (HTML_ELEMENTS.has(name) || /(?:^|\n)[ \t]*$/.test(prose.slice(0, match.index)))) tags.push(name);
    else if (tags.at(-1) === name) tags.pop();
  }
  return tags.length > 0;
}

// src/ui/reading/pcm-player.ts
function createPcmPlayback(rt) {
  let process = null;
  let runtime;
  const runtimes = /* @__PURE__ */ new Map();
  let paused = false;
  let generation = 0;
  let nativeActive = false;
  async function prepare(text, server) {
    const key = server ?? "";
    if (!runtimes.has(key)) {
      runtimes.set(key, await rt.rpc("playbackRuntime", {}, server ? { server } : void 0));
    }
    runtime = runtimes.get(key);
    return rt.rpc("openReplyStream", runtime.platform === "darwin" ? { content: text } : { content: text, container: "wav" }, { ...server ? { server } : {}, timeout: 20 });
  }
  function stop() {
    generation++;
    if (nativeActive) {
      nativeActive = false;
      rt.S.Audio.Stop();
    }
    const current = process;
    process = null;
    if (current) {
      try {
        current.Write(JSON.stringify({ command: "stop" }) + "\n");
      } catch {
      }
      try {
        current.Kill();
      } catch {
      }
    }
  }
  function pause(value) {
    paused = value;
    if (nativeActive) {
      if (value) rt.S.Audio.Pause();
      else rt.S.Audio.Resume();
    }
    if (process && !process.Write(JSON.stringify({ command: value ? "pause" : "resume" }) + "\n")) {
      throw new Error(rt.i18n.t("errors.pcmControl"));
    }
  }
  async function play(url, volume, onStarted) {
    const gen = ++generation;
    runtime ??= await rt.rpc("playbackRuntime");
    if (gen !== generation) return;
    if (runtime.platform !== "darwin" && runtime.platform !== "linux") {
      nativeActive = true;
      try {
        const playback = rt.S.Audio.PlayFileAsync(url, { volume });
        onStarted();
        if (paused) pause(true);
        const completed = await playback;
        if (gen === generation && !completed) throw new Error(rt.i18n.t("errors.nativePlayback"));
      } finally {
        if (gen === generation) nativeActive = false;
      }
      return;
    }
    if (!rt.S.Process?.Spawn) throw new Error(rt.i18n.t("errors.audioProcess"));
    const current = rt.S.Process.Spawn({
      program: runtime.program,
      args: [runtime.script, url, String(volume)],
      keepStdin: true
    });
    process = current;
    let complete = false;
    let failure = "";
    let started = false;
    const output = current.Output.Connect((_stream, line) => {
      if (gen !== generation) return;
      try {
        const event = JSON.parse(line);
        if (event.event === "started" && !started) {
          started = true;
          onStarted();
        }
        if (event.event === "completed") complete = true;
        if (event.event === "error") failure = event.message || rt.i18n.t("errors.pcm");
      } catch {
      }
    });
    try {
      if (paused) pause(true);
      const exit = await current.WaitAsync();
      if (gen !== generation) return;
      if (!complete || exit.code !== 0) throw new Error(failure || exit.error || rt.i18n.t("errors.audioIncomplete", { code: exit.code ?? rt.i18n.t("errors.unknown") }));
    } catch (error) {
      if (gen === generation) throw new Error(errorMessage(error));
    } finally {
      output.Disconnect();
      if (process === current) process = null;
      try {
        current.Kill();
      } catch {
      }
    }
  }
  return { prepare, play, stop, pause };
}

// src/ui/reading/player.ts
function serverOf(source) {
  const key = source?.sessionKey;
  if (!key) return void 0;
  const bar = key.indexOf("|");
  return bar > 0 ? key.slice(0, bar) : void 0;
}
function makeBars(seed) {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const bars = [];
  for (let index = 0; index < 36; index++) {
    hash = Math.imul(hash, 1664525) + 1013904223 >>> 0;
    bars.push(0.22 + (hash >>> 8) % 1e3 / 1e3 * 0.78);
  }
  return bars;
}
function createPlayer(rt) {
  const pcm = createPcmPlayback(rt);
  const state = {
    phase: "idle",
    source: null,
    chunk: 0,
    chunks: 0,
    elapsed: 0,
    error: "",
    title: "",
    bars: makeBars("voice")
  };
  let runEpoch = 0;
  let activeAbort = null;
  let lastText = "";
  let disposed = false;
  let startedAt = 0;
  let elapsedBase = 0;
  let pausedAt = 0;
  let ticker = 0;
  let held = false;
  let heldAt = 0;
  let holdWaiters = [];
  let replayText = "";
  let replaySource;
  let stream = null;
  let cancelling = Promise.resolve();
  function cancelStream() {
    const current = stream;
    stream = null;
    if (current) {
      cancelling = cancelling.then(() => rt.rpc("closeReplyStream", { streamID: current.id }, current.server ? { server: current.server } : void 0)).catch(() => {
      });
    }
    return cancelling;
  }
  function releaseHold() {
    const waiters = holdWaiters;
    holdWaiters = [];
    for (const wake of waiters) {
      try {
        wake();
      } catch {
      }
    }
  }
  function waitHold() {
    if (!held) return Promise.resolve();
    return new Promise((resolve) => {
      holdWaiters.push(resolve);
    });
  }
  function setHeld(value) {
    if (held === value) return;
    held = value;
    if (held) {
      heldAt = Date.now();
      if (state.phase !== "idle" && state.phase !== "error") {
        try {
          pcm.pause(true);
        } catch {
        }
      }
      return;
    }
    if (heldAt) {
      const pausedFor = Date.now() - heldAt;
      heldAt = 0;
      if (startedAt && state.phase !== "idle") startedAt += pausedFor;
    }
    releaseHold();
    if (state.phase !== "idle" && state.phase !== "error") {
      try {
        pcm.pause(state.phase === "paused");
      } catch {
      }
    }
  }
  function reset() {
    state.phase = "idle";
    state.source = null;
    state.chunk = 0;
    state.chunks = 0;
    state.elapsed = 0;
    state.error = "";
    state.title = "";
    activeAbort = null;
    elapsedBase = 0;
    pausedAt = 0;
  }
  function stop() {
    runEpoch++;
    ticker++;
    void cancelStream();
    const current = activeAbort;
    activeAbort = null;
    lastText = "";
    try {
      if (current) current.abort(new Error(rt.i18n.t("errors.readingInterrupted")));
    } catch {
    }
    try {
      pcm.stop();
      pcm.pause(held);
    } catch {
    }
    reset();
    rt.refresh();
  }
  function tick(gen) {
    const current = ++ticker;
    task.spawn(async () => {
      while (!disposed && gen === runEpoch && current === ticker && (state.phase === "speaking" || state.phase === "paused")) {
        await task.wait(0.25);
        if (gen !== runEpoch || current !== ticker) return;
        if (state.phase === "speaking" && !held) state.elapsed = elapsedBase + (Date.now() - startedAt) / 1e3;
        rt.refresh();
      }
    });
  }
  function togglePause() {
    if (state.phase === "speaking") {
      state.phase = "paused";
      pausedAt = Date.now();
      try {
        pcm.pause(true);
      } catch {
      }
      rt.refresh();
      return;
    }
    if (state.phase === "paused") {
      state.phase = "speaking";
      if (pausedAt) elapsedBase += 0;
      pausedAt = 0;
      startedAt = Date.now() - (state.elapsed - elapsedBase) * 1e3;
      try {
        pcm.pause(held);
      } catch {
      }
      rt.refresh();
    }
  }
  async function playBlock(gen, text, signal, server) {
    await waitHold();
    await cancelling;
    if (gen !== runEpoch || signal.aborted) return;
    const prepared = await pcm.prepare(text, server);
    if (gen !== runEpoch || signal.aborted) {
      if (prepared?.streamID) await rt.rpc("closeReplyStream", { streamID: prepared.streamID }, server ? { server } : void 0);
      return;
    }
    if (prepared?.empty) return;
    if (!prepared?.streamID || !prepared.streamURL) throw new Error(rt.i18n.t("errors.audioPreparation"));
    const current = { id: prepared.streamID, gen, server };
    stream = current;
    const volume = Math.max(0, Math.min(1, (rt.settings.tts.volume ?? 100) / 100));
    try {
      await waitHold();
      if (gen !== runEpoch || signal.aborted) return;
      let started = 0;
      await pcm.play(prepared.streamURL, volume, () => {
        if (gen !== runEpoch || signal.aborted) return;
        started = Date.now();
        state.phase = "speaking";
        startedAt = started;
        tick(gen);
        rt.refresh();
      });
      if (gen !== runEpoch || signal.aborted) return;
      if (started) elapsedBase += (Date.now() - started) / 1e3;
      state.elapsed = elapsedBase;
      rt.refresh();
    } finally {
      if (stream === current) await cancelStream();
      else await cancelling;
    }
  }
  async function* blocksOf(input, signal) {
    if (typeof input === "string") {
      yield* speechBlocks(input, true).blocks;
      return;
    }
    const iterator = input[Symbol.asyncIterator]();
    try {
      while (!signal.aborted && genAlive()) {
        const next = await iterator.next();
        if (next.done) return;
        if (next.value && String(next.value).trim()) yield String(next.value);
      }
    } finally {
      try {
        if (iterator.return) await iterator.return();
      } catch {
      }
    }
  }
  let currentGen = 0;
  function genAlive() {
    return currentGen === runEpoch;
  }
  async function run(input, gen, signal, server) {
    currentGen = gen;
    try {
      for await (const block of blocksOf(input, signal)) {
        if (signal.aborted || gen !== runEpoch) return;
        state.chunks = state.chunk + 1;
        state.phase = "planning";
        rt.refresh();
        await playBlock(gen, block, signal, server);
        if (signal.aborted || gen !== runEpoch) return;
        state.chunk += 1;
        rt.refresh();
      }
      if (gen === runEpoch && !signal.aborted) {
        reset();
        rt.refresh();
      }
    } catch (error) {
      if (gen !== runEpoch || signal.aborted || disposed) return;
      state.phase = "error";
      state.error = errorMessage(error);
      rt.toastError(rt.i18n.t("errors.reading", { error: state.error }));
      rt.refresh();
    }
  }
  async function play(input, source) {
    if (disposed) return;
    const compare = typeof input === "string" ? input.trim() : "";
    if (!compare && typeof input === "string") return;
    if (state.phase !== "idle" && state.phase !== "error" && compare && lastText === compare) return;
    stop();
    const gen = ++runEpoch;
    const abort = new AbortController();
    activeAbort = abort;
    lastText = compare;
    replayText = compare;
    replaySource = source || void 0;
    state.phase = "planning";
    state.error = "";
    state.source = source || null;
    state.title = rt.i18n.t(source && source.messageID ? "reading.playingReply" : "reading.playing");
    state.elapsed = 0;
    state.chunk = 0;
    state.chunks = 0;
    state.bars = makeBars(source ? `${source.sessionKey || ""}:${source.messageID}:${source.partID || ""}` : "voice");
    rt.refresh();
    await run(input, gen, abort.signal, serverOf(source));
  }
  function retry() {
    if (state.phase !== "error" || !replayText) return;
    void play(replayText, replaySource);
  }
  function dispose() {
    disposed = true;
    stop();
  }
  return {
    state,
    active: () => state.phase !== "idle",
    play,
    retry,
    stop,
    togglePause,
    hold: setHeld,
    dispose
  };
}

// src/reading/feed.ts
var SpeechFeed = class {
  constructor() {
    __publicField(this, "waiting", []);
    __publicField(this, "wake");
    __publicField(this, "ended", false);
    __publicField(this, "error");
    __publicField(this, "cancelled", false);
  }
  [Symbol.asyncIterator]() {
    return this;
  }
  push(text) {
    if (this.ended || this.cancelled) return;
    this.waiting.push(text);
    this.wake?.();
  }
  close() {
    this.ended = true;
    this.wake?.();
  }
  fail(error) {
    this.error = error;
    this.waiting = [];
    this.close();
  }
  async next() {
    while (!this.waiting.length && !this.ended && !this.cancelled) await new Promise((resolve) => {
      this.wake = resolve;
    });
    this.wake = void 0;
    if (this.error) throw this.error;
    const value = this.waiting.shift();
    return value === void 0 ? { done: true, value: void 0 } : { done: false, value };
  }
  async return() {
    this.cancelled = true;
    this.waiting = [];
    this.wake?.();
    return { done: true, value: void 0 };
  }
};

// src/reading/auto-read.ts
function createAutoRead(options) {
  const seen = /* @__PURE__ */ new Set();
  const SUBAGENT_MARKS = 2e3;
  const subagents = /* @__PURE__ */ new Set();
  const markSubagent = (serverID, sessionID) => {
    if (!serverID || !sessionID) return;
    const key = `${serverID}
${sessionID}`;
    if (subagents.has(key)) return;
    subagents.add(key);
    if (subagents.size > SUBAGENT_MARKS) subagents.delete(subagents.values().next().value);
  };
  const live = /* @__PURE__ */ new Map();
  let disposed = false;
  const keyOf = (serverID, text) => `${serverID}|${text.sessionID}|${text.assistantMessageID}:text:${text.ordinal}`;
  const remember = (key) => {
    seen.add(key);
    if (seen.size > 2e3) seen.delete(seen.values().next().value);
  };
  const cancel = () => {
    for (const [key, state] of live) {
      void state.feed.return();
      remember(key);
    }
    live.clear();
  };
  const sessionFor = (serverID, text) => {
    if (subagents.has(`${serverID}
${text.sessionID}`) || options.subagent?.(serverID, text.sessionID)) return void 0;
    return options.sessions().find((item) => item.serverID === serverID && item.id === text.sessionID);
  };
  function flush(serverID, key, final) {
    const state = live.get(key);
    const session = sessionFor(serverID, state.identity);
    if (!session || !options.enabled() || state.feed.cancelled) {
      void state.feed.return();
      live.delete(key);
      remember(key);
      return;
    }
    const { blocks, rest } = speechBlocks(state.pending, final);
    if (!blocks.length) return;
    if (!state.queued) {
      state.queued = options.enqueue(session, { ...state.identity, text: "", blocks: state.feed });
      if (!state.queued) {
        void state.feed.return();
        live.delete(key);
        remember(key);
        return;
      }
    }
    for (const block of blocks) state.feed.push(block);
    state.emitted += blocks.join("");
    state.pending = rest;
  }
  return {
    cancel,
    markSubagent,
    sessionStopped(serverID, sessionID) {
      for (const [key, state] of live) {
        if (!key.startsWith(`${serverID}|${sessionID}|`)) continue;
        const session = sessionFor(serverID, state.identity);
        if (session) options.cancel?.(session, state.identity);
        void state.feed.return();
        live.delete(key);
        remember(key);
      }
    },
    prune() {
      for (const [key, state] of live) {
        if (options.sessions().some((session) => key.startsWith(`${session.serverID}|${session.id}|`))) continue;
        void state.feed.return();
        live.delete(key);
        remember(key);
      }
    },
    dispose() {
      disposed = true;
      cancel();
    },
    textStarted(serverID, text) {
      const key = keyOf(serverID, text);
      if (disposed || seen.has(key) || live.has(key)) return;
      if (!options.enabled() || !sessionFor(serverID, text)) {
        remember(key);
        return;
      }
      live.set(key, { identity: text, pending: "", emitted: "", feed: new SpeechFeed(), queued: false });
    },
    textDelta(serverID, text) {
      const key = keyOf(serverID, text);
      const state = live.get(key);
      if (disposed || !state) return;
      state.pending += text.delta;
      try {
        flush(serverID, key, false);
      } catch (error) {
        state.feed.fail(error);
        live.delete(key);
        remember(key);
        options.onError(error);
      }
    },
    textEnded(serverID, text) {
      const key = keyOf(serverID, text);
      if (disposed || seen.has(key)) return;
      const state = live.get(key);
      if (state) {
        try {
          if (!text.text.startsWith(state.emitted)) throw new Error("O texto j\xE1 enviado \xE0 leitura foi alterado durante a gera\xE7\xE3o. A leitura foi interrompida para n\xE3o repetir conte\xFAdo.");
          state.pending = text.text.slice(state.emitted.length);
          flush(serverID, key, true);
          state.feed.close();
          live.delete(key);
          remember(key);
        } catch (error) {
          state.feed.fail(error);
          live.delete(key);
          remember(key);
          options.onError(error);
        }
        return;
      }
      if (!options.enabled() || !text.text.trim()) return;
      const session = sessionFor(serverID, text);
      if (!session) return;
      try {
        options.enqueue(session, text);
        remember(key);
      } catch (error) {
        options.onError(error);
      }
    }
  };
}

// src/reading/queue.ts
function createSpeechQueue(options) {
  let waiting = [];
  let active;
  let pumping = false;
  let paused = false;
  let disposed = false;
  const publish = () => options.changed(active?.entry, [...waiting]);
  async function pump() {
    if (pumping || disposed) return;
    pumping = true;
    try {
      while (!disposed && !paused && waiting.length) {
        const entry = waiting.shift();
        const abort = new AbortController();
        active = { entry, abort };
        publish();
        let cancelled;
        const interruption = new Promise((resolve) => {
          cancelled = resolve;
        });
        abort.signal.addEventListener("abort", cancelled, { once: true });
        try {
          await Promise.race([
            Promise.resolve().then(() => {
              abort.signal.throwIfAborted();
              return options.run(entry, abort.signal);
            }),
            interruption
          ]);
        } catch (error) {
          if (!abort.signal.aborted) options.error(error, entry);
        } finally {
          abort.signal.removeEventListener("abort", cancelled);
          active = void 0;
          publish();
        }
      }
    } finally {
      pumping = false;
    }
  }
  function cancelWhere(matches) {
    waiting = waiting.filter((entry) => {
      if (!matches(entry)) return true;
      entry.cancel?.();
      return false;
    });
    if (active && matches(active.entry)) {
      active.abort.abort();
      active.entry.cancel?.();
      options.stop();
    }
    publish();
  }
  return {
    enqueue(entry) {
      if (disposed || active?.entry.id === entry.id || waiting.some((item) => item.id === entry.id)) return false;
      if (waiting.length >= 100) throw new Error("A fila de leitura est\xE1 cheia. Cancele algumas leituras antes de adicionar outras.");
      waiting.push(entry);
      publish();
      void pump();
      return true;
    },
    cancelWhere,
    setPaused(value) {
      paused = value;
      if (!paused) void pump();
    },
    clear() {
      cancelWhere(() => true);
    },
    dispose() {
      disposed = true;
      cancelWhere(() => true);
    }
  };
}

// src/ui/reading/controller.ts
function matchesReadingTurn(entry, sessionKey, messageID) {
  return !!entry.source && entry.source.sessionKey === sessionKey && (entry.source.messageID === messageID || entry.source.turnID === messageID);
}
function createReadings(rt, player) {
  const S = rt.S;
  const state = { active: void 0, waiting: [] };
  let paused = false;
  let disposed = false;
  const resolving = /* @__PURE__ */ new Set();
  const retry = /* @__PURE__ */ new Set();
  const queue = createSpeechQueue({
    async run(entry, signal) {
      if (entry.automatic && !(rt.settings.enabled && rt.settings.tts.autoSpeak)) return;
      const text = entry.text ?? (entry.load ? await entry.load() : "");
      signal.throwIfAborted();
      if (entry.automatic && !(rt.settings.enabled && rt.settings.tts.autoSpeak)) return;
      if (!text) return;
      await player.play(text, entry.source);
    },
    stop: () => player.stop(),
    changed: (active, waiting) => {
      state.active = active || void 0;
      state.waiting = waiting;
      rt.refresh();
    },
    error: (error) => {
      if (!disposed) rt.toastError(errorMessage(error));
    }
  });
  function enqueue(entry) {
    if (disposed) return false;
    const accepted = queue.enqueue(entry);
    if (accepted) void resolveTurn(entry);
    return accepted;
  }
  async function resolveTurn(entry) {
    const key = entry.source.sessionKey;
    const separator = key.lastIndexOf("|");
    if (separator < 0 || entry.source.turnID) return;
    if (resolving.has(entry)) {
      retry.add(entry);
      return;
    }
    resolving.add(entry);
    try {
      const result = await rt.rpc("assistantTurn", {
        threadID: key.slice(separator + 1),
        replyID: entry.source.messageID
      }, { server: key.slice(0, separator), timeout: 15 });
      if (disposed || !result?.replyID) return;
      if (state.active !== entry && !state.waiting.includes(entry)) return;
      if (result.resolved === false || result.resolved !== true && result.replyID === entry.source.messageID) return;
      entry.source.turnID = result.replyID;
      rt.refresh();
    } catch {
    } finally {
      resolving.delete(entry);
      const again = retry.delete(entry);
      if (again && !disposed && (state.active === entry || state.waiting.includes(entry))) {
        void resolveTurn(entry);
      }
    }
  }
  function resolvePendingTurns() {
    if (disposed) return;
    if (state.active) void resolveTurn(state.active);
    for (const entry of state.waiting) void resolveTurn(entry);
  }
  function cancelWhere(matches) {
    queue.cancelWhere(matches);
  }
  function clear() {
    queue.clear();
  }
  function hold(held) {
    paused = held;
    queue.setPaused(held);
  }
  function dispose() {
    disposed = true;
    for (const connection of connections) {
      try {
        connection.Disconnect();
      } catch {
      }
    }
    connections.length = 0;
    autoRead.dispose();
    queue.dispose();
    player.stop();
  }
  const sessions = () => {
    const seen = /* @__PURE__ */ new Set();
    const list = [];
    for (const tab of S.Tabs.List()) {
      if (!tab.sessionId) continue;
      const serverID = tab.server || "local";
      if (isServerRemote(S, serverID)) continue;
      const key = `${serverID}|${tab.sessionId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ key, id: tab.sessionId, serverID });
    }
    return list;
  };
  const autoRead = createAutoRead({
    sessions,
    enabled: () => rt.settings.enabled && rt.settings.tts.autoSpeak,
    enqueue: (session, text) => {
      const partID = `${text.assistantMessageID}:text:${text.ordinal}`;
      return enqueue({
        id: `${session.key}|${partID}`,
        source: { sessionKey: session.key, messageID: text.assistantMessageID, partID },
        automatic: true,
        text: text.blocks ?? text.text,
        cancel: () => {
          try {
            if (text.blocks && text.blocks.return) void text.blocks.return();
          } catch {
          }
        }
      });
    },
    onError: () => rt.toastError(rt.i18n.t("errors.enqueueReply")),
    cancel: (session, text) => {
      cancelWhere(
        (entry) => entry.automatic && entry.source.sessionKey === session.key && entry.source.messageID === text.assistantMessageID
      );
    }
  });
  const connections = [];
  const listen = (signal, callback) => {
    try {
      if (signal && typeof signal.Connect === "function") connections.push(signal.Connect(callback));
    } catch {
    }
  };
  const textConnection = onServerEvents(S, "session.text.", (event) => {
    if (disposed || !event || !event.data) return;
    const serverID = event.serverId || "local";
    try {
      if (event.type === "session.text.started") autoRead.textStarted(serverID, event.data);
      else if (event.type === "session.text.delta") autoRead.textDelta(serverID, event.data);
      else if (event.type === "session.text.ended") autoRead.textEnded(serverID, event.data);
      resolvePendingTurns();
    } catch (error) {
      rt.toastError(errorMessage(error));
    }
  });
  if (textConnection) connections.push(textConnection);
  const executionConnection = onServerEvents(S, "session.execution.", (event) => {
    if (disposed || !event || !event.data) return;
    if (event.type !== "session.execution.interrupted" && event.type !== "session.execution.failed") return;
    autoRead.sessionStopped(event.serverId || "local", event.data.sessionID);
  });
  if (executionConnection) connections.push(executionConnection);
  listen(S.Tabs.Changed, () => {
    if (disposed) return;
    autoRead.prune();
    const open = new Set(sessions().map((session) => session.key));
    cancelWhere((entry) => entry.automatic && !open.has(entry.source.sessionKey));
    rt.refresh();
  });
  listen(S.Sessions?.Changed, resolvePendingTurns);
  return {
    state,
    enqueue,
    cancelWhere,
    clear,
    hold,
    autoCancel: () => autoRead.cancel(),
    dispose
  };
}

// src/ui/shortcut-tooltip.ts
function shortcutIconButton(props, keys, onHover) {
  const { help, keybind: command, ...button } = props;
  if (!keys || keys === "none") return ui.iconButton({ ...button, help });
  return ui.tooltip({ key: `${props.key}-tooltip`, side: props.helpSide || "bottom" }, [
    onHover ? ui.box({ key: `${props.key}-hover`, onHover }, [ui.iconButton(button)]) : ui.iconButton(button),
    ui.row({ key: `${props.key}-tip`, align: "center", gap: 8 }, [
      ui.text(help || props.label, { size: 12, noWrap: true }),
      // Resolve current platform keycaps/remappings from the command, not its
      // already-formatted display label returned by Commands.Keybind.
      ui.keybind(command ? { command } : { keys })
    ])
  ]);
}

// src/ui/reading/controls.ts
function canStop(player, readings) {
  return player.active() || !!readings.state.active || readings.state.waiting.length > 0;
}
function stopReading(player, readings) {
  readings.autoCancel();
  readings.clear();
  player.stop();
}
function installReadingShortcut(rt, player, readings, readLast, title = "Read the last reply or stop playback") {
  rt.ctx.AddCommand({
    id: "read-aloud",
    get title() {
      return rt.i18n?.t("command.readLastOrStop") ?? title;
    },
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+a",
    editable: true,
    enabled: () => {
      rt.sig.Version();
      return canStop(player, readings) || rt.settings.enabled && !!rt.S.Sessions.Routed()?.id && !isRemoteSession(rt.S);
    },
    run: () => {
      if (canStop(player, readings)) stopReading(player, readings);
      else if (rt.settings.enabled && rt.S.Sessions.Routed()?.id && !isRemoteSession(rt.S)) readLast();
    }
  });
}
function renderReadingControl(rt, player, readings, readLast, enabled = true, command, shortcut = "ctrl+alt+a", onHover) {
  const stoppable = canStop(player, readings);
  if (!stoppable) {
    if (!readLast) return null;
    const remote = isRemoteSession(rt.S);
    const label = remote ? rt.i18n.t("errors.remoteSession") : rt.i18n.t("reading.lastReply");
    return shortcutIconButton({
      key: "voice-read-last",
      icon: "speaker",
      label,
      help: label,
      keybind: command,
      variant: "ghost-muted",
      size: "small",
      disabled: !enabled,
      onPress: () => {
        if (enabled) readLast();
      }
    }, shortcut, onHover);
  }
  return shortcutIconButton({
    key: "voice-stop-reading",
    icon: "stop",
    label: rt.i18n.t("reading.stopAll"),
    help: rt.i18n.t("reading.stopAll"),
    keybind: command,
    variant: "ghost-muted",
    size: "small",
    onPress: () => {
      stopReading(player, readings);
    }
  }, shortcut, onHover);
}

// src/ui/composer-controls.ts
function installComposerControls(rt, dictate, reading) {
  const S = rt.S;
  const active = () => {
    rt.sig.Version();
    return rt.settings.enabled && !!dictate.target();
  };
  const ownTarget = () => !dictate.state.target || dictate.state.target === dictate.target();
  const canStopReading = () => !!reading && (reading.player.active() || !!reading.readings.state.active || reading.readings.state.waiting.length > 0);
  const canReadLast = () => rt.settings.enabled && !isRemoteSession(S) && (reading?.canReadLast?.() ?? true);
  const readingControl = () => reading ? renderReadingControl(
    rt,
    reading.player,
    reading.readings,
    reading.readLast,
    canReadLast(),
    `${rt.ctx.id}.read-aloud`,
    S.Commands?.Keybind?.(`${rt.ctx.id}.read-aloud`) ?? "ctrl+alt+a",
    () => rt.refreshComposer?.(true)
  ) : null;
  function controls() {
    if (!rt.settings.enabled) return [];
    if (!active()) return [readingControl()].filter(Boolean);
    const state = dictate.state;
    const buttons = [];
    const button = (key, props) => shortcutIconButton({
      key,
      size: "small",
      variant: "ghost-muted",
      ...props
    }, props.keybind ? S.Commands?.Keybind?.(props.keybind) ?? "ctrl+alt+s" : void 0, () => rt.refreshComposer?.(true));
    if (state.phase === "recording") {
      if (ownTarget()) {
        buttons.push(button("voice-send", {
          icon: "arrow-up",
          label: rt.i18n.t("dictation.send"),
          help: rt.i18n.t("dictation.sendHelp"),
          variant: "ghost",
          pressed: true,
          keybind: `${rt.ctx.id}.dictation-enter`,
          onPress: () => {
            void dictate.finish(true);
            S.Composer.Focus();
          }
        }));
        buttons.push(button("voice-keep", {
          icon: "check",
          label: rt.i18n.t("dictation.keep"),
          help: rt.i18n.t("dictation.keepHelp"),
          onPress: () => {
            void dictate.finish(false);
            S.Composer.Focus();
          }
        }));
      }
      buttons.push(button("voice-mic", {
        icon: "mic-muted",
        label: rt.i18n.t("dictation.cancelRecording"),
        help: rt.i18n.t("dictation.cancelRecording"),
        variant: "ghost-muted",
        onPress: () => {
          dictate.discard();
          S.Composer.Focus();
        }
      }));
    } else if (state.phase === "error" && state.pending) {
      buttons.push(button("voice-mic", {
        icon: ownTarget() ? "retry" : "mic",
        label: rt.i18n.t(ownTarget() ? "dictation.retry" : "dictation.returnToConversation"),
        help: rt.i18n.t(ownTarget() ? "dictation.retry" : "dictation.returnToConversation"),
        disabled: !ownTarget(),
        onPress: () => {
          if (ownTarget()) void dictate.retry();
          S.Composer.Focus();
        }
      }));
      buttons.push(button("voice-discard", {
        icon: "close",
        label: rt.i18n.t("dictation.discard"),
        help: rt.i18n.t("dictation.discard"),
        onPress: () => {
          dictate.discard();
          S.Composer.Focus();
        }
      }));
    } else if (state.phase !== "idle" && state.phase !== "error") {
      buttons.push(button("voice-mic", {
        icon: "stop-loading",
        label: rt.i18n.t("dictation.cancelRecording"),
        help: state.progress || rt.i18n.t("dictation.cancelLoading"),
        pressed: true,
        variant: "ghost-muted",
        onPress: () => {
          dictate.discard();
          S.Composer.Focus();
        }
      }));
    } else {
      const remote = isRemoteSession(S);
      const micLabel = remote ? rt.i18n.t("errors.remoteSession") : rt.i18n.t("dictation.dictate");
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: micLabel,
        help: micLabel,
        keybind: `${rt.ctx.id}.dictation-enter`,
        disabled: remote,
        onPress: () => {
          void dictate.toggle(false);
          S.Composer.Focus();
        }
      }));
    }
    if (reading) {
      const control = readingControl();
      if (control) buttons.unshift(control);
    }
    return buttons;
  }
  const slot = rt.ctx.AddSlot({
    id: "composer-dictation",
    at: "composer.toolbar",
    order: 20,
    render: (view) => {
      const version = `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}|${dictate.target()}|${dictate.state.phase}`;
      return view.Memo("voice-composer-toolbar", version, () => {
        const buttons = controls();
        if (!buttons.length) return null;
        return ui.row({ key: "voice-composer-row", gap: 2, h: 28, align: "center" }, buttons);
      });
    }
  });
  let signature = "";
  let bumps = 0;
  rt.refreshComposer = (force = false) => {
    const state = dictate.state;
    const next = [
      rt.settings.enabled,
      rt.i18n.locale(),
      dictate.target(),
      state.phase,
      state.progress,
      !!state.pending,
      ownTarget(),
      canStopReading(),
      canReadLast(),
      isRemoteSession(S)
    ].join("|");
    if (next === signature && !force) return;
    signature = next;
    if (force) rt.sig.Fire();
    slot.Refresh();
    const handle = rt.ctx.AddComposerPill({
      id: `composer-dictation-refresh-${++bumps}`,
      show: () => null
    });
    handle.Withdraw();
  };
}

// src/models/catalog.ts
var LOCAL_MODELS = {
  libra: {
    title: "Modelo Libra TTS",
    description: "Leitura em voz alta, com oito vozes. Cerca de 1 GB de modelos, al\xE9m das depend\xEAncias.",
    ready: "libraReady"
  },
  nemotron: {
    title: "Modelo Nemotron",
    description: "Checkpoint oficial NVIDIA 0,6B (cerca de 2,55 GB), com PyTorch e Transformers. Linux: CUDA. Mac Apple Silicon: MPS quando dispon\xEDvel, sen\xE3o CPU. Ditado cont\xEDnuo em streaming com pontua\xE7\xE3o final local.",
    ready: "nemotronReady"
  }
};
function installActive(phase) {
  return phase === "running" || phase === "cancelling";
}

// src/ui/settings/model-install.ts
function createModelInstallControls(rt, translate2) {
  const t = translate2 ?? ((key, values) => rt.i18n.t(key, values));
  let status;
  let busy = false;
  let error = "";
  let disposed = false;
  let watching = false;
  let version = 0;
  let request = 0;
  let details = "";
  const refresh = () => {
    version++;
    if (!disposed) rt.refresh();
  };
  async function read() {
    const token = ++request;
    const next = await rt.rpc("localModelInstallStatus", {});
    if (disposed || token !== request) return;
    status = next;
    error = "";
    refresh();
  }
  async function watch() {
    if (watching || disposed) return;
    watching = true;
    try {
      while (!disposed && installActive(status?.job.phase)) {
        await task.wait(1);
        if (disposed) break;
        await read();
      }
    } catch (cause) {
      error = t("errors.installStatus", { error: errorMessage(cause) });
      refresh();
    } finally {
      watching = false;
    }
  }
  async function check() {
    if (busy || disposed) return;
    busy = true;
    refresh();
    try {
      await read();
      task.spawn(watch);
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      busy = false;
      refresh();
    }
  }
  async function action(method, input = {}) {
    if (busy || disposed) return;
    busy = true;
    error = "";
    request++;
    refresh();
    try {
      const next = await rt.rpc(method, input);
      if (disposed) return;
      status = next;
      task.spawn(watch);
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      busy = false;
      refresh();
    }
  }
  task.spawn(check);
  function render(component, use) {
    const model = LOCAL_MODELS[component];
    const job = status?.job;
    const active = installActive(job?.phase);
    const own = job?.component === component;
    const ready = !!status?.setup[model.ready];
    const supported = !!status?.setup.supported && (component !== "nemotron" || status.nemotronSupported);
    const retry = own && ["failed", "cancelled"].includes(job.phase);
    let note = error || (own && job.phase !== "idle" ? job.message : ready ? t("models.installed") : t("models.notInstalled"));
    if (own && job.phase === "failed") note = t("models.installFailed", { error: job.message });
    if (active && !own) note = ready ? t("models.otherInstallingReady") : t("models.otherInstalling");
    if (!status && !error) note = t("models.checking");
    if (status && !supported) note = t("models.unsupported");
    const buttons = [];
    if (!status || error) {
      buttons.push(ui.button({ key: `model-${component}-refresh`, text: t("models.refresh"), disabled: busy, onPress: () => void check() }));
    } else if (own && active) {
      buttons.push(ui.button({
        key: `model-${component}-cancel`,
        text: job.phase === "cancelling" ? t("models.cancelling") : t("models.cancel"),
        disabled: busy || job.phase === "cancelling",
        onPress: () => void action("localModelInstallCancel")
      }));
    } else {
      buttons.push(ui.button({
        key: `model-${component}-install`,
        text: retry ? t("models.retry") : ready ? use ? t("models.use") : t("models.installed") : t("models.install"),
        disabled: busy || active || !supported || ready && !use && !retry,
        onPress: () => {
          if (ready && use && !retry) use();
          else void action("localModelInstall", { component });
        }
      }));
    }
    if (own && job.details) buttons.push(ui.button({
      key: `model-${component}-details`,
      text: details === component ? t("models.hideDetails") : t("models.details"),
      onPress: () => {
        details = details === component ? "" : component;
        refresh();
      }
    }));
    return ui.col({ key: `model-install-${component}`, w: "full", gap: 6 }, [
      ui.settingsRow({
        key: `row-model-install-${component}`,
        id: `model-install-${component}`,
        title: t(`models.${component}.title`),
        description: `${t(`models.${component}.description`)}
${note}`
      }, ui.row({ key: `model-${component}-actions`, gap: 6, align: "center" }, buttons)),
      ...details === component && own && job.details ? [ui.text(job.details, { key: `model-${component}-log`, size: 12, color: "text-weak", wrap: true })] : []
    ]);
  }
  return { render, key: () => version, dispose() {
    disposed = true;
    request++;
  } };
}

// src/ui/settings/page.ts
function settingsSelect(props) {
  const { w, ...selectProps } = props;
  return ui.row({ key: `${props.key}-align`, maxW: w, shrink: true, align: "center", justify: "end" }, [
    ui.select(selectProps)
  ]);
}
function createSettingsPage(ctx, rt) {
  const S = rt.S;
  const language = (key, values) => rt.i18n.t(key, values);
  const fields = /* @__PURE__ */ new Map();
  const modelInstalls = createModelInstallControls(rt, language);
  const state = {
    voices: [],
    loading: false,
    playingSample: false,
    micLevel: 0,
    micActive: false,
    micError: "",
    loadToken: 0,
    micCapture: null,
    micLevelAt: 0,
    gpus: []
  };
  function addField(key, initial, onInput) {
    const editor = ctx.CreateEditor(initial);
    let applying = false;
    editor.Changed.Connect((text) => {
      if (applying) return;
      onInput(text);
    });
    const field = {
      editor,
      sync(value, force = false) {
        if (applying) return;
        if (!force && editor.Focused()) return;
        if (editor.Text() === value) return;
        applying = true;
        try {
          editor.SetText(value);
        } finally {
          applying = false;
        }
      }
    };
    fields.set(key, field);
    return field;
  }
  const settings = () => rt.settings;
  const s = () => settings().stt;
  const t = () => settings().tts;
  const patchStt = (patch) => void rt.patch({ stt: { ...s(), ...patch } });
  const patchTts = (patch) => void rt.patch({ tts: { ...t(), ...patch } });
  addField("libraSeed", "0", (value) => {
    if (/^\d+$/.test(value) && Number(value) <= 2147483647) patchTts({ libraSeed: Number(value) });
  });
  addField("libraSampleText", "", (value) => patchTts({ libraSampleText: value.slice(0, 2e3) }));
  function ttsLanguageLabel(value) {
    if (value === "auto") return language("options.auto");
    return language(`libraLanguages.${value}`);
  }
  function fieldNode(key, value, props = {}) {
    const field = fields.get(key);
    field.sync(value, !!props.force);
    const { force: _force, ...rest } = props;
    return ui.field({
      key: `field-${key}`,
      editor: field.editor,
      w: "full",
      shrink: true,
      minW: 0,
      ...rest
    });
  }
  function optionListWithFallback(base, current) {
    const options = [...base];
    if (!current) return options;
    const available = new Set(options.map((option) => option.value));
    if (!available.has(current)) options.unshift({ value: current, label: current });
    return options;
  }
  function gpuOptions(current) {
    const value = current == null ? "" : String(current);
    const options = [
      { value: "", label: language("options.autoGpu") },
      ...state.gpus.map((gpu) => ({
        value: String(gpu.index),
        label: `${gpu.index} \xB7 ${gpu.name}`
      }))
    ];
    if (value && !options.some((option) => option.value === value)) {
      options.push({ value, label: language("options.unavailableGpu", { index: value }) });
    }
    return { options, value };
  }
  const gpuValue = (event) => event.value === "" ? null : Number(event.value);
  async function refreshLists() {
    const token = ++state.loadToken;
    state.loading = true;
    rt.refresh();
    const rpc = (method, input, fallback2) => typeof rt.rpc === "function" ? rt.rpc(method, input).catch(() => fallback2) : Promise.resolve(fallback2);
    try {
      const [voiceResult, gpuResult] = await Promise.all([
        rpc("listLibraVoices", {}, { presets: [] }),
        rpc("listGpus", {}, { gpus: [] })
      ]);
      if (token !== state.loadToken) return;
      state.voices = voiceResult && voiceResult.presets || [];
      state.gpus = gpuResult && gpuResult.gpus || [];
    } finally {
      if (token === state.loadToken) {
        state.loading = false;
        rt.refresh();
      }
    }
  }
  task.spawn(refreshLists);
  async function playSample() {
    if (state.playingSample) return;
    state.playingSample = true;
    rt.refresh();
    try {
      const result = await rt.rpc("synthesizeReply", { content: t().libraSampleText }, { timeout: 120 });
      const bytes = await base64ToBytes(result.audioData);
      await S.Audio.PlayBytesAsync(bytes, result.mediaType || "audio/wav", {
        volume: Math.max(0, Math.min(1, (t().volume ?? 100) / 100))
      });
    } catch (error) {
      rt.toastError(language("errors.tts", { error: errorMessage(error) }));
    } finally {
      state.playingSample = false;
      rt.refresh();
    }
  }
  async function toggleMicTest() {
    if (state.micActive) {
      stopMicTest();
      return;
    }
    state.micError = "";
    try {
      const handle = await S.Audio.StartCaptureAsync({ format: "wav", sampleRate: 16e3, channels: 1, maxSeconds: 600 });
      if (!handle) throw new Error(language("errors.microphoneUnavailable"));
      state.micCapture = handle;
      state.micActive = true;
      try {
        handle.Level.Connect((level) => {
          if (!state.micActive) return;
          const value = typeof level === "number" ? level : Array.isArray(level) ? Number(level[0]) || 0 : 0;
          state.micLevel = value;
          const now = Date.now();
          if (now - state.micLevelAt >= 80) {
            state.micLevelAt = now;
            rt.refresh();
          }
        });
      } catch {
      }
      rt.refresh();
    } catch (error) {
      state.micError = errorMessage(error);
      rt.refresh();
    }
  }
  function stopMicTest() {
    state.micActive = false;
    state.micLevel = 0;
    const capture = state.micCapture;
    state.micCapture = null;
    try {
      if (capture) capture.Cancel();
    } catch {
    }
    rt.refresh();
  }
  function dispose() {
    modelInstalls.dispose();
    stopMicTest();
  }
  function render(view) {
    const micWidth = Math.max(0, Math.min(100, Math.round(state.micLevel * 400)));
    const editorsKey = Array.from(fields.values()).map((field) => field.editor.Version()).join(",");
    return view.Memo("voice-settings", `${rt.sig.Version()}|${rt.i18n.locale()}|${editorsKey}|${state.loading}|${state.playingSample}|${state.micActive}|${micWidth}|${state.micError}|${modelInstalls.key()}|${state.voices.length}|${state.gpus.length}`, () => {
      const current = settings();
      const stt = s();
      const tts = t();
      const row = (id, title, description, control) => ui.settingsRow({ key: `row-${id}`, id, title, ...description ? { description } : {} }, control);
      const textRow = (id, title, description, control) => ui.col({ key: `row-${id}`, w: "full", py: 20, gap: 8 }, [
        ui.col({ key: `heading-${id}`, w: "full", gap: 4 }, [
          ui.text(title, { key: `title-${id}`, size: 13, weight: 530, lineHeight: 16, tracking: -0.04, color: "text-base", wrap: true }),
          ui.text(description, { key: `description-${id}`, size: 13, weight: 440, lineHeight: 18, tracking: -0.04, color: "text-weak", wrap: true })
        ]),
        control
      ]);
      const rowsEnabled = [
        row(
          "enabled",
          language("settings.enabled.title"),
          language("settings.enabled.description"),
          ui.switch({
            key: "switch-enabled",
            checked: current.enabled,
            label: language("settings.enabled.title"),
            onChange: (event) => void rt.patch({ enabled: !!event.checked })
          })
        )
      ];
      const nemotronGpu = gpuOptions(stt.nemotronGpu);
      const libraGpu = gpuOptions(tts.libraGpu);
      const voiceOptions = optionListWithFallback(
        LIBRA_VOICES.map((voice) => ({ value: voice, label: voice.charAt(0).toUpperCase() + voice.slice(1) })),
        tts.voice
      );
      const rowsStt = [
        modelInstalls.render("nemotron"),
        ...state.gpus.length > 1 ? [
          row(
            "stt-gpu",
            language("settings.nemotronGpu.title"),
            language("settings.nemotronGpu.description"),
            settingsSelect({
              key: "stt-gpu-select",
              options: nemotronGpu.options,
              value: nemotronGpu.value,
              onChange: (event) => patchStt({ nemotronGpu: gpuValue(event) }),
              label: language("settings.nemotronGpu.title"),
              w: 280
            })
          )
        ] : [],
        row(
          "stt-language",
          language("settings.sttLanguage.title"),
          language("settings.sttLanguage.description"),
          settingsSelect({
            key: "stt-language-select",
            options: NEMOTRON_LANGUAGE_OPTIONS.map((option) => ({
              ...option,
              label: option.value === "auto" ? language("options.auto") : option.label
            })),
            value: stt.nemotronLanguage,
            onChange: (event) => patchStt({ nemotronLanguage: event.value }),
            label: language("settings.sttLanguage.title"),
            w: 280
          })
        ),
        row(
          "dictation-sounds",
          language("settings.sounds.title"),
          language("settings.sounds.description"),
          ui.switch({
            key: "dictation-sounds-switch",
            checked: current.dictationSounds,
            label: language("settings.sounds.enable"),
            onChange: (event) => void rt.patch({ dictationSounds: !!event.checked })
          })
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
                clip: 4
              },
              [
                ui.box({
                  key: "mic-meter-fill",
                  w: `${Math.max(0, Math.min(100, micWidth))}%`,
                  h: 8,
                  fill: state.micActive ? "accent" : "text-weaker"
                })
              ]
            ),
            ui.button({
              key: "mic-test-button",
              text: language(state.micActive ? "settings.stopTest" : "settings.testMicrophone"),
              onPress: () => void toggleMicTest()
            })
          ])
        )
      ];
      if (state.micError) {
        rowsStt.push(row("stt-mic-error", "", state.micError));
      }
      const styleOptions = LIBRA_STYLE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.value ? language(`styles.${option.value}`) : language("styles.natural")
      }));
      const rowsTts = [
        modelInstalls.render("libra"),
        ...state.gpus.length > 1 ? [
          row(
            "tts-gpu",
            language("settings.libraGpu.title"),
            language("settings.libraGpu.description"),
            settingsSelect({
              key: "tts-gpu-select",
              options: libraGpu.options,
              value: libraGpu.value,
              onChange: (event) => patchTts({ libraGpu: gpuValue(event) }),
              label: language("settings.libraGpu.title"),
              w: 280
            })
          )
        ] : [],
        row(
          "tts-voice",
          language("settings.voice.title"),
          language("settings.voice.description"),
          settingsSelect({
            key: "tts-voice-select",
            options: voiceOptions,
            value: tts.voice,
            onChange: (event) => patchTts({ voice: event.value }),
            label: language("settings.voice.label"),
            w: 220
          })
        ),
        row(
          "tts-style",
          language("settings.style.title"),
          language("settings.style.description"),
          settingsSelect({
            key: "tts-style-select",
            options: styleOptions,
            value: tts.libraStyle,
            onChange: (event) => patchTts({ libraStyle: event.value, ...event.value ? {} : { libraPace: "" } }),
            label: language("settings.style.label"),
            w: 280
          })
        ),
        row(
          "tts-language-libra",
          language("settings.ttsLanguage.title"),
          language("settings.ttsLanguage.description"),
          settingsSelect({
            key: "tts-language-select",
            options: LIBRA_LANGUAGES.map((value) => ({
              value,
              label: ttsLanguageLabel(value)
            })),
            value: tts.libraLanguage,
            onChange: (event) => patchTts({ libraLanguage: event.value }),
            label: language("settings.ttsLanguage.label"),
            w: 220
          })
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
              { value: "fast", label: language("options.fast") }
            ],
            value: tts.libraPace,
            onChange: (event) => patchTts({ libraPace: event.value }),
            disabled: !tts.libraStyle,
            label: language("settings.pace.label"),
            w: 220
          })
        ),
        textRow(
          "tts-seed",
          language("settings.seed.title"),
          language("settings.seed.description"),
          fieldNode("libraSeed", String(tts.libraSeed), { label: language("settings.seed.label"), mono: true })
        ),
        row(
          "tts-temperature-libra",
          language("settings.temperature.title"),
          language("settings.temperature.description"),
          settingsSelect({
            key: "tts-temperature-select",
            options: optionListWithFallback(
              Array.from({ length: 40 }, (_, index) => {
                const value = String((index + 1) / 20);
                return { value, label: value };
              }),
              String(tts.libraTemperature)
            ),
            value: String(tts.libraTemperature),
            onChange: (event) => patchTts({ libraTemperature: Number(event.value) }),
            label: language("settings.temperature.label"),
            w: 220
          })
        ),
        row(
          "tts-gap",
          language("settings.gap.title"),
          language("settings.gap.description"),
          settingsSelect({
            key: "tts-gap-select",
            options: optionListWithFallback(
              Array.from({ length: 101 }, (_, index) => {
                const value = String(index / 10);
                return { value, label: language("options.seconds", { value }) };
              }),
              String(tts.libraGap)
            ),
            value: String(tts.libraGap),
            onChange: (event) => patchTts({ libraGap: Number(event.value) }),
            label: language("settings.gap.label"),
            w: 220
          })
        ),
        textRow(
          "tts-sample-text",
          language("settings.sample.title"),
          language("settings.sample.description"),
          fieldNode("libraSampleText", tts.libraSampleText, { label: language("settings.sample.label") })
        ),
        row(
          "tts-volume",
          language("settings.volume.title"),
          language("settings.volume.description"),
          settingsSelect({
            key: "tts-volume-select",
            options: optionListWithFallback(
              Array.from({ length: 21 }, (_, index) => ({ value: String(index * 5), label: `${index * 5}%` })),
              String(tts.volume)
            ),
            value: String(tts.volume),
            onChange: (event) => patchTts({ volume: Number(event.value) }),
            label: language("settings.volume.label"),
            w: 160
          })
        ),
        row(
          "tts-autospeak",
          language("settings.autoRead.title"),
          language("settings.autoRead.description"),
          ui.switch({
            key: "switch-autospeak",
            checked: tts.autoSpeak,
            label: language("settings.autoRead.title"),
            onChange: (event) => patchTts({ autoSpeak: !!event.checked })
          })
        ),
        row(
          "tts-test",
          language("settings.test.title"),
          language("settings.test.description"),
          ui.button({
            key: "tts-play-sample",
            text: language("settings.test.button"),
            loading: !!state.playingSample,
            onPress: () => void playSample()
          })
        )
      ];
      const remoteNotice = isRemoteSession(S) ? ui.text(language("settings.remoteNotice"), { key: "remote-notice", size: 13, weight: 440, lineHeight: 18, tracking: -0.04, color: "text-weak", wrap: true }) : null;
      return ui.box(
        { key: "voice-settings-root", w: "full", h: "full", scrollY: true, pad: 24, align: "center" },
        [
          ui.col({ key: "voice-settings-col", w: "full", gap: 18 }, [
            ...remoteNotice ? [remoteNotice] : [],
            ui.settingsList({ key: "list-enabled", title: language("settings.pluginSection") }, rowsEnabled),
            ui.settingsList({ key: "list-stt", title: language("settings.nemotronSection") }, rowsStt),
            ui.settingsList({ key: "list-tts", title: language("settings.libraSection") }, rowsTts)
          ])
        ]
      );
    });
  }
  return { render, dispose };
}

// src/ui/entry.ts
module.exports = plugin.defineWindow((ctx) => {
  const S = ctx.services;
  const rt = createRuntime(ctx);
  const dictate = createDictationController(rt);
  const player = createPlayer(rt);
  const readings = createReadings(rt, player);
  const settingsPage = createSettingsPage(ctx, rt);
  installDictationEnter(rt, dictate);
  rt.hold = (held) => {
    readings.hold(held);
    player.hold(held);
  };
  rt.afterSettings = (previous, next) => {
    dictate.syncSettings();
    if (!next.enabled) {
      readings.autoCancel();
      readings.clear();
      player.stop();
      return;
    }
    if (!previous.tts.autoSpeak && next.tts.autoSpeak) return;
    if (!next.tts.autoSpeak) {
      readings.autoCancel();
      readings.cancelWhere((entry) => entry.automatic);
    }
  };
  task.spawn(() => rt.loadSettings());
  installComposerControls(rt, dictate, {
    player,
    readings,
    readLast: () => {
      void readLast();
    },
    canReadLast: () => !isRemoteSession(S) && !!S.Sessions.Routed()?.id
  });
  const connections = [];
  const listen = (signal, callback) => {
    try {
      if (signal && typeof signal.Connect === "function") connections.push(signal.Connect(callback));
    } catch {
    }
  };
  listen(S.Composer.TextChanged, () => rt.refresh());
  listen(S.Composer.FocusChanged, () => rt.refresh());
  listen(S.Composer.PickerChanged, () => rt.refresh());
  listen(S.Tabs.Changed, () => rt.refresh());
  listen(S.Sessions.RoutedChanged, () => rt.refresh());
  listen(S.Sessions.Changed, () => rt.refresh());
  const t = (key, values) => rt.i18n.t(key, values);
  const lateDispose = [];
  rt.disposeLocale = () => {
    rt.disposeLocale();
    settingsPage.dispose();
    for (const dispose of lateDispose.splice(0)) {
      try {
        dispose();
      } catch {
      }
    }
  };
  async function toggleAutoSpeak() {
    if (!rt.settings.enabled) return;
    const current = rt.settings;
    const autoSpeak = !current.tts.autoSpeak;
    await rt.patch({ tts: { ...current.tts, autoSpeak } });
    if (rt.settings.tts.autoSpeak === autoSpeak) {
      try {
        S.Toast.Success(t(autoSpeak ? "reading.autoSpeakOn" : "reading.autoSpeakOff"));
      } catch {
      }
    }
  }
  ctx.AddCommand({
    id: "dictate",
    get title() {
      return t("command.dictate");
    },
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled && !isRemoteSession(S),
    run: () => {
      void dictate.toggle(false);
    }
  });
  ctx.AddCommand({
    id: "dictate-and-send",
    get title() {
      return t("command.dictate-and-send");
    },
    group: "Voice",
    section: "prompt",
    bind: "mod+shift+u",
    editable: true,
    enabled: () => {
      if (!rt.settings.enabled || isRemoteSession(S)) return false;
      const routed = S.Sessions.Routed();
      if (routed && routed.id) return true;
      return S.Tabs.List().some((tab) => tab.active && tab.kind === "draft");
    },
    run: () => {
      void dictate.toggle(true);
    }
  });
  ctx.AddCommand({
    id: "pause-resume",
    get title() {
      return t("command.pause-resume");
    },
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => player.togglePause()
  });
  ctx.AddCommand({
    id: "toggle-autospeak",
    get title() {
      return t("command.toggle-autospeak");
    },
    group: "Voice",
    section: "prompt",
    bind: rt.settings.tts.autoSpeakShortcut || "ctrl+alt+w",
    editable: true,
    enabled: () => rt.settings.enabled && !isRemoteSession(S),
    run: () => {
      void toggleAutoSpeak();
    }
  });
  function sessionInfo(sessionId) {
    const routed = S.Sessions.Routed();
    if (routed && routed.id === sessionId) {
      const serverID2 = routed.serverId || "local";
      return { serverID: serverID2, key: `${serverID2}|${routed.id}`, id: routed.id, directory: routed.directory };
    }
    const tab = S.Tabs.List().find((item) => item.sessionId === sessionId);
    const serverID = tab && tab.server || "local";
    return { serverID, key: `${serverID}|${sessionId}`, id: sessionId, directory: tab && tab.directory };
  }
  function readingMatches(sessionKey, messageId) {
    return (entry) => matchesReadingTurn(entry, sessionKey, messageId);
  }
  function timelineText(sessionId, messageId) {
    try {
      const turns = S.Timeline.Turns(sessionId) || [];
      for (const turn of turns) {
        if (turn.messageId === messageId && turn.role === "assistant" && typeof turn.text === "string" && turn.text.trim()) {
          return turn.text;
        }
      }
    } catch {
    }
    return void 0;
  }
  function toggleMessageReading(sessionId, messageId, text) {
    if (!rt.settings.enabled) return;
    const info = sessionInfo(sessionId);
    if (!info) return;
    if (isServerRemote(S, info.serverID)) return;
    const matches = readingMatches(info.key, messageId);
    const active = readings.state.active;
    if (active && matches(active) || readings.state.waiting.some(matches)) {
      readings.cancelWhere(matches);
      return;
    }
    try {
      const entry = {
        id: `${info.key}|${messageId}|full`,
        source: { sessionKey: info.key, messageID: messageId },
        automatic: false
      };
      const plain = typeof text === "string" ? text.trim() : "";
      const fromTimeline = plain ? void 0 : timelineText(sessionId, messageId);
      if (plain) entry.text = text;
      else if (fromTimeline) entry.text = fromTimeline;
      else {
        entry.load = async () => {
          const found = await rt.rpc("assistantText", { threadID: sessionId, segmentID: `${messageId}:text:0` }, { timeout: 30, server: info.serverID });
          if (!found || !found.content) throw new Error(t("errors.replyUnavailable"));
          return found.content;
        };
      }
      readings.enqueue(entry);
    } catch (error) {
      rt.toastError(errorMessage(error));
    }
  }
  async function readLast() {
    if (!rt.settings.enabled) return;
    if (isRemoteSession(S)) return;
    const routed = S.Sessions.Routed();
    if (!routed || !routed.id) return;
    try {
      const found = await rt.rpc("latestAssistantReply", { threadID: routed.id }, { timeout: 30, server: routed.serverId || "local" });
      if (!rt.settings.enabled) return;
      const serverID = routed.serverId || "local";
      const key = `${serverID}|${routed.id}`;
      readings.enqueue({
        id: `${key}|${found.replyID}|full`,
        source: { sessionKey: key, messageID: found.replyID },
        automatic: false,
        text: found.replyText
      });
    } catch {
      try {
        S.Toast.Error(t("messages.noReply"));
      } catch {
      }
    }
  }
  installReadingShortcut(rt, player, readings, () => {
    void readLast();
  });
  ctx.AddSlot({
    id: "auto-read-header",
    at: "session.header",
    order: 20,
    render(view) {
      return view.Memo("voice-header", `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}`, () => {
        if (!rt.settings.enabled) return null;
        const on = rt.settings.tts.autoSpeak;
        const remote = isRemoteSession(S);
        const label = remote ? t("errors.remoteSession") : t(on ? "reading.disableAuto" : "reading.enableAuto");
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
            void toggleAutoSpeak();
          }
        }, S.Commands.Keybind(`${ctx.id}.toggle-autospeak`) ?? rt.settings.tts.autoSpeakShortcut, () => rt.refresh());
      });
    }
  });
  ctx.AddSlot({
    id: "message-read",
    at: "session.message.footer",
    order: 10,
    render(view, props) {
      const messageId = props && props.messageId;
      const sessionId = props && props.sessionId;
      if (!messageId || !sessionId) return null;
      return view.Memo(`voice-message-${messageId}`, `${rt.sig.Version()}|${rt.settings.enabled}|${rt.i18n.locale()}`, () => {
        if (!rt.settings.enabled) return null;
        const info = sessionInfo(sessionId);
        if (!info) return null;
        if (isServerRemote(S, info.serverID)) return null;
        const matches = readingMatches(info.key, messageId);
        const active = readings.state.active;
        const playing = !!(active && matches(active));
        const queued = readings.state.waiting.some(matches);
        const loading = playing && player.state.phase !== "speaking" && player.state.phase !== "paused";
        const label = t(playing ? loading ? "reading.cancelPreparing" : "reading.stop" : queued ? "reading.queued" : "reading.thisReply");
        const icon = playing ? loading ? "queued" : "stop" : queued ? "queued" : "speaker";
        return ui.row({ key: "voice-message-row", align: "center", justify: "start" }, [
          ui.iconButton({
            key: "voice-message-button",
            icon,
            label,
            help: label,
            pressed: playing || queued,
            variant: "ghost-muted",
            size: "small",
            onPress: () => toggleMessageReading(sessionId, messageId)
          })
        ]);
      });
    }
  });
  ctx.AddMenuItem({
    menu: "session.message",
    id: "read-aloud",
    get title() {
      return t("reading.thisReply");
    },
    order: 60,
    icon: "speaker",
    when: (_id, context) => rt.settings.enabled && !!context && context.role === "assistant" && !!context.text && !!context.text.trim(),
    enabled: (_id, context) => rt.settings.enabled && !!context && !!context.text && !!context.text.trim(),
    run: (_id, context) => {
      if (!context) return;
      const sessionId = context.sessionId || S.Sessions.Routed() && S.Sessions.Routed().id || "";
      if (!sessionId) return;
      toggleMessageReading(sessionId, context.messageId || _id, context.text);
    }
  });
  const settingsSpec = {
    id: "voice",
    get title() {
      return t("settings.title");
    },
    get description() {
      return t("settings.description");
    },
    icon: "wave-audio",
    render: (view) => settingsPage.render(view)
  };
  let settingsContribution;
  const withdrawSettingsPage = () => {
    try {
      settingsContribution?.();
    } catch {
    }
    settingsContribution = void 0;
  };
  const registerSettingsPage = () => {
    withdrawSettingsPage();
    try {
      settingsContribution = ctx.AddSettingsPage(settingsSpec);
    } catch {
      settingsContribution = void 0;
    }
  };
  registerSettingsPage();
  const I18nService = resolveI18n(ctx, S);
  let lastTag = localeTag(hostLocale(I18nService));
  try {
    if (typeof I18nService?.Changed?.Connect === "function") {
      const connection = I18nService.Changed.Connect(() => {
        const tag = localeTag(hostLocale(I18nService));
        if (tag === lastTag) return;
        lastTag = tag;
        registerSettingsPage();
      });
      lateDispose.push(() => {
        try {
          connection?.Disconnect();
        } catch {
        }
      });
    }
  } catch {
  }
  lateDispose.push(withdrawSettingsPage);
  if (ctx.Disposing && typeof ctx.Disposing.Connect === "function") {
    ctx.Disposing.Connect(() => {
      for (const connection of connections) {
        try {
          connection.Disconnect();
        } catch {
        }
      }
      connections.length = 0;
      try {
        settingsPage.dispose();
      } catch {
      }
      try {
        readings.dispose();
      } catch {
      }
      try {
        dictate.dispose();
      } catch {
      }
      try {
        player.dispose();
      } catch {
      }
    });
  }
});
