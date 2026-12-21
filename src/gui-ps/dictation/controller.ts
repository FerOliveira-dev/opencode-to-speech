import type { Runtime } from "../core"
import { dictationTransport } from "../../stt/contracts"
import { createRecordedAudio } from "./transports/recorded-audio"
import { createStreaming } from "./transports/streaming"
import { nemotronAdapter } from "../../stt/nemotron/adapter"

export function createDictationController(rt: Runtime, recorded = createRecordedAudio(rt)) {
  const streaming = createStreaming(rt, recorded, nemotronAdapter)
  const useStreaming = () => !recorded.active() && (streaming.active() || dictationTransport(rt.settings.stt.provider) === "streaming")
  return {
    target: recorded.target,
    syncSettings: streaming.syncSettings,
    get state() { return useStreaming() ? streaming.state() : recorded.state },
    active: () => useStreaming() ? streaming.active() : recorded.active(),
    recording: () => useStreaming() ? streaming.recording() : recorded.recording(),
    toggle: (submit = false) => useStreaming() ? streaming.toggle(submit) : recorded.toggle(submit),
    finish: (submit: boolean) => useStreaming() ? streaming.stop(submit) : recorded.finish(submit),
    discard: () => useStreaming() ? streaming.discard() : recorded.discard(),
    retry: () => useStreaming() ? streaming.toggle() : recorded.retry(),
    dispose() { streaming.dispose(); recorded.dispose() },
  }
}
