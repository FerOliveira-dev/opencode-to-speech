import { hasPortugueseWordShape } from "./lang/pt"

type WordRecognizer = (text: string) => boolean

// Register each language's own rules here, never a Portuguese fallback.
// Languages without a module retain their existing speech preparation.
const recognizers: Record<string, WordRecognizer | undefined> = {
  pt: hasPortugueseWordShape,
}

/** Select word recognition for the requested language, independently of pronunciation tables. */
export function wordRecognizer(language: string): WordRecognizer | undefined {
  const locale = language.trim().toLowerCase().replace(/_/g, "-")
  if (!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/.test(locale)) return undefined
  return Object.hasOwn(recognizers, locale.split("-")[0]) ? recognizers[locale.split("-")[0]] : undefined
}
