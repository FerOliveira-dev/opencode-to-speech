import { importBuild } from "./build-module.mjs"

// Loads src/index.ts as a real module so coverage maps back to the server
// source. External side effects (voice engines, model installation, session
// storage) are replaced by controllable globals.
export function serverStubs() {
  const relative = new Set([
    "./settings/storage", "./sessions/messages", "./reading/synthesis",
    "./reading/libra", "./models/status", "./models/install",
    "./dictation/nemotron/runtime", "./platform/gpus",
  ])
  const bare = new Set(["@opencode/plugin", "@opencode/plugin/rpc"])
  const normalize = (path) => path.replace(/^\.\.\//, "./").replace(/\.ts$/, "")
  return {
    name: "server-stubs",
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        const path = normalize(args.path)
        if (bare.has(args.path) || relative.has(path)) return { path, namespace: "server-stub" }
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
    case "./settings/storage":
      return `
        const state = () => ${api}
        export const loadSettings = (ctx) => state().loadSettings ? state().loadSettings(ctx) : Promise.resolve(state().settings)
        export const saveSettings = (ctx, settings) => state().saveSettings ? state().saveSettings(ctx, settings) : Promise.resolve()
      `
    case "./sessions/messages":
      return `
        const state = () => ${api}
        export const lastAssistantText = (...args) => state().lastAssistantText ? state().lastAssistantText(...args) : null
        export const selectedAssistantText = (...args) => state().selectedAssistantText ? state().selectedAssistantText(...args) : null
        export const assistantTurnID = (...args) => state().assistantTurnID ? state().assistantTurnID(...args) : undefined
      `
    case "./reading/synthesis":
      return `
        const state = () => ${api}
        const call = (name, fallback) => (...args) => state()[name] ? state()[name](...args) : fallback(...args)
        export const cleanForSpeech = call("cleanForSpeech", (text) => text)
        export const synthesize = call("synthesize", async () => Buffer.from("audio"))
        export const splitForSpeech = call("splitForSpeech", (text) => text ? [text] : [])
        export const streamPreparedSpeech = call("streamPreparedSpeech", async (_text, _settings, write) => { write(Buffer.alloc(0)) })
        export const ttsMimeType = call("ttsMimeType", () => "audio/wav")
      `
    case "./reading/libra":
      return `
        const state = () => ${api}
        const call = (name, fallback) => (...args) => state()[name] ? state()[name](...args) : fallback(...args)
        export const retainLibra = call("retainLibra", () => {})
        export const releaseLibra = call("releaseLibra", async () => {})
        export const stopLibra = call("stopLibra", async () => {})
        export const warmLibra = call("warmLibra", async () => {})
      `
    case "./models/status":
      return `export const setupStatus = () => ${api}.setupStatus ? ${api}.setupStatus() : { supported: true, libraReady: true, nemotronReady: false }`
    case "./dictation/nemotron/runtime":
      return `export const nemotronRuntime = (settings) => ${api}.captureRuntime ? ${api}.captureRuntime(settings) : Promise.resolve({ program: "capture", args: [] })`
    case "./platform/gpus":
      return `
        export const detectGpus = () => ${api}.detectGpus ? ${api}.detectGpus() : Promise.resolve([])
        export const resolveGpu = (gpu) => ${api}.resolveGpu ? ${api}.resolveGpu(gpu) : Promise.resolve(undefined)
        export const resolveGpuIndex = (gpu) => ${api}.resolveGpuIndex ? ${api}.resolveGpuIndex(gpu) : Promise.resolve(undefined)
        export const cudaDeviceEnv = (device) => ({ CUDA_VISIBLE_DEVICES: device.uuid || String(device.index) })
      `
    case "./models/install":
      return `
        export const createLocalModelInstaller = (...args) => {
          const state = () => globalThis.__serverTest
          if (state().createLocalModelInstaller) return state().createLocalModelInstaller(...args)
          if (state().installer) return state().installer
          return { snapshot: () => ({ setup: { supported: true, libraReady: false, nemotronReady: false }, nemotronSupported: true, job: { component: "", phase: "idle", message: "", details: "" } }), start() {}, cancel() {}, dispose() {} }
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
      dictationSounds: true,
      stt: { nemotronGpu: null, nemotronLanguage: "auto" },
      tts: {
        voice: "aliya", volume: 90, autoSpeak: true, autoSpeakShortcut: "ctrl+alt+w",
        libraStyle: "", libraLanguage: "pt", libraPace: "", libraSeed: 0,
        libraTemperature: 0.5, libraGap: 0.3, libraSampleText: "teste", libraGpu: null,
      },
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
