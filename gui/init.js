"use strict";
var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/settings.ts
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
var DEFAULT_SETTINGS = {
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
    nemotronLanguage: "auto"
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
    libraSampleText: "Ol\xE1! A leitura em voz alta est\xE1 funcionando.",
    libraGpu: null
  }
};
function normalizeSettings(value) {
  const fallback = () => ({ ...DEFAULT_SETTINGS, stt: { ...DEFAULT_SETTINGS.stt }, tts: { ...DEFAULT_SETTINGS.tts } });
  if (!value || typeof value !== "object") return fallback();
  const raw = value;
  const stt = raw.stt ?? {};
  const tts = raw.tts ?? {};
  const pick = (field, def) => stt[field] ?? def;
  const numeric = (value2, minimum, maximum, fallback2) => typeof value2 === "number" && Number.isFinite(value2) && value2 >= minimum && value2 <= maximum ? value2 : fallback2;
  const gpu = (value2) => typeof value2 === "number" && Number.isInteger(value2) && value2 >= 0 ? value2 : null;
  const libraStyle = LIBRA_STYLES.includes(tts.libraStyle) ? tts.libraStyle : DEFAULT_SETTINGS.tts.libraStyle;
  const libraPace = libraStyle === "" ? "" : tts.libraPace === "" || tts.libraPace === "slow" || tts.libraPace === "fast" ? tts.libraPace : DEFAULT_SETTINGS.tts.libraPace;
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
      nemotronLanguage: NEMOTRON_LANGUAGE_OPTIONS.some((option) => option.value === stt.nemotronLanguage) ? stt.nemotronLanguage : DEFAULT_SETTINGS.stt.nemotronLanguage
    },
    tts: {
      engine: "libra",
      voice: LIBRA_VOICES.includes(tts.voice) ? tts.voice : DEFAULT_SETTINGS.tts.voice,
      rate: tts.rate ?? DEFAULT_SETTINGS.tts.rate,
      volume: numeric(tts.volume, 0, 100, DEFAULT_SETTINGS.tts.volume),
      autoSpeak: tts.autoSpeak ?? DEFAULT_SETTINGS.tts.autoSpeak,
      // Migrate the former default: Ctrl+Alt+A now reads the last response.
      autoSpeakShortcut: typeof tts.autoSpeakShortcut === "string" && tts.autoSpeakShortcut !== "ctrl+alt+a" && /^(?:none|(?:(?:ctrl|mod|alt|shift)\+)+[a-z0-9])$/.test(tts.autoSpeakShortcut) ? tts.autoSpeakShortcut : DEFAULT_SETTINGS.tts.autoSpeakShortcut,
      libraStyle,
      libraLanguage: LIBRA_LANGUAGES.includes(tts.libraLanguage) ? tts.libraLanguage : DEFAULT_SETTINGS.tts.libraLanguage,
      libraPace,
      libraSeed: Number.isInteger(tts.libraSeed) ? numeric(tts.libraSeed, 0, 2147483647, 0) : 0,
      libraTemperature: numeric(tts.libraTemperature, 0.05, 2, 0.5),
      libraGap: numeric(tts.libraGap, 0, 10, 0.3),
      libraSampleText: typeof tts.libraSampleText === "string" ? tts.libraSampleText.slice(0, 2e3) : DEFAULT_SETTINGS.tts.libraSampleText,
      libraGpu: gpu(tts.libraGpu)
    }
  };
}

// src/gui-ps/core.ts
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
async function bytesToBase64(bytes, signal) {
  signal?.throwIfAborted();
  const blocks = [];
  const chunk = 3072;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    await task.wait();
    signal?.throwIfAborted();
    const binary = String.fromCharCode.apply(null, Array.from(bytes.subarray(offset, offset + chunk)));
    blocks.push(btoa(binary));
  }
  return blocks.join("");
}
function errorMessage(error) {
  if (!error) return "Erro desconhecido";
  if (typeof error === "string") return error;
  const value = error;
  if (typeof value.message === "string" && value.message) return value.message;
  if (value.data && typeof value.data.message === "string") return value.data.message;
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
  let saveChain = Promise.resolve();
  const rt = {
    ctx,
    S,
    sig,
    settings: defaults(),
    refresh() {
      try {
        sig.Fire();
        rt.refreshComposer?.();
      } catch {
      }
    },
    async rpc(method, input, opts) {
      const response = await S.Server.RpcAsync("opencode-to-speech.rpc", method, input ?? {}, opts || void 0);
      if (!response || !response.ok) {
        const detail = response ? response.error || response.text || response.json : "sem resposta";
        throw new Error(typeof detail === "string" ? detail : errorMessage(detail));
      }
      return response.json ? response.json.output : void 0;
    },
    async loadSettings() {
      try {
        const loaded = await rt.rpc("getSettings");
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
          await rt.rpc("setSettings", normalized);
          return true;
        } catch (error) {
          if (rt.settings === normalized) {
            rt.settings = previous;
            rt.refresh();
          }
          rt.toastError(`Could not save voice settings: ${errorMessage(error)}`);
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
    }
  };
  return rt;
}

// src/stt/contracts.ts
function dictationTransport(provider) {
  return provider === "nemotron" ? "streaming" : "recorded-audio";
}

// src/gui/recording-level.ts
function recordingLevel(previous, raw) {
  const target = Math.min(1, Math.max(0, (raw - 0.01) * 14));
  return previous + (target - previous) * (target > previous ? 0.45 : 0.15);
}

// src/gui-ps/dictation/chat-text.ts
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

// src/gui-ps/dictation/delivery.ts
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
    if (!pending.submit) return;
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

// src/gui-ps/dictation/transports/recorded-audio.ts
function createRecordedAudio(rt) {
  const S = rt.S;
  const state = {
    phase: "idle",
    level: 0,
    startedAt: 0,
    progress: "",
    error: "",
    target: "",
    pending: null
  };
  let capture = null;
  let disposed = false;
  let lastLevelFire = 0;
  let ticker = 0;
  const lifetime = new AbortController();
  const delivery = createDelivery(rt);
  function target() {
    return chatTarget(S);
  }
  function resetIdle() {
    state.phase = "idle";
    state.level = 0;
    state.startedAt = 0;
    state.progress = "";
    state.error = "";
    state.target = "";
    state.pending = null;
    rt.hold(false);
    rt.refresh();
  }
  function fail(title) {
    state.error = title;
    state.phase = "error";
    state.progress = "";
    rt.toastError(title);
    rt.refresh();
  }
  function cancelCapture() {
    try {
      if (capture && typeof capture.Cancel === "function") capture.Cancel();
    } catch {
    }
    capture = null;
  }
  function tick() {
    const generation = ++ticker;
    task.spawn(async () => {
      while (!disposed && state.phase === "recording" && generation === ticker) {
        await task.wait(0.25);
        if (generation === ticker) rt.refresh();
      }
    });
  }
  async function start() {
    if (disposed || state.phase !== "idle") return;
    if (!rt.settings.enabled) return;
    const key = target();
    if (!key || !S.Composer.Active()) {
      rt.toastError("Campo de mensagem n\xE3o encontrado");
      return;
    }
    state.phase = "starting";
    state.target = key;
    state.error = "";
    state.pending = null;
    rt.hold(true);
    rt.refresh();
    let handle = null;
    try {
      handle = await S.Audio.StartCaptureAsync({ format: "wav", sampleRate: 16e3, channels: 1, maxSeconds: 600 });
    } catch (error) {
      state.phase = "idle";
      rt.hold(false);
      rt.toastError(`N\xE3o foi poss\xEDvel iniciar a grava\xE7\xE3o: ${errorMessage(error)}`);
      rt.refresh();
      return;
    }
    if (disposed) {
      try {
        if (handle) handle.Cancel();
      } catch {
      }
      return;
    }
    if (!handle) {
      state.phase = "idle";
      rt.hold(false);
      rt.toastError("N\xE3o foi poss\xEDvel acessar o microfone");
      rt.refresh();
      return;
    }
    capture = handle;
    try {
      handle.Level.Connect((level) => {
        if (state.phase !== "recording") return;
        const raw = typeof level === "number" ? level : Array.isArray(level) ? Number(level[0]) || 0 : 0;
        state.level = recordingLevel(state.level, raw);
        const now = Date.now();
        if (now - lastLevelFire >= 80) {
          lastLevelFire = now;
          rt.refresh();
        }
      });
    } catch {
    }
    state.phase = "recording";
    state.startedAt = Date.now();
    state.level = 0;
    if (target() === key) S.Composer.Focus();
    tick();
    rt.refresh();
    await task.wait();
    if (!disposed && target() === key) S.Composer.Focus();
  }
  async function deliver() {
    const pending = state.pending;
    if (!pending) return;
    if (pending.submit) {
      state.phase = "sending";
      state.progress = "Enviando\u2026";
      rt.refresh();
    }
    await delivery.deliver(pending);
    resetIdle();
  }
  async function transcribe() {
    const pending = state.pending;
    if (!pending) return;
    try {
      state.phase = "transcribing";
      state.error = "";
      if (pending.transcript) {
        state.progress = pending.submit ? "Enviando\u2026" : "Inserindo texto\u2026";
        rt.refresh();
        await deliver();
        return;
      }
      state.progress = "Transcrevendo\u2026";
      rt.refresh();
      const output = await rt.rpc("transcribe", { audioBase64: pending.audioBase64, format: "wav" }, { timeout: 180 });
      const text = String(output && output.text || "").trim();
      if (!text) throw new Error("Nenhuma fala reconhecida. Tente novamente ou descarte a grava\xE7\xE3o.");
      pending.transcript = text;
      await deliver();
    } catch (error) {
      if (disposed) return;
      const message = errorMessage(error);
      state.progress = "";
      state.error = message;
      state.phase = "error";
      rt.toastError(`O \xE1udio foi mantido: ${message}`);
      rt.refresh();
    }
  }
  async function finish(submit) {
    if (disposed) return;
    if (state.phase === "transcribing" || state.phase === "sending" || state.phase === "starting") return;
    if (state.phase === "recording") {
      const handle = capture;
      capture = null;
      state.phase = "transcribing";
      state.progress = "Transcrevendo\u2026";
      state.level = 0;
      rt.refresh();
      let bytes = null;
      try {
        bytes = await handle.StopAsync();
      } catch (error) {
        if (disposed) return;
        resetIdle();
        rt.toastError(`O microfone foi interrompido: ${errorMessage(error)}`);
        return;
      }
      if (disposed) return;
      if (!bytes || !bytes.length) {
        resetIdle();
        state.error = "Grava\xE7\xE3o vazia";
        rt.toastError("Grava\xE7\xE3o vazia");
        rt.refresh();
        return;
      }
      let audioBase64;
      try {
        audioBase64 = await bytesToBase64(bytes, lifetime.signal);
      } catch (error) {
        if (disposed) return;
        resetIdle();
        rt.toastError(`N\xE3o foi poss\xEDvel preparar a grava\xE7\xE3o: ${errorMessage(error)}`);
        return;
      }
      if (disposed) return;
      state.pending = {
        audioBase64,
        target: state.target,
        submit,
        transcript: void 0,
        inserted: false
      };
      await transcribe();
      return;
    }
    if (state.phase === "error" && state.pending?.transcript) {
      state.phase = "transcribing";
      state.progress = "Enviando\u2026";
      rt.refresh();
      void transcribe();
      return;
    }
    if (state.phase === "error" && state.pending) {
      state.pending.submit = submit;
      await transcribe();
    }
  }
  async function toggle(submit = false) {
    if (disposed) return;
    if (state.phase === "idle") {
      await start();
      return;
    }
    if (state.phase === "recording") {
      await finish(submit);
      return;
    }
    if (state.phase === "error" && state.pending) {
      await finish(state.pending.submit || submit);
    }
  }
  function discard() {
    if (disposed) return;
    if (state.phase === "recording") {
      ticker++;
      cancelCapture();
      resetIdle();
      return;
    }
    if (state.pending && state.phase === "error") {
      if (!state.pending.inserted) resetIdle();
      else resetIdle();
    }
  }
  async function retry() {
    if (state.phase === "error" && state.pending) {
      await transcribe();
    }
  }
  function dispose() {
    disposed = true;
    lifetime.abort();
    ticker++;
    cancelCapture();
    rt.hold(false);
  }
  return {
    state,
    target,
    active: () => state.phase !== "idle",
    recording: () => state.phase === "recording",
    toggle,
    finish,
    discard,
    retry,
    sendTranscript: delivery.sendTranscript,
    dispose
  };
}

// src/gui-ps/dictation/transports/streaming.ts
function createStreaming(rt, regular, adapter) {
  const S = rt.S;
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
  let inboxShapeLogged = false;
  const nativeSendSessions = /* @__PURE__ */ new Set();
  let sentConnection = null;
  let createdConnection = null;
  let endCapture = null;
  let streaming = false;
  const engine = adapter.createSession(rt, trace);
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
  function trace(message) {
    void rt.rpc("debugLog", { message: `live-dictation ${message}` }).catch(() => {
    });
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
        trace("composer cleared after a send; ending dictation without resend");
        nativeSendPending = true;
        stopping = true;
        submit = false;
        process?.Write("stop\n");
        return false;
      }
      trace(`chat text changed submit=${submit} stopping=${stopping}`);
      failure = "O texto do chat foi editado durante o ditado. A transcri\xE7\xE3o foi mantida na pr\xE9via.";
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
    let lastPunctuation = "";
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
          if (event.event === "stop-forwarded") trace("stop forwarded to capture");
          if (persistent && event.event === "ready") {
            trace("capture closed; worker ready");
            finishCapture({ code: 0 });
          }
          if (event.event === "started") {
            microphoneReady = true;
            status = `Microfone ativo \u2014 ${adapter.label}`;
            trace("microphone active");
            refresh();
          }
          if (event.event === "loading") {
            status = `Carregando ${adapter.label}`;
            refresh();
          }
          if (event.event === "error") {
            failure = event.message || "Falha no capturador";
            if (persistent) finishCapture({ code: 1, error: failure });
          }
          if (event.event === "transcript") {
            const decoded = adapter.transcriptText(event);
            const stable = decoded.confirmed;
            if (confirmed && stable !== confirmed && !stable.startsWith(`${confirmed} `)) {
              failure = "O reconhecedor alterou um trecho j\xE1 confirmado";
              submit = false;
              current.Write("stop\n");
              return;
            }
            confirmed = stable;
            const hypothesis = decoded.text;
            finalSeen ||= event.final === true;
            if (event.final) trace("final transcript received");
            if (hypothesis) {
              text = hypothesis;
              const updated = !nativeSendPending && render();
              const count = (value) => [".", ",", "?"].map((mark) => value.split(mark).length - 1).join(",");
              const punctuation = `received=${count(hypothesis)} chat=${count(String(S.Composer.Text() || ""))} updated=${updated}`;
              if (punctuation !== lastPunctuation) {
                lastPunctuation = punctuation;
                trace(`punctuation ${punctuation}`);
              }
            }
            if (event.final && !hypothesis) {
              failure = "Nenhuma fala reconhecida. O texto parcial foi mantido.";
              submit = false;
            }
            status = event.final ? "Transcri\xE7\xE3o pronta" : `Ditado cont\xEDnuo \u2014 ${adapter.label}`;
            refresh();
          }
        } catch {
          diagnostics = (diagnostics + String(line)).slice(-1200);
        }
      };
      if (persistent) engine.output = receive;
      else connection = current.Output.Connect(receive);
      if (persistent) current.Write("start\n");
      if (persistent && typeof task !== "undefined") void (async () => {
        await task.wait(10);
        if (disposed || gen !== generation || microphoneReady) return;
        failure = "O microfone n\xE3o confirmou o in\xEDcio. O rascunho foi mantido; tente novamente.";
        finishCapture({ code: 1, error: failure });
        current.Kill();
      })();
      const exit = await completed;
      if (disposed || gen !== generation) return;
      stopping = true;
      if (!persistent && !finalSeen || exit.code !== 0) throw new Error(failure || exit.error || `A captura terminou sem a transcri\xE7\xE3o final (sa\xEDda ${exit.code ?? "desconhecida"}, ${received} eventos). ${diagnostics}`);
      if (failure) throw new Error(failure);
      if (nativeSendPending) {
        text = "";
        destination = "";
        return;
      }
      if (submit) {
        if (!text) throw new Error("Nenhuma fala reconhecida para enviar. O rascunho foi mantido.");
        if (target() !== destination) throw new Error("Volte \xE0 conversa original para enviar o ditado");
        trace("sending final transcript");
        await delivery.sendTranscript(text, destination);
        trace("delivery completed");
      } else if (target() !== destination) throw new Error("Volte \xE0 conversa original para recuperar a transcri\xE7\xE3o");
      status = submit ? "Ditado enviado" : "Transcri\xE7\xE3o pronta \u2014 envie ou finalize sem enviar";
      if (submit) {
        text = "";
        destination = "";
      }
    } catch (error) {
      if (disposed || gen !== generation) return;
      status = "Falha \u2014 texto parcial mantido";
      failure = errorMessage(error);
      rt.toastError(failure);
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
        rt.toastError("Volte \xE0 conversa original para enviar o ditado");
        return;
      }
      if (send) {
        delivering = true;
        refresh();
        try {
          trace("sending retained final transcript");
          await delivery.sendTranscript(text, destination);
          text = "";
          destination = "";
        } catch (error) {
          rt.toastError(errorMessage(error));
        } finally {
          delivering = false;
          refresh();
        }
      } else {
        text = "";
        destination = "";
        refresh();
      }
      return;
    }
    submit ||= send;
    trace(`stop requested submit=${submit} stopping=${stopping}`);
    if (stopping) return;
    stopping = true;
    status = "Finalizando ditado";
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
    if (!rt.settings.enabled || regular.active() || !target() || !S.Composer.Active()) return;
    if (text) {
      rt.toastError("A grava\xE7\xE3o anterior foi mantida. Copie a pr\xE9via ou descarte antes de iniciar outra.");
      return;
    }
    if (rt.settings.stt.provider !== adapter.provider) {
      rt.toastError(`Selecione ${adapter.label} para usar o ditado cont\xEDnuo local`);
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
    status = "Preparando captura cont\xEDnua \u2014 autorize o microfone se solicitado";
    rt.hold(true);
    refresh();
    void run();
  }
  function discard() {
    if (streaming && active && engine.resident && microphoneReady) {
      releaseCapture();
      chat.restore();
      return;
    }
    generation++;
    process?.Kill();
    process = null;
    engine.cancel();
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
    title: `Ditado ao vivo (${adapter.label})`,
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled && !regular.active(),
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
  try {
    createdConnection = S.Server.OnEvent("session.created", { server: "*" }).Connect(rememberCreated);
  } catch (error) {
    trace(`draft tracking subscription failed ${errorMessage(error)}`);
  }
  try {
    sentConnection = S.Server.OnEvent("session.inbox.enqueued", { server: "*" }).Connect((event) => {
      if (disposed || !active || submit || delivering || !event?.data) return;
      const reject = (reason) => trace(`inbox entry ignored ${reason}`);
      if (!inboxShapeLogged) {
        inboxShapeLogged = true;
        trace(`inbox signal type=${String(event.type)} created=${String(event.created)} typeof=${typeof event.created} serverId=${String(event.serverId ?? "")} keys=[${Object.keys(event).join(",")}] dataKeys=[${Object.keys(event.data || {}).join(",")}] startedAt=${startedAt}`);
      }
      if (event.type !== "session.inbox.enqueued") return reject("unrelated event type");
      const data = event.data;
      const item = data.item;
      if (item?.type !== "user") return reject("not a user message");
      const raw = Number(event.created);
      let stampMs = 0;
      if (Number.isFinite(raw) && raw > 0) {
        const nowMs = Date.now();
        if (Math.abs(raw - nowMs) <= 864e5) stampMs = raw;
        else if (Math.abs(raw * 1e3 - nowMs) <= 864e5) stampMs = Math.round(raw * 1e3);
      }
      if (stampMs > 0 && stampMs < startedAt) return reject(`older than this recording (${stampMs} before ${startedAt})`);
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
      if (!owned) return reject(`not this conversation (${owner} vs ${destination})`);
      const normalize = (value) => String(value || "").trim().replace(/\s+/g, " ");
      const sentText = normalize(item.payload?.text);
      const renderedText = normalize(chat.rendered);
      if (!renderedText || sentText !== renderedText && !sentText.startsWith(renderedText) && !renderedText.startsWith(sentText)) {
        return reject("text does not match the draft");
      }
      trace("native message accepted; ending dictation without resend");
      nativeSendPending = true;
      submit = false;
      if (engine.resident) releaseCapture();
      else {
        discard();
      }
    });
  } catch (error) {
    trace(`inbox subscription failed ${errorMessage(error)}; never inferring success from an empty draft`);
  }
  if (rt.settings.enabled && rt.settings.stt.provider === adapter.provider) void engine.prepare().catch(() => {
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

// src/stt/nemotron/session.ts
function createNemotronSession(rt, trace) {
  let resident = null, warm = null, retiring = null;
  let connection = null, output = null;
  let idleReady = null, idleFailed = null;
  let disposed = false, lifecycle = 0;
  let settingsKey = JSON.stringify(rt.settings.stt);
  const enabled = () => !disposed && rt.settings.enabled && rt.settings.stt.provider === "nemotron";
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
      const runtime = await rt.rpc("captureRuntime", { engine: "nemotron" }, { timeout: 90 });
      if (disposed || version !== lifecycle) throw new Error("Configura\xE7\xE3o do ditado alterada");
      if (!runtime.revision || runtime.revision === previous.runtime.revision) return previous;
      if (warm === prepared) {
        trace("worker revision changed; reloading before capture");
        const child = resident;
        connection?.Disconnect();
        resident = null;
        warm = null;
        if (child) await retire(child);
      }
    }
    if (disposed || version !== lifecycle) throw new Error("Configura\xE7\xE3o do ditado alterada");
    if (warm) return warm;
    let owned = null;
    const pending = (async () => {
      if (retiring) await retiring;
      const runtime = await rt.rpc("captureRuntime", { engine: "nemotron" }, { timeout: 90 });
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
          }
          reject(new Error("O processo residente do Nemotron encerrou"));
        });
      });
      await ready;
      trace("model ready");
      return { runtime, child, exit };
    })().catch((error) => {
      if (warm === pending) warm = null;
      if (owned && resident === owned) {
        retire(owned);
        resident = null;
        connection?.Disconnect();
      }
      throw error;
    });
    warm = pending;
    return warm;
  }
  function release() {
    output = null;
    const prepared = warm;
    if (!resident || !prepared) return;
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
      trace("idle acknowledgement missing; probing worker");
      child.Write("status\n");
      await task.wait(2);
      if (disposed || resident !== child || idleReady !== waiting) return;
      trace("worker did not acknowledge idle; restarting after exit");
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
    })().catch((error) => trace(`idle recovery failed: ${String(error?.message || error)}`));
  }
  return {
    prepare,
    release,
    syncSettings,
    get resident() {
      return resident;
    },
    set output(value) {
      output = value;
    },
    cancel() {
      invalidate("Ditado cancelado");
    },
    dispose() {
      disposed = true;
      invalidate("Plugin encerrado");
    }
  };
}

// src/stt/nemotron/protocol.ts
function transcriptText(event) {
  const confirmed = String(event.confirmed || "").trim();
  return { confirmed, text: [confirmed, String(event.partial || "").trim()].filter(Boolean).join(" ") };
}

// src/stt/nemotron/adapter.ts
var nemotronAdapter = {
  provider: "nemotron",
  label: "Nemotron local",
  createSession: createNemotronSession,
  transcriptText
};

// src/gui-ps/dictation/controller.ts
function createDictationController(rt, recorded = createRecordedAudio(rt)) {
  const streaming = createStreaming(rt, recorded, nemotronAdapter);
  const useStreaming = () => !recorded.active() && (streaming.active() || dictationTransport(rt.settings.stt.provider) === "streaming");
  return {
    target: recorded.target,
    syncSettings: streaming.syncSettings,
    get state() {
      return useStreaming() ? streaming.state() : recorded.state;
    },
    active: () => useStreaming() ? streaming.active() : recorded.active(),
    recording: () => useStreaming() ? streaming.recording() : recorded.recording(),
    toggle: (submit = false) => useStreaming() ? streaming.toggle(submit) : recorded.toggle(submit),
    finish: (submit) => useStreaming() ? streaming.stop(submit) : recorded.finish(submit),
    discard: () => useStreaming() ? streaming.discard() : recorded.discard(),
    retry: () => useStreaming() ? streaming.toggle() : recorded.retry(),
    dispose() {
      streaming.dispose();
      recorded.dispose();
    }
  };
}

// src/gui-ps/dictation-enter.ts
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
    title: "Iniciar ditado ou transcrever e enviar",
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
var pt_BR_default = {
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
      TFLOPs: ["teraflops", "teraflops"],
      GFlops: ["gigaflops", "gigaflops"],
      MFlops: ["megaflops", "megaflops"],
      kFlops: ["kiloflops", "kiloflops"],
      FLOPs: ["flops", "flops"],
      TFLOP: ["teraflop", "teraflop"],
      GFLOP: ["gigaflop", "gigaflop"],
      MFLOP: ["megaflop", "megaflop"],
      kFLOP: ["kiloflop", "kiloflop"],
      FLOP: ["flop", "flop"]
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
      Bps: ["byte por segundo", "bytes por segundo"]
    },
    durations: {
      ms: ["milissegundo", "milissegundos"],
      min: ["minuto", "minutos"],
      s: ["segundo", "segundos"]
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
  words: {
    B: "b\xEA",
    C: "c\xEA",
    D: "d\xEA",
    F: "\xE9fe",
    G: "g\xEA",
    H: "ag\xE1",
    J: "jota",
    K: "c\xE1",
    L: "\xE9le",
    M: "\xEAme",
    N: "\xEAne",
    P: "p\xEA",
    Q: "qu\xEA",
    R: "\xE9rre",
    S: "\xE9sse",
    T: "t\xEA",
    V: "v\xEA",
    W: "d\xE1blio",
    X: "chiz",
    Y: "\xEDpsol\xF4n",
    Z: "z\xEA",
    MED: "m\xE9di",
    GMUD: "g\xEAm\xFAdi",
    GMUDs: "g\xEAm\xFAdis",
    CPU: "c\xEApe\xFA",
    CPUs: "c\xEApe\xFAs",
    GPU: "g\xEApe\xFA",
    GPUs: "g\xEApe\xFAs",
    SSD: "\xE9ss\xEAss\xEAd\xEA",
    SSDs: "\xE9ss\xEAss\xEAd\xEAs",
    HDD: "ag\xE1d\xEAd\xEA",
    HDDs: "ag\xE1d\xEAd\xEAs",
    RAM: "r\xE2m",
    WAV: "u\xEAiv",
    RPC: "\xE9rrep\xEAc\xEA",
    AI: "\xEAi \xE1i",
    DICT: "d\xEDquiti",
    CEP: "c\xE9pe",
    SHA: "ch\xE1",
    CSS: "c\xEA \xE9sse \xE9sse",
    IP: "\xEDp\xEA",
    PT: "p\xEA t\xEA",
    BR: "b\xEA \xE9rre",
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
    GitHub: "guitirr\xE2be",
    NVIDIA: "\xEAnev\xEDdia",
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
    build: "b\xEDld",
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
    webhook: "u\xE9bhuc",
    token: "t\xF4uken",
    worker: "u\xE2rker",
    consumer: "cons\xFAmer",
    producer: "prod\xFAsser",
    queue: "qui\xFA",
    topic: "t\xF3pic",
    cache: "k\xE9ch",
    batch: "b\xE9tch",
    stream: "str\xEDm",
    streaming: "str\xEDmin",
    buffer: "b\xE2fer",
    mock: "m\xF3c",
    fixture: "f\xEDcstcher",
    assert: "ass\xE2rt",
    framework: "fr\xEAimu\xE2rc",
    backend: "b\xE9qu\xE9nd",
    frontend: "fr\xE2nt\xE9nd",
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
    forbidden: "f\xF4r b\xE1i d\xEAm",
    unauthorized: "\xE2n\xF4th\xE2raizd",
    not: "n\xF3t",
    found: "f\xE1und",
    error: "\xE9rror",
    success: "s\xE2ks\xE9s",
    failed: "f\xE9ild",
    executei: "ez\xEAcut\xEAi",
    execute: "ez\xEAcut\xEA",
    reexecutei: "r\xEA-ez\xEAcut\xEAi",
    hexadecimal: "\xE9ksa d\xEAssimal",
    hexadecimais: "\xE9ksa d\xEAssimais",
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
  },
  patterns: [
    {
      source: "\\bSHA-(?=\\d+\\b)",
      spoken: "SHA ",
      inline: true,
      phase: "before"
    },
    {
      source: "(?<=\\d\\s?)cores\\b",
      spoken: "c\xF3rs",
      phase: "before"
    },
    {
      source: "\\.venv\\b",
      spoken: " venvi",
      phase: "after"
    },
    {
      source: "\\bCMake\\s*\\+\\s*",
      spoken: "c\xEA m\xEAique mais ",
      phase: "after"
    },
    {
      source: "\\.cpp(?![\\p{L}\\p{N}_])",
      spelling: "CPP",
      phase: "after"
    },
    {
      source: "(?<![\\w])C\\+\\+(?![\\w])",
      spoken: "c\xEA mais mais",
      phase: "after"
    }
  ]
};

// src/speech/lang/pt.ts
var onset = "(?:[bcdfgptv][lr]|ch|lh|nh|qu|gu|ps|pn|pt|gn|[bc\xE7dfghjklmnpqrstvwxyz])?";
var nucleus = "[aeiou\xE1\xE0\xE2\xE3\xE9\xEA\xED\xF3\xF4\xF5\xFA\xFC]+";
var coda = "(?:[lrmn]s|[lmnrsxz]|[bcdfgpt](?=[bc\xE7dfghjklmnpqrstvwxyz]))?";
var syllable = new RegExp(`${onset}${nucleus}${coda}`, "iyu");

// src/speech/markup.ts
var HTML_ELEMENTS = new Set("a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr svg math acronym applet basefont big center dir font frame frameset marquee noembed noframes param plaintext strike tt xmp".split(" "));

// src/speech/blocks.ts
var abbreviations = Object.keys(pt_BR_default.words).filter((word) => word.endsWith(".")).map((word) => word.toLowerCase());
function speechBlocks(source, final = false, target = 320) {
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

// src/gui-ps/pcm-player.ts
function createPcmPlayback(rt) {
  let process = null;
  let runtime;
  let paused = false;
  let generation = 0;
  let nativeActive = false;
  async function prepare(text) {
    runtime ??= await rt.rpc("playbackRuntime");
    return rt.rpc("speakPrepare", runtime.platform === "darwin" ? { text } : { text, format: "wav" }, { timeout: 20 });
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
      throw new Error("N\xE3o foi poss\xEDvel controlar o player PCM.");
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
        if (gen === generation && !completed) throw new Error("O player nativo n\xE3o conseguiu reproduzir o streaming de \xE1udio.");
      } finally {
        if (gen === generation) nativeActive = false;
      }
      return;
    }
    if (!rt.S.Process?.Spawn) throw new Error("O OpenCode n\xE3o disponibilizou o processo supervisionado de \xE1udio.");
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
        if (event.event === "error") failure = event.message || "Falha no player PCM.";
      } catch {
      }
    });
    try {
      if (paused) pause(true);
      const exit = await current.WaitAsync();
      if (gen !== generation) return;
      if (!complete || exit.code !== 0) throw new Error(failure || exit.error || `O player de \xE1udio terminou sem concluir o \xE1udio (${exit.code ?? "sem c\xF3digo"}).`);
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

// src/gui-ps/player.ts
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
  let generation = 0;
  let controller = null;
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
      cancelling = cancelling.then(() => rt.rpc("speakCancel", { id: current.id })).catch(() => {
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
    controller = null;
    elapsedBase = 0;
    pausedAt = 0;
  }
  function stop() {
    generation++;
    ticker++;
    void cancelStream();
    const current = controller;
    controller = null;
    lastText = "";
    try {
      if (current) current.abort(new Error("Leitura interrompida"));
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
      while (!disposed && gen === generation && current === ticker && (state.phase === "speaking" || state.phase === "paused")) {
        await task.wait(0.25);
        if (gen !== generation || current !== ticker) return;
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
  async function playBlock(gen, text, signal) {
    await waitHold();
    await cancelling;
    if (gen !== generation || signal.aborted) return;
    const prepared = await pcm.prepare(text);
    if (gen !== generation || signal.aborted) {
      if (prepared?.id) await rt.rpc("speakCancel", { id: prepared.id });
      return;
    }
    if (prepared?.empty) return;
    if (!prepared?.id || !prepared.url) throw new Error("N\xE3o foi poss\xEDvel preparar o streaming de \xE1udio.");
    const current = { id: prepared.id, gen };
    stream = current;
    const volume = Math.max(0, Math.min(1, (rt.settings.tts.volume ?? 100) / 100));
    try {
      await waitHold();
      if (gen !== generation || signal.aborted) return;
      let started = 0;
      await pcm.play(prepared.url, volume, () => {
        if (gen !== generation || signal.aborted) return;
        started = Date.now();
        state.phase = "speaking";
        startedAt = started;
        tick(gen);
        rt.refresh();
      });
      if (gen !== generation || signal.aborted) return;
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
    return currentGen === generation;
  }
  async function run(input, gen, signal) {
    currentGen = gen;
    try {
      for await (const block of blocksOf(input, signal)) {
        if (signal.aborted || gen !== generation) return;
        state.chunks = state.chunk + 1;
        state.phase = "planning";
        rt.refresh();
        await playBlock(gen, block, signal);
        if (signal.aborted || gen !== generation) return;
        state.chunk += 1;
        rt.refresh();
      }
      if (gen === generation && !signal.aborted) {
        reset();
        rt.refresh();
      }
    } catch (error) {
      if (gen !== generation || signal.aborted || disposed) return;
      state.phase = "error";
      state.error = errorMessage(error);
      rt.toastError(`N\xE3o foi poss\xEDvel ler em voz alta: ${state.error}`);
      rt.refresh();
    }
  }
  async function play(input, source) {
    if (disposed) return;
    const compare = typeof input === "string" ? input.trim() : "";
    if (!compare && typeof input === "string") return;
    if (state.phase !== "idle" && state.phase !== "error" && compare && lastText === compare) return;
    stop();
    const gen = ++generation;
    const abort = new AbortController();
    controller = abort;
    lastText = compare;
    replayText = compare;
    replaySource = source || void 0;
    state.phase = "planning";
    state.error = "";
    state.source = source || null;
    state.title = source && source.messageID ? "Lendo resposta" : "Lendo";
    state.elapsed = 0;
    state.chunk = 0;
    state.chunks = 0;
    state.bars = makeBars(source ? `${source.sessionKey || ""}:${source.messageID}:${source.partID || ""}` : "voice");
    rt.refresh();
    await run(input, gen, abort.signal);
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

// src/gui/speech-feed.ts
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

// src/gui/auto-read.ts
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

// src/gui/speech-queue.ts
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

// src/gui-ps/reading.ts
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
        sessionID: key.slice(separator + 1),
        messageID: entry.source.messageID
      }, { server: key.slice(0, separator), timeout: 15 });
      if (disposed || !result?.messageID) return;
      if (state.active !== entry && !state.waiting.includes(entry)) return;
      if (result.resolved === false || result.resolved !== true && result.messageID === entry.source.messageID) return;
      entry.source.turnID = result.messageID;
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
    onError: () => rt.toastError("N\xE3o foi poss\xEDvel adicionar esta resposta \xE0 fila de leitura."),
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
  listen(S.Server.OnEvent("session.text.", { server: "*" }), (event) => {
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
  listen(S.Server.OnEvent("session.execution.", { server: "*" }), (event) => {
    if (disposed || !event || !event.data) return;
    if (event.type !== "session.execution.interrupted" && event.type !== "session.execution.failed") return;
    autoRead.sessionStopped(event.serverId || "local", event.data.sessionID);
  });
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

// src/gui-ps/shortcut-tooltip.ts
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

// src/gui-ps/reading-controls.ts
function canStop(player, readings) {
  return player.active() || !!readings.state.active || readings.state.waiting.length > 0;
}
function stopReading(player, readings) {
  readings.autoCancel();
  readings.clear();
  player.stop();
}
function installReadingShortcut(rt, player, readings, readLast, title) {
  rt.ctx.AddCommand({
    id: "read-aloud",
    title,
    group: "Voice",
    section: "prompt",
    bind: "ctrl+alt+a",
    editable: true,
    enabled: () => {
      rt.sig.Version();
      return canStop(player, readings) || rt.settings.enabled && !!rt.S.Sessions.Routed()?.id;
    },
    run: () => {
      if (canStop(player, readings)) stopReading(player, readings);
      else if (rt.settings.enabled && rt.S.Sessions.Routed()?.id) readLast();
    }
  });
}
function renderReadingControl(player, readings, readLast, enabled = true, command, shortcut = "ctrl+alt+a", onHover) {
  const stoppable = canStop(player, readings);
  if (!stoppable) {
    if (!readLast) return null;
    return shortcutIconButton({
      key: "voice-read-last",
      icon: "speaker",
      label: "Ouvir \xFAltima resposta",
      help: "Ouvir \xFAltima resposta",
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
    label: "Parar toda a leitura",
    help: "Parar toda a leitura",
    keybind: command,
    variant: "ghost-muted",
    size: "small",
    onPress: () => {
      stopReading(player, readings);
    }
  }, shortcut, onHover);
}

// src/gui-ps/composer-controls.ts
function installComposerControls(rt, dictate, reading) {
  const S = rt.S;
  const active = () => {
    rt.sig.Version();
    return rt.settings.enabled && !!dictate.target();
  };
  const ownTarget = () => !dictate.state.target || dictate.state.target === dictate.target();
  const canStopReading = () => !!reading && (reading.player.active() || !!reading.readings.state.active || reading.readings.state.waiting.length > 0);
  const canReadLast = () => rt.settings.enabled && (reading?.canReadLast?.() ?? true);
  const readingControl = () => reading ? renderReadingControl(
    reading.player,
    reading.readings,
    reading.readLast,
    canReadLast(),
    `${rt.ctx.id}.read-aloud`,
    S.Commands?.Keybind?.(`${rt.ctx.id}.read-aloud`) ?? "ctrl+alt+a",
    () => rt.refreshComposer?.(true)
  ) : null;
  function controls() {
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
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: "Cancelar grava\xE7\xE3o",
        help: "Cancelar grava\xE7\xE3o",
        pressed: true,
        variant: "danger",
        onPress: () => {
          dictate.discard();
          S.Composer.Focus();
        }
      }));
      if (ownTarget()) {
        buttons.push(button("voice-transcribe", {
          icon: "check",
          label: "S\xF3 transcrever",
          help: "Parar o ditado e manter o texto sem enviar",
          onPress: () => {
            void dictate.finish(false);
            S.Composer.Focus();
          }
        }));
        buttons.push(button("voice-send", {
          icon: "arrow-up",
          label: "Transcrever e enviar",
          help: "Transcrever e enviar mensagem",
          keybind: `${rt.ctx.id}.dictation-enter`,
          onPress: () => {
            void dictate.finish(true);
            S.Composer.Focus();
          }
        }));
      }
    } else if (state.phase === "error" && state.pending) {
      buttons.push(button("voice-mic", {
        icon: ownTarget() ? "retry" : "mic",
        label: ownTarget() ? "Tentar novamente" : "Volte \xE0 conversa original",
        help: ownTarget() ? "Tentar novamente" : "Volte \xE0 conversa original",
        disabled: !ownTarget(),
        onPress: () => {
          if (ownTarget()) void dictate.retry();
          S.Composer.Focus();
        }
      }));
      buttons.push(button("voice-discard", {
        icon: "close",
        label: "Descartar \xE1udio",
        help: "Descartar \xE1udio",
        onPress: () => {
          dictate.discard();
          S.Composer.Focus();
        }
      }));
    } else if (state.phase !== "idle" && state.phase !== "error") {
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: state.progress || "Preparando microfone\u2026",
        help: state.progress || "Preparando microfone\u2026",
        disabled: true
      }));
    } else {
      buttons.push(button("voice-mic", {
        icon: "mic",
        label: "Ditar",
        help: "Ditar",
        keybind: `${rt.ctx.id}.dictation-enter`,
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
      const version = `${rt.sig.Version()}|${rt.settings.enabled}|${dictate.target()}|${dictate.state.phase}`;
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
      dictate.target(),
      state.phase,
      state.progress,
      !!state.pending,
      ownTarget(),
      canStopReading(),
      canReadLast()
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

// src/model-catalog.ts
var LOCAL_MODELS = {
  libra: { title: "Modelo Libra TTS", description: "Leitura em voz alta, com oito vozes. Cerca de 1 GB de modelos, al\xE9m das depend\xEAncias.", ready: "libraReady" },
  whisper: { title: "Modelo Whisper", description: "Large V3 Turbo Q5: transcreve ap\xF3s gravar. Modelo de 547 MiB, al\xE9m do runtime.", ready: "whisperReady" },
  nemotron: { title: "Modelo Nemotron", description: "Checkpoint oficial NVIDIA 0,6B (cerca de 2,55 GB), com PyTorch e Transformers. Linux: CUDA. Mac Apple Silicon: MPS quando dispon\xEDvel, sen\xE3o CPU. Pontua\xE7\xE3o final local.", ready: "nemotronReady" }
};
function installActive(phase) {
  return phase === "running" || phase === "cancelling";
}

// src/gui-ps/model-install.ts
function createModelInstallControls(rt) {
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
      error = `N\xE3o foi poss\xEDvel atualizar a instala\xE7\xE3o: ${errorMessage(cause)}`;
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
    let note = error || (own && job.phase !== "idle" ? job.message : ready ? "Instalado." : "N\xE3o instalado.");
    if (own && job.phase === "failed") note = `Falha na instala\xE7\xE3o: ${job.message}`;
    if (active && !own) note = ready ? "Instalado. Outra instala\xE7\xE3o est\xE1 em andamento." : "Aguarde a instala\xE7\xE3o em andamento.";
    if (!status && !error) note = "Verificando instala\xE7\xE3o\u2026";
    if (status && !supported) note = "Instala\xE7\xE3o dispon\xEDvel no Mac Apple Silicon e Linux x64.";
    const buttons = [];
    if (!status || error) {
      buttons.push(ui.button({ key: `model-${component}-refresh`, text: "Atualizar", disabled: busy, onPress: () => void check() }));
    } else if (own && active) {
      buttons.push(ui.button({
        key: `model-${component}-cancel`,
        text: job.phase === "cancelling" ? "Cancelando\u2026" : "Cancelar",
        disabled: busy || job.phase === "cancelling",
        onPress: () => void action("localModelInstallCancel")
      }));
    } else {
      buttons.push(ui.button({
        key: `model-${component}-install`,
        text: retry ? "Tentar novamente" : ready ? use ? "Usar" : "Instalado" : "Instalar modelo",
        disabled: busy || active || !supported || ready && !use && !retry,
        onPress: () => {
          if (ready && use && !retry) use();
          else void action("localModelInstall", { component });
        }
      }));
    }
    if (own && job.details) buttons.push(ui.button({
      key: `model-${component}-details`,
      text: details === component ? "Ocultar detalhes" : "Detalhes",
      onPress: () => {
        details = details === component ? "" : component;
        refresh();
      }
    }));
    return ui.col({ key: `model-install-${component}`, w: "full", gap: 6 }, [
      ui.settingsRow({
        key: `row-model-install-${component}`,
        id: `model-install-${component}`,
        title: model.title,
        description: `${model.description}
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

// src/gui-ps/settings-view.ts
var providerOptions = [
  { value: "whisper", label: "Whisper local (ditado gravado)" },
  { value: "nemotron", label: "Nemotron local (ditado em streaming)" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "groq", label: "Groq" },
  { value: "local", label: "Local server" }
];
var languageOptions = [
  { value: "", label: "Auto-detect" },
  { value: "pt", label: "Portugu\xEAs" },
  { value: "en", label: "English" },
  { value: "es", label: "Espa\xF1ol" },
  { value: "fr", label: "Fran\xE7ais" },
  { value: "de", label: "Deutsch" },
  { value: "it", label: "Italiano" },
  { value: "ja", label: "\u65E5\u672C\u8A9E" },
  { value: "nl", label: "Nederlands" },
  { value: "ru", label: "\u0420\u0443\u0441\u0441\u043A\u0438\u0439" }
];
var temperatureOptions = [
  { value: "0", label: "0 (model default)" },
  { value: "0.2", label: "0.2" },
  { value: "0.5", label: "0.5" },
  { value: "1", label: "1" }
];
var engineOptions = [{ value: "libra", label: "Libra TTS (local, offline)" }];
function settingsSelect(props) {
  const { w, ...selectProps } = props;
  return ui.row({ key: `${props.key}-align`, maxW: w, shrink: true, align: "center", justify: "end" }, [
    ui.select(selectProps)
  ]);
}
function createSettingsPage(ctx, rt) {
  const S = rt.S;
  const fields = /* @__PURE__ */ new Map();
  const modelInstalls = createModelInstallControls(rt);
  const state = {
    models: [],
    voices: [],
    loading: false,
    playingSample: false,
    micLevel: 0,
    micActive: false,
    micError: "",
    loadToken: 0,
    lastSelection: "",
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
  const modelValue = () => {
    const current = s();
    if (current.provider === "openrouter") return current.openrouterModel;
    if (current.provider === "groq") return current.groqModel;
    return current.localModel;
  };
  const modelField = addField("sttModel", modelValue(), (value) => setModel(value));
  function setModel(value) {
    const current = s();
    if (current.provider === "openrouter") patchStt({ openrouterModel: value });
    else if (current.provider === "groq") patchStt({ groqModel: value });
    else patchStt({ localModel: value });
  }
  addField("prompt", "", (value) => patchStt({ prompt: value }));
  addField("localBaseUrl", "", (value) => patchStt({ localBaseUrl: value }));
  addField("localApiKey", "", (value) => patchStt({ localApiKey: value }));
  addField("openrouterApiKey", "", (value) => patchStt({ openrouterApiKey: value }));
  addField("groqApiKey", "", (value) => patchStt({ groqApiKey: value }));
  addField("libraSeed", "0", (value) => {
    if (/^\d+$/.test(value) && Number(value) <= 2147483647) patchTts({ libraSeed: Number(value) });
  });
  addField("libraSampleText", "", (value) => patchTts({ libraSampleText: value.slice(0, 2e3) }));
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
  const withCurrent = (list, current) => {
    if (current && !list.some((option) => option.value === current)) {
      list = [{ value: current, label: current }, ...list];
    }
    return list;
  };
  function gpuOptions(current) {
    const value = current == null ? "" : String(current);
    const options = [
      { value: "", label: "Autom\xE1tica" },
      ...state.gpus.map((gpu) => ({
        value: String(gpu.index),
        label: `${gpu.index} \xB7 ${gpu.name}`
      }))
    ];
    if (value && !options.some((option) => option.value === value)) {
      options.push({ value, label: `GPU ${value} (indispon\xEDvel)` });
    }
    return { options, value };
  }
  const gpuValue = (event) => event.value === "" ? null : Number(event.value);
  async function refreshLists() {
    const token = ++state.loadToken;
    state.loading = true;
    rt.refresh();
    const rpc = (method, input, fallback) => typeof rt.rpc === "function" ? rt.rpc(method, input).catch(() => fallback) : Promise.resolve(fallback);
    try {
      const [modelResult, voiceResult, gpuResult] = await Promise.all([
        rpc("listModels", { provider: s().provider }, { models: [] }),
        rpc("listVoices", {}, { voices: [] }),
        rpc("listGpus", {}, { gpus: [] })
      ]);
      if (token !== state.loadToken) return;
      state.models = modelResult && modelResult.models || [];
      state.voices = voiceResult && voiceResult.voices || [];
      state.gpus = gpuResult && gpuResult.gpus || [];
    } finally {
      if (token === state.loadToken) {
        state.loading = false;
        rt.refresh();
      }
    }
  }
  function syncSelection() {
    const selection = `${s().provider}|${t().engine}`;
    if (selection !== state.lastSelection) {
      state.lastSelection = selection;
      task.spawn(refreshLists);
    }
  }
  async function playSample() {
    if (state.playingSample) return;
    state.playingSample = true;
    rt.refresh();
    try {
      const result = await rt.rpc("speak", { text: t().libraSampleText }, { timeout: 120 });
      const bytes = await base64ToBytes(result.audioBase64);
      await S.Audio.PlayBytesAsync(bytes, result.mimeType || "audio/mpeg", {
        volume: Math.max(0, Math.min(1, (t().volume ?? 100) / 100))
      });
    } catch (error) {
      rt.toastError(`TTS error: ${errorMessage(error)}`);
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
      if (!handle) throw new Error("Microfone indispon\xEDvel nesta janela");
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
    return view.Memo("voice-settings", `${rt.sig.Version()}|${editorsKey}|${state.loading}|${state.playingSample}|${state.micActive}|${micWidth}|${state.micError}|${modelInstalls.key()}|${state.models.length}|${state.voices.length}|${state.gpus.length}`, () => {
      const current = settings();
      const stt = s();
      const tts = t();
      syncSelection();
      modelField.sync(modelValue(), true);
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
          "Ativar plugin de voz",
          "Inicia os modelos locais selecionados com o OpenCode e os mant\xE9m em mem\xF3ria. Ao desativar, o ditado e a leitura s\xE3o desligados e a mem\xF3ria \xE9 liberada.",
          ui.switch({
            key: "switch-enabled",
            checked: settings().enabled,
            label: "Ativar plugin de voz",
            onChange: (event) => void rt.patch({ enabled: !!event.checked })
          })
        )
      ];
      const models = state.models;
      const voices = state.voices;
      const modelOptions = withCurrent(
        models.map((model) => ({
          value: model.id,
          label: model.price ? `${model.id} \xB7 ${model.price}` : model.id
        })),
        modelValue()
      );
      const voiceOptions = withCurrent(
        voices.map((voice) => ({ value: voice.shortName, label: voice.shortName })),
        tts.voice
      );
      const whisperGpu = gpuOptions(stt.whisperGpu);
      const nemotronGpu = gpuOptions(stt.nemotronGpu);
      const libraGpu = gpuOptions(tts.libraGpu);
      const modelRow = stt.provider === "whisper" || stt.provider === "nemotron" ? null : textRow(
        "stt-model",
        "Model",
        "Exact model id, or pick from the list.",
        ui.col({ key: "model-stack", w: "full", gap: 6 }, [
          fieldNode("sttModel", modelValue(), { label: "STT model", force: true }),
          settingsSelect({
            key: "stt-model-select",
            options: modelOptions,
            value: modelValue(),
            onChange: (event) => {
              setModel(event.value);
              modelField.sync(event.value, true);
            },
            disabled: !!state.loading,
            label: "Model list",
            w: 260
          })
        ])
      );
      const rowsStt = [
        row(
          "stt-provider",
          "Provider",
          "Where audio is transcribed.",
          settingsSelect({
            key: "stt-provider-select",
            options: providerOptions,
            value: stt.provider,
            onChange: (event) => patchStt({ provider: event.value }),
            label: "STT provider",
            w: 280
          })
        ),
        ...stt.provider === "whisper" || stt.provider === "nemotron" ? [modelInstalls.render(stt.provider)] : [],
        ...(stt.provider === "whisper" || stt.provider === "nemotron") && state.gpus.length > 1 ? [
          row(
            "stt-gpu",
            stt.provider === "nemotron" ? "GPU do Nemotron" : "GPU do Whisper",
            stt.provider === "nemotron" ? "Dispositivo CUDA usado pelo Nemotron local. Autom\xE1tica usa a GPU padr\xE3o do CUDA." : "Dispositivo CUDA usado pelo Whisper local. Autom\xE1tica usa a GPU padr\xE3o do CUDA.",
            settingsSelect({
              key: "stt-gpu-select",
              options: (stt.provider === "nemotron" ? nemotronGpu : whisperGpu).options,
              value: (stt.provider === "nemotron" ? nemotronGpu : whisperGpu).value,
              onChange: (event) => patchStt(stt.provider === "nemotron" ? { nemotronGpu: gpuValue(event) } : { whisperGpu: gpuValue(event) }),
              label: stt.provider === "nemotron" ? "GPU do Nemotron" : "GPU do Whisper",
              w: 280
            })
          )
        ] : [],
        ...modelRow ? [modelRow] : [],
        row(
          "stt-language",
          "Language",
          stt.provider === "nemotron" ? "Language prompt for Nemotron; automatic detection is the default." : "ISO 639-1 code, or auto-detect.",
          settingsSelect({
            key: "stt-language-select",
            options: stt.provider === "nemotron" ? NEMOTRON_LANGUAGE_OPTIONS : languageOptions,
            value: stt.provider === "nemotron" ? stt.nemotronLanguage : stt.language,
            onChange: (event) => patchStt(stt.provider === "nemotron" ? { nemotronLanguage: event.value } : { language: event.value }),
            label: "Language",
            w: stt.provider === "nemotron" ? 280 : 220
          })
        ),
        textRow(
          "stt-prompt",
          "Prompt",
          "Optional vocabulary/context hint for transcription; it is not a reliable punctuation or formatting instruction.",
          fieldNode("prompt", stt.prompt, { label: "Prompt", placeholder: "e.g. technical terms: SolidJS, opencode" })
        ),
        row(
          "stt-temperature",
          "Temperature",
          "Lower is more deterministic.",
          settingsSelect({
            key: "stt-temperature-select",
            options: temperatureOptions,
            value: String(stt.temperature),
            onChange: (event) => patchStt({ temperature: Number(event.value) }),
            label: "Temperature",
            w: 220
          })
        )
      ];
      if (stt.provider === "local") {
        rowsStt.push(
          textRow(
            "stt-local-url",
            "Local server URL",
            "OpenAI-compatible endpoint, e.g. http://localhost:8000 (faster-whisper-server, whisper.cpp).",
            fieldNode("localBaseUrl", stt.localBaseUrl, { label: "Local base URL", placeholder: "http://localhost:8000" })
          ),
          textRow(
            "stt-local-key",
            "Local API key",
            "Optional for local servers.",
            fieldNode("localApiKey", stt.localApiKey, { label: "Local API key", placeholder: "Optional", secure: true })
          )
        );
      }
      rowsStt.push(
        textRow(
          "stt-openrouter-key",
          "OpenRouter API key",
          stt.hasOpenrouterKey ? "Saved. Type a new key to replace it, or clear the field to remove." : "Saved in this plugin only. Or set OPENROUTER_API_KEY in the environment.",
          ui.row({ key: "openrouter-row", w: "full", gap: 8, align: "center" }, [
            fieldNode("openrouterApiKey", stt.openrouterApiKey, { label: "OpenRouter API key", placeholder: "sk-or-v1-\u2026", secure: true }),
            ...stt.hasOpenrouterKey ? [
              ui.button({
                key: "openrouter-remove",
                text: "Remove",
                onPress: () => {
                  patchStt({ openrouterApiKey: "" });
                  const field = fields.get("openrouterApiKey");
                  if (field) field.sync("", true);
                }
              })
            ] : []
          ])
        ),
        textRow(
          "stt-groq-key",
          "Groq API key",
          stt.hasGroqKey ? "Saved. Type a new key to replace it, or clear the field to remove." : "Saved in this plugin only. Or set GROQ_API_KEY in the environment.",
          ui.row({ key: "groq-row", w: "full", gap: 8, align: "center" }, [
            fieldNode("groqApiKey", stt.groqApiKey, { label: "Groq API key", placeholder: "gsk_\u2026", secure: true }),
            ...stt.hasGroqKey ? [
              ui.button({
                key: "groq-remove",
                text: "Remove",
                onPress: () => {
                  patchStt({ groqApiKey: "" });
                  const field = fields.get("groqApiKey");
                  if (field) field.sync("", true);
                }
              })
            ] : []
          ])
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
              text: state.micActive ? "Stop test" : "Test microphone",
              onPress: () => void toggleMicTest()
            })
          ])
        )
      );
      if (state.micError) {
        rowsStt.push(row("stt-mic-error", "", state.micError));
      }
      const styleOptions = LIBRA_STYLE_OPTIONS.map((option) => ({ value: option.value, label: option.label }));
      const rowsTts = [
        row(
          "tts-engine",
          "Engine",
          "Libra TTS: s\xEDntese local e offline. Escolha a voz e o estilo abaixo.",
          settingsSelect({
            key: "tts-engine-select",
            options: engineOptions,
            value: tts.engine,
            onChange: () => {
            },
            label: "TTS engine",
            w: 260
          })
        )
      ];
      if (tts.engine === "libra") {
        rowsTts.push(
          modelInstalls.render("libra"),
          ...state.gpus.length > 1 ? [
            row(
              "tts-gpu",
              "GPU do Libra",
              "Dispositivo CUDA usado pelo Libra TTS. Autom\xE1tica usa a GPU padr\xE3o do CUDA.",
              settingsSelect({
                key: "tts-gpu-select",
                options: libraGpu.options,
                value: libraGpu.value,
                onChange: (event) => patchTts({ libraGpu: gpuValue(event) }),
                label: "GPU do Libra",
                w: 280
              })
            )
          ] : [],
          row(
            "tts-voice",
            "Voz",
            "Oito presets do Libra. Um \xFAnico modelo residente, com s\xEDntese offline e streaming.",
            settingsSelect({
              key: "tts-voice-select",
              options: LIBRA_VOICES.map((voice) => ({ value: voice, label: voice[0].toUpperCase() + voice.slice(1) })),
              value: tts.voice,
              onChange: (event) => patchTts({ voice: event.value }),
              label: "Voz Libra TTS",
              w: 220
            })
          ),
          row(
            "tts-style",
            "Modo da voz",
            "Estilo pr\xF3prio do Libra, sem filtros no \xE1udio. Cada op\xE7\xE3o usa uma instru\xE7\xE3o treinada do modelo; as varia\xE7\xF5es mudam o timbre e a entrega.",
            settingsSelect({
              key: "tts-style-select",
              options: styleOptions,
              value: tts.libraStyle,
              onChange: (event) => patchTts({ libraStyle: event.value, ...event.value ? {} : { libraPace: "" } }),
              label: "Modo Libra TTS",
              w: 280
            })
          ),
          row(
            "tts-language-libra",
            "Idioma",
            "Portugu\xEAs mant\xE9m a normaliza\xE7\xE3o PT-BR. Auto usa a detec\xE7\xE3o do Libra; texto latino \xE9 tratado como ingl\xEAs.",
            settingsSelect({
              key: "tts-language-select",
              options: LIBRA_LANGUAGES.map((value) => ({
                value,
                label: value === "pt" ? "Portugu\xEAs (pt)" : value === "auto" ? "Autom\xE1tico" : value
              })),
              value: tts.libraLanguage,
              onChange: (event) => patchTts({ libraLanguage: event.value }),
              label: "Idioma Libra",
              w: 220
            })
          ),
          row(
            "tts-pace",
            "Ritmo do Libra",
            "Slow ou fast exigem um estilo. N\xE3o \xE9 altera\xE7\xE3o de velocidade do player.",
            settingsSelect({
              key: "tts-pace-select",
              options: [
                { value: "", label: "Original" },
                { value: "slow", label: "Lento (slow)" },
                { value: "fast", label: "R\xE1pido (fast)" }
              ],
              value: tts.libraPace,
              onChange: (event) => patchTts({ libraPace: event.value }),
              disabled: !tts.libraStyle,
              label: "Ritmo Libra",
              w: 220
            })
          ),
          textRow(
            "tts-seed",
            "Seed",
            "Inteiro de 0 a 2147483647. Mesma seed, texto e par\xE2metros reproduzem a gera\xE7\xE3o.",
            fieldNode("libraSeed", String(tts.libraSeed), { label: "Seed Libra", mono: true })
          ),
          row(
            "tts-temperature-libra",
            "Temperatura",
            "De 0,05 a 2,0. Padr\xE3o do modelo: 0,5.",
            settingsSelect({
              key: "tts-temperature-select",
              options: withCurrent(
                Array.from({ length: 40 }, (_, index) => {
                  const value = String((index + 1) / 20);
                  return { value, label: value };
                }),
                String(tts.libraTemperature)
              ),
              value: String(tts.libraTemperature),
              onChange: (event) => patchTts({ libraTemperature: Number(event.value) }),
              label: "Temperatura Libra",
              w: 220
            })
          ),
          row(
            "tts-gap",
            "Intervalo entre frases",
            "Sil\xEAncio em segundos entre enunciados, de 0 a 10. Padr\xE3o: 0,3.",
            settingsSelect({
              key: "tts-gap-select",
              options: withCurrent(
                Array.from({ length: 101 }, (_, index) => {
                  const value = String(index / 10);
                  return { value, label: `${value} s` };
                }),
                String(tts.libraGap)
              ),
              value: String(tts.libraGap),
              onChange: (event) => patchTts({ libraGap: Number(event.value) }),
              label: "Gap Libra",
              w: 220
            })
          ),
          textRow(
            "tts-sample-text",
            "Texto para testar",
            "At\xE9 2000 caracteres neste campo. A leitura autom\xE1tica continua usando o texto da resposta completa.",
            fieldNode("libraSampleText", tts.libraSampleText, { label: "Texto de teste Libra" })
          )
        );
      }
      rowsTts.push(
        row(
          "tts-volume",
          "Volume",
          "Somente o plugin: 0% silencia e 100% mant\xE9m o \xE1udio original, sem amplifica\xE7\xE3o. N\xE3o altera o volume do computador.",
          settingsSelect({
            key: "tts-volume-select",
            options: withCurrent(
              Array.from({ length: 21 }, (_, index) => ({ value: String(index * 5), label: `${index * 5}%` })),
              String(tts.volume)
            ),
            value: String(tts.volume),
            onChange: (event) => patchTts({ volume: Number(event.value) }),
            label: "Volume do plugin",
            w: 160
          })
        ),
        row(
          "tts-autospeak",
          "Auto read-aloud",
          "L\xEA mensagens intermedi\xE1rias e finais das abas abertas, em uma fila \xFAnica. Trocar de aba n\xE3o interrompe a leitura.",
          ui.switch({
            key: "switch-autospeak",
            checked: tts.autoSpeak,
            label: "Auto read-aloud",
            onChange: (event) => patchTts({ autoSpeak: !!event.checked })
          })
        ),
        row(
          "tts-test",
          "Test",
          "Listen to a short sample in the current voice.",
          ui.button({
            key: "tts-play-sample",
            text: "Play sample",
            loading: !!state.playingSample,
            onPress: () => void playSample()
          })
        )
      );
      return ui.box(
        { key: "voice-settings-root", w: "full", h: "full", scrollY: true, pad: 24, align: "center" },
        [
          ui.col({ key: "voice-settings-col", w: "full", gap: 18 }, [
            ui.settingsList({ key: "list-enabled", title: "Plugin de voz" }, rowsEnabled),
            ui.settingsList({ key: "list-stt", title: "Speech to Text (dictation)" }, rowsStt),
            ui.settingsList({ key: "list-tts", title: "Text to Speech" }, rowsTts)
          ])
        ]
      );
    });
  }
  return { render, dispose };
}

// src/gui-ps/entry.ts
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
    canReadLast: () => !!S.Sessions.Routed()?.id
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
  const t = (key) => {
    try {
      return S.I18n.T(key);
    } catch {
      return key;
    }
  };
  async function toggleAutoSpeak() {
    const current = rt.settings;
    const autoSpeak = !current.tts.autoSpeak;
    await rt.patch({ tts: { ...current.tts, autoSpeak } });
    if (rt.settings.tts.autoSpeak === autoSpeak) {
      try {
        S.Toast.Success(autoSpeak ? "Leitura autom\xE1tica ligada" : "Leitura autom\xE1tica desligada");
      } catch {
      }
    }
  }
  ctx.AddCommand({
    id: "dictate",
    title: "Ditar mensagem",
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => {
      void dictate.toggle(false);
    }
  });
  ctx.AddCommand({
    id: "dictate-and-send",
    title: "Ditar e enviar mensagem",
    group: "Voice",
    section: "prompt",
    bind: "mod+shift+u",
    editable: true,
    enabled: () => {
      if (!rt.settings.enabled) return false;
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
    title: "Pausar ou retomar leitura",
    group: "Voice",
    section: "prompt",
    enabled: () => rt.settings.enabled,
    run: () => player.togglePause()
  });
  ctx.AddCommand({
    id: "toggle-autospeak",
    title: "Ligar ou desligar leitura autom\xE1tica",
    group: "Voice",
    section: "prompt",
    bind: rt.settings.tts.autoSpeakShortcut || "ctrl+alt+w",
    editable: true,
    enabled: () => rt.settings.enabled,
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
          const found = await rt.rpc("assistantText", { sessionID: sessionId, partID: `${messageId}:text:0` }, { timeout: 30 });
          if (!found || !found.text) throw new Error("A resposta selecionada n\xE3o est\xE1 dispon\xEDvel para leitura.");
          return found.text;
        };
      }
      readings.enqueue(entry);
    } catch (error) {
      rt.toastError(errorMessage(error));
    }
  }
  async function readLast() {
    const routed = S.Sessions.Routed();
    if (!routed || !routed.id) return;
    try {
      const found = await rt.rpc("lastAssistantText", { sessionID: routed.id }, { timeout: 30 });
      const serverID = routed.serverId || "local";
      const key = `${serverID}|${routed.id}`;
      readings.enqueue({
        id: `${key}|${found.messageID}|full`,
        source: { sessionKey: key, messageID: found.messageID },
        automatic: false,
        text: found.text
      });
    } catch {
      try {
        S.Toast.Error("No assistant reply to read yet");
      } catch {
      }
    }
  }
  installReadingShortcut(rt, player, readings, () => {
    void readLast();
  }, "Ouvir \xFAltima resposta ou parar leitura");
  ctx.AddSlot({
    id: "auto-read-header",
    at: "session.header",
    order: 20,
    render(view) {
      return view.Memo("voice-header", `${rt.sig.Version()}`, () => {
        const on = rt.settings.tts.autoSpeak;
        const label = on ? "Desligar leitura autom\xE1tica" : "Ligar leitura autom\xE1tica";
        return shortcutIconButton({
          key: "voice-autospeak",
          icon: "icon-wave-audio",
          label,
          help: label,
          pressed: on,
          disabled: !rt.settings.enabled,
          variant: "ghost-muted",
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
      return view.Memo(`voice-message-${messageId}`, `${rt.sig.Version()}|${rt.settings.enabled}`, () => {
        if (!rt.settings.enabled) return null;
        const info = sessionInfo(sessionId);
        if (!info) return null;
        const matches = readingMatches(info.key, messageId);
        const active = readings.state.active;
        const playing = !!(active && matches(active));
        const queued = readings.state.waiting.some(matches);
        const loading = playing && player.state.phase !== "speaking" && player.state.phase !== "paused";
        const label = playing ? loading ? "Cancelar prepara\xE7\xE3o da leitura" : "Parar leitura" : queued ? "Na fila de leitura. Clique para cancelar" : "Ouvir esta resposta";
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
    title: "Ouvir esta resposta",
    order: 60,
    icon: "speaker",
    when: (_id, context) => !!context && context.role === "assistant" && !!context.text && !!context.text.trim(),
    enabled: (_id, context) => rt.settings.enabled && !!context && !!context.text && !!context.text.trim(),
    run: (_id, context) => {
      if (!context) return;
      const sessionId = context.sessionId || S.Sessions.Routed() && S.Sessions.Routed().id || "";
      if (!sessionId) return;
      toggleMessageReading(sessionId, context.messageId || _id, context.text);
    }
  });
  ctx.AddSettingsPage({
    id: "voice",
    title: t("settings.title"),
    description: t("settings.description"),
    icon: "icon-wave-audio",
    render: (view) => settingsPage.render(view)
  });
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
