// @ts-nocheck
// Host-process lifecycle is exclusive to Nemotron, not to the GUI transport.
export function createNemotronSession(rt: any) {
  let resident: any = null, warm: Promise<any> | null = null, retiring: Promise<any> | null = null
  let connection: any = null, output: any = null
  let idleReady: any = null, idleFailed: any = null
  let stopAcknowledged = false
  let disposed = false, lifecycle = 0
  let recovery: { version: number; requested: boolean } | null = null
  function recover(version: number) {
    if (typeof task === "undefined" || !enabled() || version !== lifecycle) return
    if (recovery?.version === version) { recovery.requested = true; return }
    const request = { version, requested: false }
    recovery = request
    void (async () => {
      try {
        let attempt = 0
        while (enabled() && version === lifecycle) {
          await task.wait([1, 2, 4, 8, 16, 30][Math.min(attempt++, 5)])
          if (!enabled() || version !== lifecycle) return
          request.requested = false
          try {
            if (warm) await warm
            else await prepare()
            if (!request.requested && resident) return
          } catch { /* Keep retrying with capped backoff while this model is selected. */ }
        }
      } finally {
        if (recovery === request) recovery = null
      }
    })().catch(() => {})
  }
  let settingsKey = JSON.stringify(rt.settings.stt)
  const enabled = () => !disposed && rt.settings.enabled
  function retire(child: any) {
    child.Kill()
    const exit = child.WaitAsync().finally(() => { if (retiring === exit) retiring = null })
    retiring = exit
    return exit
  }
  function invalidate(message: string) {
    lifecycle++
    output = null
    idleFailed?.(new Error(message)); idleReady = null; idleFailed = null
    connection?.Disconnect()
    if (resident) retire(resident)
    resident = null; warm = null
  }
  function syncSettings() {
    const key = JSON.stringify(rt.settings.stt)
    const changed = key !== settingsKey || !enabled()
    settingsKey = key
    if (changed) invalidate("Motor desativado ou configuração alterada")
    if (enabled()) void prepare().catch(() => {})
    return changed
  }
  async function prepare() {
    const version = lifecycle
    if (idleReady && resident) resident.Write("status\n")
    const prepared = warm
    if (prepared) {
      const previous = await prepared
      // Flush a concurrently delivered exit notification before handing the
      // process back to capture; this does not query or restart the runtime.
      await Promise.resolve()
      if (disposed || version !== lifecycle || !enabled()) throw new Error("Configuração do ditado alterada")
      // Starting the microphone never replaces a healthy preloaded model.
      // Settings changes invalidate explicitly; updated scripts take effect
      // when the plugin reloads, not at the user's next capture.
      if (!previous.child || resident === previous.child) return previous
      if (warm === prepared) warm = null
    }
    if (disposed || version !== lifecycle) throw new Error("Configuração do ditado alterada")
    if (warm) return warm
    let owned: any = null
    const pending = (async () => {
      if (retiring) await retiring
      const runtime = await rt.rpc("captureRuntime", {}, { timeout: 90 })
      if (disposed || version !== lifecycle || !enabled()) throw new Error("Configuração do ditado alterada")
      if (!runtime.resident) return { runtime }
      const child = rt.S.Process.Spawn({ program: runtime.program, args: runtime.args, ...(runtime.env ? { env: runtime.env } : {}), stdin: "warm\n", keepStdin: true })
      owned = child; resident = child
      let exit: any
      const ready = new Promise<void>((resolve, reject) => {
        let readySeen = false
        connection = child.Output.Connect((stream, line) => {
          if (Array.isArray(stream) && line === undefined) [stream, line] = stream
          output?.(stream, line)
          if (stream === "stderr") return
          try {
            const event = JSON.parse(line)
            if (event.event === "stop-forwarded") stopAcknowledged = true
            if (event.event === "ready") { readySeen = true; resolve(); idleReady?.(); idleReady = null; idleFailed = null }
            if (event.event === "error") {
              const error = new Error(event.message)
              reject(error); idleFailed?.(error); idleReady = null; idleFailed = null
            }
          } catch { /* Ignore non-protocol output. */ }
        })
        exit = child.WaitAsync()
        if (typeof task !== "undefined") void (async () => {
          await task.wait(30)
          if (!readySeen && resident === child && !disposed) reject(new Error("O Nemotron não ficou pronto a tempo"))
        })()
        void exit.then(() => {
          if (resident === child) {
            resident = null; warm = null; connection?.Disconnect()
            idleFailed?.(new Error("O processo residente do Nemotron encerrou")); idleReady = null; idleFailed = null
            recover(version)
          }
          reject(new Error("O processo residente do Nemotron encerrou"))
        })
      })
      await ready
      return { runtime, child, exit }
    })().catch((error) => {
      if (warm === pending) warm = null
      if (owned && resident === owned) { retire(owned); resident = null; connection?.Disconnect() }
      recover(version)
      throw error
    })
    warm = pending
    return warm
  }
  function release() {
    output = null
    const prepared = warm
    if (!resident || !prepared || idleReady) return
    warm = new Promise<void>((resolve, reject) => { idleReady = resolve; idleFailed = reject }).then(() => prepared)
    void warm.catch(() => {})
    resident.Write("stop\n")
    const waiting = idleReady, child = resident
    if (typeof task !== "undefined") void (async () => {
      await task.wait(2)
      if (disposed || resident !== child || idleReady !== waiting) return
      child.Write("status\n")
      await task.wait(2)
      if (disposed || resident !== child || idleReady !== waiting) return
      // Acknowledged stop may still be finishing the full-utterance decoder.
      // Do not mistake legitimate finalization for a lost worker after 4 s.
      if (stopAcknowledged) {
        await task.wait(86)
        if (disposed || resident !== child || idleReady !== waiting) return
      }
      await retire(child)
      if (resident === child) {
        connection?.Disconnect(); resident = null; warm = null
        idleFailed?.(new Error("O Nemotron não confirmou o encerramento da captura. Tente iniciar novamente."))
        idleReady = null; idleFailed = null
      }
      if (enabled()) void prepare().catch(() => {})
    })().catch(() => { /* A failed recovery is reported by the next prepare. */ })
  }
  return {
    prepare, release, syncSettings,
    start() { stopAcknowledged = false; resident?.Write("start\n") },
    get resident() { return resident },
    set output(value: any) { output = value },
    cancel: release,
    dispose() { disposed = true; invalidate("Plugin encerrado") },
  }
}
