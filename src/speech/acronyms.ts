import { buildTokenPolicy } from "./policy.ts"
import { shapeLetterRuns } from "./lexical.ts"
import { HTTP_STATUS_PATTERN, httpStatusReading } from "./tokens.ts"
import { rewriteUncuratedSource } from "./pronunciations.ts"
import type { SpeechEngine } from "./pronunciations.ts"
import type { SpeechRuleOptions } from "./types.ts"

/**
 * The documented opt-in HTTP status expansion. The reading is the one
 * canonical definition (digit name + configured letter name from the pack,
 * never a hardcoded label), and the canonical whole-word query keeps
 * curated tokens and phrases out of it — an explicit reading is never
 * re-decomposed by this pass.
 */
export function expandHttpStatus(text: string, engine: SpeechEngine): string {
  return rewriteUncuratedSource(text, engine, HTTP_STATUS_PATTERN, (match) => httpStatusReading(match[0], engine.pack) ?? match[0])
}

/**
 * Word-level entry point for the acronym rules. The letter decision is the one
 * shared shape pass (see `shapeLetterRuns` in lexical.ts), which delegates
 * phrase priority to the canonical dictionary table before reading any run:
 * a curated phrase is never decomposed here, so its pronunciation survives
 * this pass. The helper keeps its public signature and only adds the
 * documented, opt-in HTTP status expansion.
 */
export function applyAcronyms(text: string, engine: SpeechEngine, options: SpeechRuleOptions = {}): string {
  // The engine IS the selection: the policy reads the pack's lexical data,
  // never the (vestigial) language option.
  const shaped = shapeLetterRuns(text, buildTokenPolicy(engine))
  if (!options.httpStatus) return shaped
  return expandHttpStatus(shaped, engine)
}
