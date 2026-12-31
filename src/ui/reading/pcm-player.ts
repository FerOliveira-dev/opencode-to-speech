// macOS uses a host-supervised PCM helper instead of its probing media URL
// player. Other platforms retain their existing native WAV URL backend.
// @ts-nocheck
import { errorMessage, type Runtime } from "../runtime.ts"

export function createPcmPlayback(rt: Runtime) {
  let process: any = null
  let runtime: any
  // The playback helper lives on the machine that runs the reading session's
  // server; keep one runtime per server instead of following the window.
  const runtimes = new Map<string, any>()
  let paused = false
  let generation = 0
  let nativeActive = false

  async function prepare(text: string, server?: string) {
    const key = server ?? ""
    if (!runtimes.has(key)) {
      runtimes.set(key, await rt.rpc("playbackRuntime", {}, server ? { server } : undefined))
    }
    runtime = runtimes.get(key)
    return rt.rpc("openReplyStream", runtime.platform === "darwin" ? { content: text } : { content: text, container: "wav" }, { ...(server ? { server } : {}), timeout: 20 })
  }

  function stop() {
    generation++
    if (nativeActive) {
      nativeActive = false
      rt.S.Audio.Stop()
    }
    const current = process
    process = null
    if (current) {
      try { current.Write(JSON.stringify({ command: "stop" }) + "\n") } catch {}
      try { current.Kill() } catch {}
    }
  }

  function pause(value: boolean) {
    paused = value
    if (nativeActive) {
      if (value) rt.S.Audio.Pause()
      else rt.S.Audio.Resume()
    }
    if (process && !process.Write(JSON.stringify({ command: value ? "pause" : "resume" }) + "\n")) {
      throw new Error(rt.i18n.t("errors.pcmControl"))
    }
  }

  async function play(url: string, volume: number, onStarted: () => void): Promise<void> {
    const gen = ++generation
    runtime ??= await rt.rpc("playbackRuntime")
    if (gen !== generation) return
    if (runtime.platform !== "darwin" && runtime.platform !== "linux") {
      // Windows uses the host player, whose audio clips support pause/resume.
      nativeActive = true
      try {
        const playback = rt.S.Audio.PlayFileAsync(url, { volume })
        onStarted()
        if (paused) pause(true)
        const completed = await playback
        if (gen === generation && !completed) throw new Error(rt.i18n.t("errors.nativePlayback"))
      } finally {
        if (gen === generation) nativeActive = false
      }
      return
    }
    if (!rt.S.Process?.Spawn) throw new Error(rt.i18n.t("errors.audioProcess"))
    const current = rt.S.Process.Spawn({
      program: runtime.program,
      args: [runtime.script, url, String(volume)],
      keepStdin: true,
    })
    process = current
    let complete = false
    let failure = ""
    let started = false
    const output = current.Output.Connect((_stream, line) => {
      if (gen !== generation) return
      try {
        const event = JSON.parse(line)
        if (event.event === "started" && !started) { started = true; onStarted() }
        if (event.event === "completed") complete = true
        if (event.event === "error") failure = event.message || rt.i18n.t("errors.pcm")
      } catch { /* Ignore non-protocol process diagnostics. */ }
    })
    try {
      if (paused) pause(true)
      const exit = await current.WaitAsync()
      if (gen !== generation) return
      if (!complete || exit.code !== 0) throw new Error(failure || exit.error || rt.i18n.t("errors.audioIncomplete", { code: exit.code ?? rt.i18n.t("errors.unknown") }))
    } catch (error) {
      if (gen === generation) throw new Error(errorMessage(error))
    } finally {
      output.Disconnect()
      if (process === current) process = null
      try { current.Kill() } catch {}
    }
  }

  return { prepare, play, stop, pause }
}
