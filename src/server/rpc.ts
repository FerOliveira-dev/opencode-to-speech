import { Rpc as RpcRuntime } from "@opencode/plugin/rpc"

// Local-only JSON Schema contract shared by the server and the native GUI:
// Libra TTS read-aloud plus a resident Nemotron streaming dictation worker.

type Schema = Record<string, unknown>

const objectSchema = (properties: Record<string, Schema>, extra: Schema = {}): Schema =>
  ({ type: "object", properties, ...extra })

const exactObject = (properties: Record<string, Schema>, required: string[] = []): Schema =>
  objectSchema(properties, { ...(required.length ? { required } : {}), additionalProperties: false })

const emptySchema = exactObject({})

const stringSchema: Schema = { type: "string" }

const booleanSchema: Schema = { type: "boolean" }

const stringList: Schema = { type: "array", items: stringSchema }

const arrayOf = (item: Schema): Schema => ({ type: "array", items: item })

const messageError = exactObject({ message: stringSchema }, ["message"])

const missingKey = (key: string): Schema => exactObject({ [key]: stringSchema }, [key])

const voiceSettingsSchema = exactObject(
  {
    enabled: booleanSchema,
    dictationSounds: booleanSchema,
    stt: exactObject({
      nemotronGpu: { type: ["integer", "null"] },
      nemotronLanguage: stringSchema,
    }),
    tts: exactObject({
      voice: stringSchema,
      volume: { type: "number" },
      autoSpeak: booleanSchema,
      autoSpeakShortcut: stringSchema,
      libraStyle: stringSchema,
      libraLanguage: stringSchema,
      libraPace: stringSchema,
      libraSeed: { type: "number" },
      libraTemperature: { type: "number" },
      libraGap: { type: "number" },
      libraSampleText: stringSchema,
      libraGpu: { type: ["integer", "null"] },
    }),
  },
  ["enabled", "dictationSounds", "stt", "tts"],
)

const setupStatusSchema = exactObject(
  {
    supported: booleanSchema,
    libraReady: booleanSchema,
    nemotronReady: booleanSchema,
  },
  ["supported", "libraReady", "nemotronReady"],
)

const installStatusSchema = exactObject(
  {
    setup: setupStatusSchema,
    nemotronSupported: booleanSchema,
    job: exactObject(
      {
        component: stringSchema,
        phase: {
          type: "string",
          enum: ["idle", "running", "cancelling", "completed", "failed", "cancelled"],
        },
        message: stringSchema,
        details: stringSchema,
      },
      ["component", "phase", "message", "details"],
    ),
  },
  ["setup", "nemotronSupported", "job"],
)

const contentInputSchema = exactObject({ content: stringSchema }, ["content"])

const methods = {
    readVoiceConfig: { input: emptySchema, output: voiceSettingsSchema },
    writeVoiceConfig: { input: voiceSettingsSchema, output: emptySchema },

    localSetupStatus: { input: emptySchema, output: setupStatusSchema },
    localModelInstallStatus: { input: emptySchema, output: installStatusSchema },
    localModelInstall: {
      input: exactObject(
        { component: { type: "string", enum: ["libra", "nemotron"] } },
        ["component"],
      ),
      output: installStatusSchema,
      errors: { install_error: messageError },
    },
    localModelInstallCancel: { input: emptySchema, output: installStatusSchema },

    captureRuntime: {
      input: emptySchema,
      output: exactObject(
        {
          program: stringSchema,
          args: stringList,
          env: { type: "object", additionalProperties: stringSchema },
          resident: booleanSchema,
          revision: stringSchema,
        },
        ["program", "args"],
      ),
    },
    playbackRuntime: {
      input: emptySchema,
      output: exactObject(
        { platform: stringSchema, program: stringSchema, script: stringSchema },
        ["platform", "program", "script"],
      ),
    },

    assistantTurn: {
      input: exactObject({ threadID: stringSchema, replyID: stringSchema }, ["threadID", "replyID"]),
      output: exactObject({ replyID: stringSchema, resolved: booleanSchema }, ["replyID"]),
    },
    assistantText: {
      input: exactObject({ threadID: stringSchema, segmentID: stringSchema }, ["threadID", "segmentID"]),
      output: exactObject({ replyID: stringSchema, content: stringSchema }, ["replyID", "content"]),
      errors: { not_found: missingKey("segmentID") },
    },
    latestAssistantReply: {
      input: exactObject({ threadID: stringSchema }, ["threadID"]),
      output: exactObject({ replyID: stringSchema, replyText: stringSchema }, ["replyID", "replyText"]),
      errors: { not_found: missingKey("threadID") },
    },

    listLibraVoices: {
      input: emptySchema,
      output: exactObject(
        {
          presets: arrayOf(
            exactObject(
              {
                id: stringSchema,
                label: stringSchema,
                gender: stringSchema,
                language: stringSchema,
              },
              ["id"],
            ),
          ),
        },
        ["presets"],
      ),
    },
    listGpus: {
      input: emptySchema,
      output: exactObject(
        {
          gpus: arrayOf(
            exactObject(
              { index: { type: "integer" }, name: stringSchema, memoryMb: { type: "integer" } },
              ["index", "name"],
            ),
          ),
        },
        ["gpus"],
      ),
    },

    synthesizeReply: {
      input: contentInputSchema,
      output: exactObject(
        { audioData: stringSchema, voiceId: stringSchema, mediaType: stringSchema },
        ["audioData"],
      ),
      errors: { voice_error: messageError },
    },
    planReplySpeech: {
      input: contentInputSchema,
      output: exactObject({ blocks: stringList }, ["blocks"]),
      errors: { voice_error: messageError },
    },
    renderReplyChunk: {
      input: contentInputSchema,
      output: exactObject({ audioData: stringSchema, mediaType: stringSchema }, ["audioData", "mediaType"]),
      errors: { voice_error: messageError },
    },
    openReplyStream: {
      input: exactObject({ content: stringSchema, container: { type: "string", enum: ["wav"] } }, ["content"]),
      output: exactObject({ streamID: stringSchema, streamURL: stringSchema, empty: booleanSchema }, ["streamID", "streamURL"]),
      errors: { voice_error: messageError },
    },
    closeReplyStream: {
      input: exactObject({ streamID: stringSchema }, ["streamID"]),
      output: emptySchema,
    },
}

export const SpeechRpcContract = RpcRuntime.define({ id: "opencode-to-speech.rpc", methods, events: {} })
