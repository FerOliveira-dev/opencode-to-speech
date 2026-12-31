/** Last, idempotent safety barrier. Semantic readings must already be resolved. */
export function sanitizeSpeechSeparators(text: string): string {
  return text
    .replace(/[_/\\@#~]+/g, " ")
    .replace(/(?<=[\p{L}\p{N}]):+(?=[\p{L}\p{N}])/gu, " ")
    .replace(/(?<=\p{L})\.(?=\p{L})/gu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim()
}
