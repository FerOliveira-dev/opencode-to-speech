import { readFileSync } from "node:fs"

// Real catalogs so fixtures exercise the same strings the plugin ships.
const catalogs = {
  en: JSON.parse(readFileSync(new URL("../../gui/locales/en.json", import.meta.url), "utf8")),
  "pt-BR": JSON.parse(readFileSync(new URL("../../gui/locales/pt-BR.json", import.meta.url), "utf8")),
}

/** A runtime-shaped i18n double backed by a bundled catalog for one locale. */
export function interfaceI18n(locale = "en") {
  const catalog = catalogs[locale] ?? catalogs.en
  return {
    locale: () => locale,
    t: (key, values) => {
      const text = catalog[key] ?? key
      if (!values) return text
      return text.replace(/\{\{(\w+)\}\}/g, (match, name) => values[name] === undefined ? match : String(values[name]))
    },
    changed: () => 0,
  }
}
