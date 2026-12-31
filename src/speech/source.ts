import { speechEngine } from "./pronunciations.ts"
import { buildTokenPolicy } from "./policy.ts"
import { classifySpeechToken, letterListReading, tokenPieces, type SpeechTokenKind, type TokenPolicy } from "./tokens.ts"

export const ANGLE_IDENTIFIER = /^<([\p{L}_][\p{L}\p{N}_-]*)>$/u

/**
 * One lexical classification for prose and inline source, with language
 * policy injected. The policy comes from the shared policy module, so the
 * compatibility helpers and the symbol protection make the same decisions
 * as the main pipeline. A caller may inject a prepared policy (for example
 * one carrying its own normalizer) to share a single instance across passes.
 */
export function classifySpeechSource(text: string, normalize: (token: string) => string, language = "pt-BR", policy?: TokenPolicy): string {
  const engine = speechEngine(language)
  if (!engine) return text
  const shared = policy ?? buildTokenPolicy(engine, normalize)
  // The letter-list decision is one and lives here, with sequence context:
  // a sequence of lone letters is read by its names from the pack, and a
  // curated reading still wins. Extraction never spells.
  const listReading = letterListReading(text, shared)
  if (listReading !== undefined) return listReading
  let previous = ""
  let previousKind: SpeechTokenKind | undefined
  let previousSource = ""
  return tokenPieces(text, shared.rate).map((part) => {
    if (!part || /^\s+$/.test(part)) return part
    // The previous token's kind is part of the context the classifier gets,
    // and the PREVIOUS piece's full source is the numeric-role context: a
    // lone letter after a pure quantity is a unit symbol, but a version,
    // clock, decade or identifier that merely ends in a digit never creates
    // that context.
    const token = classifySpeechToken(part, shared, previous, previousKind, previousSource)
    previous = part.match(/[\p{L}\p{N}]+/gu)?.at(-1) ?? ""
    previousKind = token.kind
    previousSource = part
    return token.reading
  }).join("")
}