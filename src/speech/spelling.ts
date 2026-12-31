import type { PronunciationPack } from "./pronunciations.ts"

/** Spoken name for one letter or digit, using the names from the language pack. */
export function speakCharacter(character: string, pack: PronunciationPack): string {
  return pack.digits[character] ?? pack.letters[character.toUpperCase()] ?? character
}

/** Shared spelling routine for acronyms and literal identifiers. */
export function spellLetters(text: string, pack: PronunciationPack): string {
  return [...text].map((character) => speakCharacter(character, pack)).join(" ")
}
