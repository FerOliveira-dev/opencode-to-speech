// @ts-nocheck
// Bridge to OpenCode Desktop's plugin script runtime (contract 1.21).
// Desktop publishes @opencode/plugin and @opencode/ui inside its own VM, so
// these modules have no local type declarations and are bundled as externals.

import { DEFAULT_SETTINGS, normalizeSettings, type VoiceSettings } from "../settings"

export const plugin: any = require("@opencode/plugin")
export const ui: any = require("@opencode/ui")

export interface Runtime {
  ctx: any
  S: any
  sig: any
  settings: VoiceSettings
  viewport: { width: number; height: number }
  settingsOpenUntil: number
  markSettingsVisible(): void
  refresh(): void
  rpc(method: string, input?: any, opts?: { timeout?: number; server?: string; directory?: string }): Promise<any>
  loadSettings(): Promise<void>
  saveSettings(next: VoiceSettings): Promise<boolean>
  patch(patch: { enabled?: boolean; stt?: Partial<VoiceSettings["stt"]>; tts?: Partial<VoiceSettings["tts"]> }): Promise<void>
  toastError(title: string, description?: string): void
  toast(title: string): void
  hold(held: boolean): void
  afterSettings?: (previous: VoiceSettings, next: VoiceSettings) => void
}

export function defaults(): VoiceSettings {
  return normalizeSettings({ ...DEFAULT_SETTINGS, stt: { ...DEFAULT_SETTINGS.stt }, tts: { ...DEFAULT_SETTINGS.tts } })
}

export async function base64ToBytes(text: string, signal?: AbortSignal): Promise<Uint8Array> {
  // The plugin VM runs on the UI thread. Bound both atob and the byte-copy
  // loop, and yield between blocks so large clips cannot monopolize a frame.
  signal?.throwIfAborted()
  const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4) - padding)
  const chunkSize = 4096 // Multiple of four: each slice is complete Base64.
  let written = 0
  for (let offset = 0; offset < text.length; offset += chunkSize) {
    await task.wait()
    signal?.throwIfAborted()
    const binary = atob(text.slice(offset, offset + chunkSize))
    for (let index = 0; index < binary.length; index++) bytes[written++] = binary.charCodeAt(index)
  }
  return bytes
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(offset, offset + chunk)) as any)
  }
  return btoa(binary)
}

export function errorMessage(error: unknown): string {
  if (!error) return "Erro desconhecido"
  if (typeof error === "string") return error
  const value = error as any
  if (typeof value.message === "string" && value.message) return value.message
  if (value.data && typeof value.data.message === "string") return value.data.message
  if (typeof value.error === "string" && value.error) return value.error
  if (value.error && typeof value.error.message === "string") return value.error.message
  try {
    return JSON.stringify(value).slice(0, 300)
  } catch {
    return String(value)
  }
}

export function createRuntime(ctx: any): Runtime {
  const S = ctx.services
  const sig = ctx.CreateSignal()
  let saveChain: Promise<unknown> = Promise.resolve()
  let settingsLoop = false
  const rt: Runtime = {
    ctx,
    S,
    sig,
    settings: defaults(),
    viewport: { width: 0, height: 0 },
    settingsOpenUntil: 0,
    markSettingsVisible() {
      // A settings page has no "left" event; a short heartbeat keeps the overlay
      // hidden while the page is drawn and restores it once the visit ends.
      rt.settingsOpenUntil = Date.now() + 600
      if (settingsLoop) return
      settingsLoop = true
      try {
        task.spawn(async () => {
          try {
            while (Date.now() < rt.settingsOpenUntil + 120) {
              await task.wait(0.25)
              if (Date.now() < rt.settingsOpenUntil) rt.refresh()
            }
          } finally {
            settingsLoop = false
            rt.refresh()
          }
        })
      } catch {
        settingsLoop = false
      }
    },
    refresh() {
      try {
        sig.Fire()
      } catch {
        // A signal fired during teardown must not break handlers.
      }
    },
    async rpc(method: string, input?: any, opts?: { timeout?: number; server?: string; directory?: string }) {
      const response = await S.Server.RpcAsync("opencode-to-speech.rpc", method, input ?? {}, opts || undefined)
      if (!response || !response.ok) {
        const detail = response ? response.error || response.text || response.json : "sem resposta"
        throw new Error(typeof detail === "string" ? detail : errorMessage(detail))
      }
      return response.json ? response.json.output : undefined
    },
    async loadSettings() {
      try {
        const loaded = await rt.rpc("getSettings")
        if (loaded) {
          rt.settings = normalizeSettings(loaded)
          rt.refresh()
        }
      } catch {
        // keep defaults when the sidecar is not ready yet
      }
    },
    saveSettings(next: VoiceSettings) {
      const normalized = normalizeSettings(next)
      const previous = rt.settings
      rt.settings = normalized
      rt.refresh()
      if (rt.afterSettings) rt.afterSettings(previous, normalized)
      const run = async (): Promise<boolean> => {
        try {
          await rt.rpc("setSettings", normalized)
          return true
        } catch (error) {
          if (rt.settings === normalized) {
            rt.settings = previous
            rt.refresh()
          }
          rt.toastError(`Could not save voice settings: ${errorMessage(error)}`)
          return false
        }
      }
      const pending = saveChain.then(run, run)
      saveChain = pending.then(() => undefined, () => undefined)
      return pending
    },
    async patch(patch) {
      const current = rt.settings
      await rt.saveSettings({
        enabled: patch.enabled ?? current.enabled,
        stt: { ...current.stt, ...(patch.stt ?? {}) },
        tts: { ...current.tts, ...(patch.tts ?? {}) },
      })
    },
    toastError(title: string, description?: string) {
      try {
        S.Toast.Error(title, description)
      } catch {
        // toast unavailable
      }
    },
    toast(title: string) {
      try {
        S.Toast.Info(title)
      } catch {
        // toast unavailable
      }
    },
    hold() {},
  }
  return rt
}
