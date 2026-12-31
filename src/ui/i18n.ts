import catalogEn from "../../gui/locales/en.json" with { type: "json" }
import catalogPtBR from "../../gui/locales/pt-BR.json" with { type: "json" }

const catalogs: Record<string, Record<string, string>> = { en: { ...catalogEn }, "pt-BR": { ...catalogPtBR } }
const fallback: Record<string, string> = catalogEn
const bundled = new Set(Object.keys(fallback))

/**
 * The host exposes the interface language as `I18n.Locale()` returning a
 * LocaleInfo ({ id, tag, name, direction }); older doubles may answer with a
 * plain string from `locale()`. Normalize both to a BCP 47 tag.
 */
export function localeTag(locale: unknown): string {
  if (typeof locale === "string") return locale.trim()
  if (locale && typeof locale === "object") {
    for (const field of ["tag", "id", "locale", "language", "code"] as const) {
      const value = (locale as Record<string, unknown>)[field]
      if (typeof value === "string" && value.trim()) return value.trim()
    }
  }
  return ""
}

export function interfaceLanguage(locale: unknown): string {
  const tag = localeTag(locale).toLowerCase()
  return /^pt(?:[-_]|$)/i.test(tag) ? "pt-BR" : "en"
}

/** The I18n service: the lazy services map first, GetService as a fallback. */
export function resolveI18n(ctx: any, S: any): any {
  try { if (S?.I18n) return S.I18n } catch { /* Lazy map may throw on access. */ }
  try { if (typeof ctx?.GetService === "function") return ctx.GetService("I18n") } catch { /* Optional. */ }
  return undefined
}

/** `Locale()` (LocaleInfo) when present, `locale()` (string) otherwise. */
export function hostLocale(I18n: any): unknown {
  try {
    if (typeof I18n?.Locale === "function") return I18n.Locale()
    if (typeof I18n?.locale === "function") return I18n.locale()
  } catch { /* Unavailable host service. */ }
  return ""
}

/**
 * Use the host catalog for the interface language. The bundled catalogs are
 * the fallback for hosts without I18n or with an unsupported language.
 */
export function translateWith(I18n: any, key: string, values?: Record<string, string | number>): string {
  const language = interfaceLanguage(hostLocale(I18n))
  let text: string | undefined
  try {
    const host = typeof I18n?.T === "function" ? I18n.T(key, values) : undefined
    if (typeof host === "string" && host !== key) text = host
  } catch { /* Unavailable host service uses the bundled catalog. */ }
  const mine = catalogs[language][key] ?? (bundled.has(key) ? fallback[key] : undefined)
  // The host I18n.T falls back to locales/en.json when the interface language
  // has no catalog file of its own. Prefer our bundled copy whenever the host
  // handed us the English text while the interface speaks another language.
  if (text === undefined || (language !== "en" && mine !== undefined && text === fallback[key])) text = mine
  if (text === undefined) return key
  // Interpolate here too: the host catalog may return a raw template without
  // applying params, and re-substituting an already-filled string is a no-op.
  return text.replace(/\{\{(\w+)\}\}/g, (match, name) => {
    const value = values?.[name]
    return value === undefined ? match : String(value)
  })
}

export function translate(target: any, key: string, values?: Record<string, string | number>): string {
  return translateWith(target?.I18n ?? target, key, values)
}

/** Invalidate the existing runtime signal when the host locale changes. */
export function installLocaleInvalidation(I18n: any, signal: { Version: () => number; Fire: () => void }): () => void {
  let current = localeTag(hostLocale(I18n))
  const changed = () => {
    const next = localeTag(hostLocale(I18n))
    if (next === current) return
    current = next
    signal.Fire()
  }
  let connection: { Disconnect(): void } | undefined
  try { connection = I18n?.Changed?.Connect(changed) } catch { /* Optional service. */ }
  return () => { try { connection?.Disconnect() } catch { /* Already closed. */ } }
}
