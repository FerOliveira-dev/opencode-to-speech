import { importBuild } from "./build-module.mjs"

// Loads src/index.ts as a real module so coverage maps back to the server
// source. External side effects (voice engines, model installation, session
// storage) are replaced by controllable globals.
export function serverStubs() {
  const relative = new Set([
    "./service", "./stt/remote/providers", "./tts", "./libra", "./stt/registry",
    "./stt/whisper/transcribe",
    "./local-setup", "./capture-runtime", "./local-model-install", "./gpus",
  ])
  const bare = new Set(["@opencode/plugin", "@opencode/plugin/rpc"])
  return {
    name: "server-stubs",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (bare.has(args.path) || relative.has(args.path)) return { path: args.path, namespace: "server-stub" }
        return undefined
      })
      build.onLoad({ filter: /.*/, namespace: "server-stub" }, (args) => ({
        contents: stub(args.path), loader: "js",
      }))
    },
  }
}

function stub(path) {
  const api = "globalThis.__serverTest"
  switch (path) {
    case "@opencode/plugin":
      return "export const Plugin = { define: (value) => value }"
    case "@opencode/plugin/rpc":
      return "export const Rpc = { define: (value) => value }"
    case "./service":
      return `
        const state = () => ${api}
        export const loadSettings = (ctx) => state().loadSettings ? state().loadSettings(ctx) : Promise.resolve(state().settings)
        export const saveSettings = (ctx, settings) => state().saveSettings ? state().saveSettings(ctx, settings) : Promise.resolve()
        export const lastAssistantText = (...args) => state().lastAssistantText ? state().lastAssistantText(...args) : null
        export const selectedAssistantText = (...args) => state().selectedAssistantText ? state().selectedAssistantText(...args) : null
        export const assistantTurnID = (...args) => state().assistantTurnID ? state().assistantTurnID(...args) : undefined
      `
    case "./stt/remote/providers":
      return `
        const state = () => ${api}
        export const GROQ_MODELS = [{ id: "groq-model", name: "Groq" }]
        export const listOpenRouterModels = () => state().listOpenRouterModels ? state().listOpenRouterModels() : Promise.resolve([{ id: "open-model", name: "Open" }])
        export const listLocalModels = (baseUrl) => state().listLocalModels ? state().listLocalModels(baseUrl) : Promise.resolve([])
      `
    case "./tts":
      return `
        const state = () => ${api}
        const call = (name, fallback) => (...args) => state()[name] ? state()[name](...args) : fallback(...args)
        export const cleanForSpeech = call("cleanForSpeech", (text) => text)
        export const synthesize = call("synthesize", async () => Buffer.from("audio"))
        export const splitForSpeech = call("splitForSpeech", (text) => text ? [text] : [])
        export const streamPreparedSpeech = call("streamPreparedSpeech", async (_text, _settings, write) => { write(Buffer.alloc(0)) })
        export const ttsMimeType = call("ttsMimeType", () => "audio/mpeg")
      `
    case "./libra":
      return `
        const state = () => ${api}
        const call = (name, fallback) => (...args) => state()[name] ? state()[name](...args) : fallback(...args)
        export const retainLibra = call("retainLibra", () => {})
        export const releaseLibra = call("releaseLibra", async () => {})
        export const stopLibra = call("stopLibra", async () => {})
        export const warmLibra = call("warmLibra", async () => {})
      `
    case "./stt/whisper/transcribe":
      return `
        const state = () => ${api}
        export const transcribeWhisperDetailed = (...args) => state().transcribeWhisperDetailed ? state().transcribeWhisperDetailed(...args) : Promise.resolve({ text: "transcribed", avgLogprob: -0.1, detectedLanguage: "pt", detectedProbability: 0.9 })
        export const transcribeWhisper = (...args) => state().transcribeWhisper ? state().transcribeWhisper(...args) : transcribeWhisperDetailed(...args).then((value) => value.text)
        export const warmWhisper = () => state().warmWhisper ? state().warmWhisper() : Promise.resolve()
        export const stopWhisper = () => state().stopWhisper ? state().stopWhisper() : Promise.resolve()
      `
    case "./stt/registry":
      return `
        const state = () => ${api}
        export const stopRecordedStt = () => state().stopRecordedStt ? state().stopRecordedStt() : Promise.resolve()
        export const warmSelectedStt = (settings) => state().warmSelectedStt ? state().warmSelectedStt(settings) : Promise.resolve()
        export const transcribeRecordedAudio = (...args) => state().transcribeRecordedAudio ? state().transcribeRecordedAudio(...args) : Promise.resolve("transcribed")
      `
    case "./local-setup":
      return `export const setupStatus = () => ${api}.setupStatus ? ${api}.setupStatus() : { supported: true, libraReady: true, whisperReady: true, nemotronReady: false }`
    case "./capture-runtime":
      return `export const captureRuntime = (...args) => ${api}.captureRuntime ? ${api}.captureRuntime(...args) : Promise.resolve({ program: "capture", args: [] })`
    case "./gpus":
      return `
        export const detectGpus = () => ${api}.detectGpus ? ${api}.detectGpus() : Promise.resolve([])
        export const resolveGpu = (gpu) => ${api}.resolveGpu ? ${api}.resolveGpu(gpu) : Promise.resolve(undefined)
        export const resolveGpuIndex = (gpu) => ${api}.resolveGpuIndex ? ${api}.resolveGpuIndex(gpu) : Promise.resolve(undefined)
        export const cudaDeviceEnv = (device) => ({ CUDA_VISIBLE_DEVICES: device.uuid || String(device.index) })
      `
    case "./local-model-install":
      return `
        export const createLocalModelInstaller = (...args) => {
          const state = () => globalThis.__serverTest
          if (state().createLocalModelInstaller) return state().createLocalModelInstaller(...args)
          if (state().installer) return state().installer
          return { snapshot: () => ({ setup: { supported: true, libraReady: false, whisperReady: false }, nemotronSupported: true, job: { component: "", phase: "idle", message: "", details: "" } }), start() {}, cancel() {}, dispose() {} }
        }
      `
    default:
      return "export {}"
  }
}

export function serverState(overrides = {}) {
  const state = {
    settings: {
      enabled: true,
      stt: { provider: "openrouter", openrouterModel: "open-model", groqModel: "groq-model", localModel: "local-model", localBaseUrl: "http://localhost:8000", language: "", prompt: "", temperature: 0, whisperGpu: null, nemotronGpu: null, nemotronLanguage: "auto" },
      tts: { engine: "libra", voice: "nina", rate: 1, volume: 100, autoSpeak: false, autoSpeakShortcut: "ctrl+alt+w", libraStyle: "", libraLanguage: "pt", libraPace: "", libraSeed: 1, libraTemperature: 0.5, libraGap: 0.3, libraSampleText: "teste", libraGpu: null },
    },
    saved: [],
    ...overrides,
  }
  state.loadSettings ??= async () => state.settings
  state.saveSettings ??= async (_ctx, next) => { state.saved.push(next); state.settings = next }
  globalThis.__serverTest = state
  return state
}

export async function loadServer(overrides = {}) {
  const state = serverState(overrides)
  const module = await importBuild({ entryPoints: ["src/index.ts"], plugins: [serverStubs()] })
  return { plugin: module.default, state }
}
