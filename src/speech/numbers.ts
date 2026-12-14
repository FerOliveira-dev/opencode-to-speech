/** PT-BR accepts grouped thousands and either comma or dot decimals. */
export const QUANTITY_SOURCE = String.raw`[-+]?(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)`

export function normalizedQuantity(value: string): string {
  return /^[-+]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(value)
    ? value.replace(/\./g, "")
    : value.replace(".", ",")
}

/** Leave versions, IP addresses, dates and identifiers to their own rules. */
export function normalizeStandaloneNumbers(text: string): string {
  return text.replace(
    /(?<![\p{L}\p{N}_./:])[-+]?\d+(?:[.,]\d+)+(?![\p{L}\p{N}_/:]|[.,]\d)/gu,
    (number) => {
      const octets = number.split(".")
      if (octets.length === 4 && octets.every((part) => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return number
      return /^[-+]?(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+[.,]\d+)$/.test(number)
        ? normalizedQuantity(number)
        : number
    },
  )
}
