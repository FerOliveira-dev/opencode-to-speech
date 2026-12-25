// The voice model list must be the same catalog OpenCode itself uses for
// its model picker: GET /api/model on the routed server, which is built from
// the user's provider configuration (opencode.jsonc). Do not read or
// re-implement that configuration here; a wrong directory/server or a
// differently-shaped response must not silently drop config-defined
// providers such as llama-swap and llama.cpp.
export function conversationModels(models: any[]) {
  if (!Array.isArray(models)) return []
  return models.flatMap((model) => {
    if (!model || model.enabled === false) return []
    if (model.type && model.type !== "chat") return []
    const id = model.id || model.modelID || model.modelId
    const providerID = model.providerID || model.providerId
    if (!id || !providerID) return []
    const variants = Array.isArray(model.variants) ? model.variants
      : model.variants && typeof model.variants === "object" ? Object.keys(model.variants).map((key) => ({ id: key }))
      : []
    const none = variants.some((variant: any) => variant?.id === "none" || variant === "none")
    return [{
      value: `${providerID}/${id}`,
      label: `${model.name || id} · ${providerID}`,
      model: { providerID, modelID: id, ...(none ? { variant: "none" } : {}) },
    }]
  })
}

function foldFilter(value: string) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

// Filter the voice model choices by name, provider or id. Every word typed
// must appear somewhere in the option, so "claude sonnet" matches
// "Claude Sonnet 5.6 · github-copilot" regardless of case or accents.
export function filterConversationModels<T extends { value: string; label: string }>(options: T[], query: string): T[] {
  const terms = foldFilter(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return options
  return options.filter((option) => {
    const haystack = foldFilter(`${option.label} ${option.value}`)
    return terms.every((term) => haystack.includes(term))
  })
}

function responseModels(response: any): any[] | null {
  if (!response?.ok) return null
  const payload = response.json ?? response.data ?? response
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.data)) return payload.data
  if (Array.isArray(payload?.models)) return payload.models
  return null
}

export async function loadConversationModels(S: any) {
  let routed: any = null
  try { routed = S.Sessions?.Routed?.() } catch { routed = null }
  let fallbackDirectory: string | undefined
  try { fallbackDirectory = S.Composer?.Directory?.() } catch { fallbackDirectory = undefined }
  const server = routed?.serverId || "local"
  const directory = routed?.directory || fallbackDirectory
  const attempts: { url: string; opts: any }[] = [
    {
      url: `${server === "local" ? "local:" : ""}/api/model`,
      opts: { timeout: 30, ...(directory ? { directory } : {}), ...(server !== "local" ? { server } : {}) },
    },
  ]
  // If the routed location answers with an empty catalog (for example a
  // location whose provider registry is still loading, or a directory that
  // shadows the global config), fall back to the plain local catalog so the
  // list still matches the configuration file.
  if (directory || server !== "local") {
    attempts.push({ url: "local:/api/model", opts: { timeout: 30 } })
    if (server !== "local") attempts.push({ url: "/api/model", opts: { timeout: 30, server } })
  }
  let lastError: unknown = null
  for (const attempt of attempts) {
    try {
      const response = await S.Server.RequestAsync("GET", attempt.url, undefined, attempt.opts)
      const data = responseModels(response)
      if (data) {
        const options = conversationModels(data)
        if (options.length || attempt === attempts[attempts.length - 1]) return options
        lastError = null
      } else {
        lastError = new Error("Não foi possível carregar os modelos da conversa por voz.")
      }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Não foi possível carregar os modelos da conversa por voz.")
}
