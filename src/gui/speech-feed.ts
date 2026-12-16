/** Single-consumer text source. Cancellation also discards blocks not yet read. */
export class SpeechFeed implements AsyncIterableIterator<string> {
  private waiting: string[] = []
  private wake?: () => void
  private ended = false
  private error?: unknown
  cancelled = false;

  [Symbol.asyncIterator](): AsyncIterableIterator<string> { return this }
  push(text: string): void {
    if (this.ended || this.cancelled) return
    this.waiting.push(text)
    this.wake?.()
  }
  close(): void { this.ended = true; this.wake?.() }
  fail(error: unknown): void { this.error = error; this.waiting = []; this.close() }
  async next(): Promise<IteratorResult<string>> {
    while (!this.waiting.length && !this.ended && !this.cancelled) await new Promise<void>((resolve) => { this.wake = resolve })
    this.wake = undefined
    if (this.error) throw this.error
    const value = this.waiting.shift()
    return value === undefined ? { done: true, value: undefined } : { done: false, value }
  }
  async return(): Promise<IteratorResult<string>> {
    this.cancelled = true
    this.waiting = []
    this.wake?.()
    return { done: true, value: undefined }
  }
}
