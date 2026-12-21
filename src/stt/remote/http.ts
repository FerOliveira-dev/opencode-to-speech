export class SttError extends Error {}

export async function transcriptionError(response: Response): Promise<SttError> {
  let body = ""
  try { body = await response.text() } catch { /* Preserve status if body is unreadable. */ }
  let message = body.slice(0, 400)
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>
    const nested = parsed.error as Record<string, unknown> | undefined
    if (typeof nested?.message === "string") message = nested.message
    else if (typeof parsed.message === "string") message = parsed.message
  } catch { /* Keep the raw body. */ }
  return new SttError(`STT request failed (${response.status}): ${message}`)
}
