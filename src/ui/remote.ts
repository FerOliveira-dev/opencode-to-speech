// @ts-nocheck
// Remote-session guard: the server half of the plugin — settings storage,
// synthesis, the audio stream — runs on the machine that hosts the OpenCode
// server the window talks to. A window routed to another machine has no
// server half there, so every voice feature stands down instead of failing
// with an opaque RPC error. Detection trusts the Servers service
// (`ServerRef.local`: the app's own server or a loopback connection) and
// falls back to the server id: anything that is not the app's own server key
// is a connection to another machine.

const LOCAL_SERVER_KEYS = new Set(["local", "sidecar"])

function normalizeID(serverID: unknown): string {
  return typeof serverID === "string" ? serverID.trim() : ""
}

/** True when the given server id runs on another machine. */
export function isServerRemote(S: any, serverID: unknown): boolean {
  const id = normalizeID(serverID)
  if (!id || LOCAL_SERVER_KEYS.has(id)) return false
  try {
    const ref = S?.Servers?.get?.(id)
    if (ref && typeof ref.local === "boolean") return !ref.local
  } catch { /* The Servers service is optional on older hosts. */ }
  return true
}

/** The server id the window works against: routed session first, then the active tab. */
export function currentServerID(S: any): string {
  try {
    const routed = S?.Sessions?.Routed?.()
    if (routed?.id) return normalizeID(routed.serverId)
    const tab = S?.Tabs?.List?.().find((item: any) => item.active)
    return normalizeID(tab?.server)
  } catch { /* Optional host services. */ }
  return ""
}

/** True when the window's current session or tab runs on another machine. */
export function isRemoteSession(S: any): boolean {
  return isServerRemote(S, currentServerID(S))
}

/** True when an RPC call would reach another machine: explicit target first, else the window's server. */
export function rpcReachesRemote(S: any, opts?: { server?: string }): boolean {
  const explicit = normalizeID(opts?.server)
  if (explicit) return isServerRemote(S, explicit)
  return isRemoteSession(S)
}

/**
 * Subscribe to server events with the widest scope the host allows. A local
 * plugin receives every server's events through `{ server: "*" }`; a plugin
 * loaded from a remote server may only subscribe to events from its own
 * server, so the wildcard is rejected there. Fall back to the default scope
 * and skip the subscription entirely when neither is available.
 */
export function onServerEvents(S: any, prefix: string, callback: (event: any) => void): { Disconnect(): void } | null {
  for (const options of [{ server: "*" }, undefined]) {
    try {
      const signal = options ? S?.Server?.OnEvent?.(prefix, options) : S?.Server?.OnEvent?.(prefix)
      if (signal && typeof signal.Connect === "function") return signal.Connect(callback)
      return null
    } catch { /* Narrow the scope and retry once. */ }
  }
  return null
}