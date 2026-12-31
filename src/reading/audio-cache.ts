/** Byte-bounded LRU cache owned by one plugin instance. */
export class AudioCache {
  private readonly entries = new Map<string, Buffer>()
  private total = 0

  private readonly capacity: number

  constructor(capacity: number) {
    this.capacity = capacity
  }

  get(key: string): Buffer | undefined {
    const cached = this.entries.get(key)
    if (cached === undefined) return undefined
    this.entries.delete(key)
    this.entries.set(key, cached)
    return cached
  }

  put(key: string, data: Buffer): void {
    if (this.entries.has(key) || data.byteLength > this.capacity) return
    this.entries.set(key, data)
    this.total += data.byteLength
    for (const [entryKey, entryValue] of this.entries) {
      if (this.total <= this.capacity) break
      this.entries.delete(entryKey)
      this.total -= entryValue.byteLength
    }
  }
}
