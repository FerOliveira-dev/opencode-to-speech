import { Rpc } from "@opencode/plugin/rpc"

// JSON Schema shapes shared by the server implementation and GUI client.
// Every model of every provider uses the same outer shapes, so these are the
// only contracts the plugin needs.

const empty = {
  type: "object",
  properties: {},
  additionalProperties: false,
}

const settings = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    stt: {
      type: "object",
      properties: {
        provider: { type: "string" },
        openrouterModel: { type: "string" },
        groqModel: { type: "string" },
        localBaseUrl: { type: "string" },
        localModel: { type: "string" },
        localApiKey: { type: "string" },
        openrouterApiKey: { type: "string" },
        groqApiKey: { type: "string" },
        hasOpenrouterKey: { type: "boolean" },
        hasGroqKey: { type: "boolean" },
        language: { type: "string" },
        prompt: { type: "string" },
        temperature: { type: "number" },
        whisperGpu: { type: ["integer", "null"] },
        nemotronGpu: { type: ["integer", "null"] },
        nemotronLanguage: { type: "string" },
      },
      additionalProperties: false,
    },
    tts: {
      type: "object",
      properties: {
        engine: { type: "string" },
        voice: { type: "string" },
        rate: { type: "number" },
        volume: { type: "number" },
        autoSpeak: { type: "boolean" },
        autoSpeakShortcut: { type: "string" },
        libraStyle: { type: "string" },
        libraLanguage: { type: "string" },
        libraPace: { type: "string" },
        libraSeed: { type: "number" },
        libraTemperature: { type: "number" },
        libraGap: { type: "number" },
        libraSampleText: { type: "string" },
        libraGpu: { type: ["integer", "null"] },
        conversationModel: { type: "string" },
        liveSounds: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
}

const providerError = {
  type: "object",
  properties: { message: { type: "string" } },
  required: ["message"],
  additionalProperties: false,
}

const stringArray = (items: object) => ({
  type: "array",
  items,
})

const setupStatus = { type: "object", properties: { supported: { type: "boolean" }, libraReady: { type: "boolean" }, whisperReady: { type: "boolean" }, nemotronReady: { type: "boolean" } }, required: ["supported", "libraReady", "whisperReady"], additionalProperties: false }
const modelInstallStatus = {
  type: "object",
  properties: {
    setup: setupStatus,
    nemotronSupported: { type: "boolean" },
    job: {
      type: "object",
      properties: {
        component: { type: "string" },
        phase: { type: "string", enum: ["idle", "running", "cancelling", "completed", "failed", "cancelled"] },
        message: { type: "string" }, details: { type: "string" },
      },
      required: ["component", "phase", "message", "details"], additionalProperties: false,
    },
  },
  required: ["setup", "nemotronSupported", "job"], additionalProperties: false,
}

export const Voice = Rpc.define({
  id: "opencode-to-speech.rpc",
  methods: {
    voiceHistoryLoad: {
      input: {
        type: "object", properties: { server: { type: "string" }, sessionID: { type: "string" } },
        required: ["server", "sessionID"], additionalProperties: false,
      },
      output: {
        type: "object", properties: { entries: {
          type: "array", items: {
            type: "object", properties: { role: { type: "string" }, text: { type: "string" } },
            required: ["role", "text"], additionalProperties: false,
          },
        } }, required: ["entries"], additionalProperties: false,
      },
    },
    localModelInstallStatus: { input: empty, output: modelInstallStatus },
    localModelInstall: {
      input: {
        type: "object", properties: { component: { type: "string", enum: ["libra", "whisper", "nemotron"] } },
        required: ["component"], additionalProperties: false,
      },
      output: modelInstallStatus,
      errors: { install_error: providerError },
    },
    localModelInstallCancel: { input: empty, output: modelInstallStatus },
    captureRuntime: {
      input: { type: "object", properties: { engine: { type: "string", enum: ["whisper", "nemotron"] } }, additionalProperties: false },
      output: {
        type: "object",
        properties: { program: { type: "string" }, args: { type: "array", items: { type: "string" } }, env: { type: "object", additionalProperties: { type: "string" } }, resident: { type: "boolean" }, revision: { type: "string" } },
        required: ["program", "args"], additionalProperties: false,
      },
    },
    playbackRuntime: {
      input: empty,
      output: {
        type: "object",
        properties: { platform: { type: "string" }, program: { type: "string" }, script: { type: "string" } },
        required: ["platform", "program", "script"],
        additionalProperties: false,
      },
    },
    conversationRuntime: {
      input: {
        type: "object",
        properties: {
          nemotron: {
            type: "object",
            properties: {
              host: { type: "string" },
              port: { type: "number" },
              token: { type: "string" },
            },
            required: ["port", "token"],
            additionalProperties: false,
          },
        },
        required: ["nemotron"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          program: { type: "string" },
          args: { type: "array", items: { type: "string" } },
          env: { type: "object", additionalProperties: { type: "string" } },
        },
        required: ["program", "args"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    conversationEnded: {
      input: {
        type: "object", properties: { token: { type: "string" } },
        additionalProperties: false,
      },
      output: empty,
    },
    streamController: {
      input: {
        type: "object",
        properties: {
          requestID: { type: "string" },
          prompt: { type: "string" },
          system: { type: "string" },
          user: { type: "string" },
          model: {
            type: "object",
            properties: {
              id: { type: "string" },
              providerID: { type: "string" },
              variant: { type: "string" },
            },
            required: ["id", "providerID"],
            additionalProperties: false,
          },
        },
        required: ["requestID", "prompt", "model"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError, unsupported: providerError },
    },
    assistantTurn: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, messageID: { type: "string" } },
        required: ["sessionID", "messageID"], additionalProperties: false,
      },
      output: {
        type: "object", properties: { messageID: { type: "string" }, resolved: { type: "boolean" } },
        required: ["messageID"], additionalProperties: false,
      },
    },
    localSetupStatus: { input: empty, output: setupStatus },
    assistantText: {
      errors: {
        not_found: {
          type: "object", properties: { partID: { type: "string" } },
          required: ["partID"], additionalProperties: false,
        },
      },
      input: {
        type: "object",
        properties: { sessionID: { type: "string" }, partID: { type: "string" } },
        required: ["sessionID", "partID"], additionalProperties: false,
      },
      output: {
        type: "object", properties: { messageID: { type: "string" }, text: { type: "string" } },
        required: ["messageID", "text"], additionalProperties: false,
      },
    },
    getSettings: {
      input: empty,
      output: settings,
    },
    setSettings: {
      input: settings,
      output: empty,
    },
    listVoices: {
      input: empty,
      output: {
        type: "object",
        properties: {
          voices: stringArray({
            type: "object",
            properties: {
              shortName: { type: "string" },
              name: { type: "string" },
              gender: { type: "string" },
              locale: { type: "string" },
            },
            required: ["shortName"],
            additionalProperties: false,
          }),
        },
        required: ["voices"],
        additionalProperties: false,
      },
    },
    listGpus: {
      input: empty,
      output: {
        type: "object",
        properties: {
          gpus: stringArray({
            type: "object",
            properties: {
              index: { type: "integer" },
              name: { type: "string" },
              memoryMb: { type: "integer" },
            },
            required: ["index", "name"],
            additionalProperties: false,
          }),
        },
        required: ["gpus"],
        additionalProperties: false,
      },
    },
    listModels: {
      input: {
        type: "object",
        properties: { provider: { type: "string" } },
        required: ["provider"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          models: stringArray({
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              price: { type: "string" },
            },
            required: ["id"],
            additionalProperties: false,
          }),
        },
        required: ["models"],
        additionalProperties: false,
      },
    },
    transcribe: {
      input: {
        type: "object",
        properties: {
          audioBase64: { type: "string" },
          format: { type: "string" },
        },
        required: ["audioBase64", "format"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    speak: {
      input: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          audioBase64: { type: "string" },
          voice: { type: "string" },
          mimeType: { type: "string" },
        },
        required: ["audioBase64"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    speakPlan: {
      input: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          chunks: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["chunks"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    speakChunk: {
      input: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          audioBase64: { type: "string" },
          mimeType: { type: "string" },
        },
        required: ["audioBase64", "mimeType"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    speakPrepare: {
      input: {
        type: "object",
        properties: { text: { type: "string" }, format: { type: "string", enum: ["wav"] } },
        required: ["text"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          id: { type: "string" },
          url: { type: "string" },
          empty: { type: "boolean" },
        },
        required: ["id", "url"],
        additionalProperties: false,
      },
      errors: { provider_error: providerError },
    },
    speakCancel: {
      input: {
        type: "object",
        properties: { id: { type: "string" } },
        required: ["id"],
        additionalProperties: false,
      },
      output: empty,
    },
    lastAssistantText: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string" } },
        required: ["sessionID"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          messageID: { type: "string" },
          text: { type: "string" },
        },
        required: ["messageID", "text"],
        additionalProperties: false,
      },
      errors: {
        not_found: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
      },
    },
    debugLog: {
      input: {
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: { ok: { type: "boolean" } },
        required: ["ok"],
        additionalProperties: false,
      },
    },
  },
  events: {
    controllerDelta: {
      schema: {
        type: "object",
        properties: {
          requestID: { type: "string" },
          delta: { type: "string" },
        },
        required: ["requestID", "delta"],
        additionalProperties: false,
      },
    },
  },
})
