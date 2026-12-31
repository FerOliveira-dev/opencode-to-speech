/** Compatibility API. Token detection, classification and path policy live in tokens.ts. */
export {
  classifyPath, createRatePatterns, expandPaths, isPathLike, spokenPath, splitToken,
  separateRateIdentifier, splitRateList, decadePattern, LEAD_PUNCTUATION, TRAIL_PUNCTUATION,
} from "./tokens.ts"
export type { NomenclaturePack, PathKind, RatePatterns, SegmentRewriter } from "./tokens.ts"
