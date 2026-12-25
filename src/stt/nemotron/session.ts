// @ts-nocheck
// Host-process lifecycle is exclusive to Nemotron, not to the GUI transport.
export function createNemotronSession(rt: any, trace: (message: string) => void) {
  let resident: any = null, warm: Promise<any> | null = null, retiring: Promise<any> | null = null
  let connection: any = null, output: any = null
  let idleReady: any = null, idleFailed: any = null
  let disposed = false, lifecycle = 0
  let acquired = false
  let rpcEndpoint: any = null
  let settingsKey = JSON.stringify(rt.settings.stt)
  const enabled = () => !disposed && rt.settings.enabled && (acquired || rt.settings.stt.provider === "nemotron")
  function retire(child: any) {
    child.Kill()
    const exit = child.WaitAsync().finally(() => { if (retiring === exit) retiring = null })
    retiring = exit
    return exit
  }
  function invalidate(message: string) {
    lifecycle++
    output = null
    rpcEndpoint = null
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
      const runtime = await rt.rpc("captureRuntime", { engine: "nemotron" }, { timeout: 90 })
      if (disposed || version !== lifecycle) throw new Error("Configuração do ditado alterada")
      if (!runtime.revision || runtime.revision === previous.runtime.revision) return previous
      if (warm === prepared) {
        trace("worker revision changed; reloading before capture")
        const child = resident
        connection?.Disconnect(); resident = null; warm = null
        if (child) await retire(child)
      }
    }
    if (disposed || version !== lifecycle) throw new Error("Configuração do ditado alterada")
    if (warm) return warm
    let owned: any = null
    const pending = (async () => {
      if (retiring) await retiring
      const runtime = await rt.rpc("captureRuntime", { engine: "nemotron" }, { timeout: 90 })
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
            if (event.event === "ready") {
              if (event.rpc && typeof event.rpc === "object") rpcEndpoint = event.rpc
              readySeen = true; resolve(); idleReady?.(); idleReady = null; idleFailed = null
            }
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
            resident = null; warm = null; rpcEndpoint = null; connection?.Disconnect()
            idleFailed?.(new Error("O processo residente do Nemotron encerrou")); idleReady = null; idleFailed = null
          }
          reject(new Error("O processo residente do Nemotron encerrou"))
        })
      })
      await ready
      trace("model ready")
      return { runtime, child, exit }
    })().catch((error) => {
      if (warm === pending) warm = null
      if (owned && resident === owned) { retire(owned); resident = null; connection?.Disconnect() }
      throw error
    })
    warm = pending
    return warm
  }
  function release() {
    output = null
    const prepared = warm
    if (!resident || !prepared) return
    warm = new Promise<void>((resolve, reject) => { idleReady = resolve; idleFailed = reject }).then(() => prepared)
    void warm.catch(() => {})
    resident.Write("stop\n")
    const waiting = idleReady, child = resident
    if (typeof task !== "undefined") void (async () => {
      await task.wait(2)
      if (disposed || resident !== child || idleReady !== waiting) return
      trace("idle acknowledgement missing; probing worker"); child.Write("status\n")
      await task.wait(2)
      if (disposed || resident !== child || idleReady !== waiting) return
      trace("worker did not acknowledge idle; restarting after exit")
      await retire(child)
      if (resident === child) {
        connection?.Disconnect(); resident = null; warm = null; rpcEndpoint = null
        idleFailed?.(new Error("O Nemotron não confirmou o encerramento da captura. Tente iniciar novamente."))
        idleReady = null; idleFailed = null
      }
      if (enabled()) void prepare().catch(() => {})
    })().catch((error) => trace(`idle recovery failed: ${String(error?.message || error)}`))
  }
  async function acquire() {
    if (disposed || !rt.settings.enabled) throw new Error("O plugin de voz está desativado.")
    acquired = true
    settingsKey = JSON.stringify(rt.settings.stt)
    await prepare()
    if (!rpcEndpoint) throw new Error("O Nemotron residente não expôs o serviço de reconhecimento compartilhado.")
    return rpcEndpoint
  }
  async function waitIdle() {
    try { await warm } catch { /* A failed worker is reported by prepare(). */ }
  }
  function releaseAcquired() {
    acquired = false
    if (!enabled()) invalidate("Conversa por voz encerrada")
  }
  return {
    prepare, release, syncSettings, acquire, waitIdle, releaseAcquired,
    get resident() { return resident },
    set output(value: any) { output = value },
    cancel() { invalidate("Ditado cancelado") },
    dispose() { disposed = true; invalidate("Plugin encerrado") },
  }
}
