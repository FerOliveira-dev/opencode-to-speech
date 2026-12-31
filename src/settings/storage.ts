import type { Plugin as PluginRuntime } from "@opencode/plugin"
import { normalizeSettings, type VoiceSettings } from "./schema.ts"

const STORAGE_KEY = "settings"

export function loadSettings(ctx: PluginRuntime.Context): Promise<VoiceSettings> {
  return ctx.storage.get(STORAGE_KEY).then((stored) => normalizeSettings(stored))
}

export async function saveSettings(ctx: PluginRuntime.Context, value: VoiceSettings): Promise<void> {
  const normalized = normalizeSettings(value)
  await ctx.storage.set(STORAGE_KEY, normalized as never)
}
