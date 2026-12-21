// macOS uses a host-supervised PCM helper instead of its probing media URL
// player. Other platforms retain their existing native WAV URL backend.
// @ts-nocheck
import { errorMessage, type Runtime } from "./core"

export function createPcmPlayback(rt: Runtime) {
  let process: any = null
  let runtime: any
  let paused = false
  let generation = 0
  let nativeActive = false

  async function prepare(text: string) {
    runtime ??= await rt.rpc("playbackRuntime")
    return rt.rpc("speakPrepare", runtime.platform === "darwin" ? { text } : { text, format: "wav" }, { timeout: 20 })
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
      throw new Error("Não foi possível controlar o player PCM.")
    }
  }

  async function play(url: string, volume: number, onStarted: () => void): Promise<void> {
    const gen = ++generation
    runtime ??= await rt.rpc("playbackRuntime")
    if (gen !== generation) return
    if (runtime.platform !== "darwin") {
      // Preserve the existing native WAV URL backend on Linux and other hosts.
      // Only macOS replaces it with the local incremental PCM helper.
      nativeActive = true
      try {
        const playback = rt.S.Audio.PlayFileAsync(url, { volume })
        onStarted()
        if (paused) rt.S.Audio.Pause()
        const completed = await playback
        if (gen === generation && !completed) throw new Error("O player nativo não conseguiu reproduzir o streaming de áudio.")
      } finally {
        if (gen === generation) nativeActive = false
      }
      return
    }
    if (!rt.S.Process?.Spawn) throw new Error("O OpenCode não disponibilizou o processo supervisionado de áudio.")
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
        if (event.event === "error") failure = event.message || "Falha no player PCM."
      } catch { /* Ignore non-protocol process diagnostics. */ }
    })
    try {
      if (paused) pause(true)
      const exit = await current.WaitAsync()
      if (gen !== generation) return
      if (!complete || exit.code !== 0) throw new Error(failure || exit.error || `O player PCM terminou sem concluir o áudio (${exit.code ?? "sem código"}).`)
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
