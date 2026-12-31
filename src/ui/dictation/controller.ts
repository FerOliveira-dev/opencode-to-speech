import type { Runtime } from "../runtime.ts"
import { chatTarget } from "./chat-text.ts"
import { createStreaming } from "./streaming.ts"
import { nemotronAdapter } from "../../dictation/nemotron/adapter.ts"

// Dictation is streaming-only: the resident Nemotron worker listens to the
// microphone continuously; there is no recorded file path.
export function createDictationController(rt: Runtime) {
  const streaming = createStreaming(rt, nemotronAdapter)
  return {
    target: () => chatTarget(rt.S),
    syncSettings: () => streaming.syncSettings(),
    get state() { return streaming.state() },
    active: () => streaming.active(),
    recording: () => streaming.recording(),
    toggle: (submit = false) => streaming.toggle(submit),
    finish: (submit: boolean) => streaming.stop(submit),
    discard: () => streaming.discard(),
    retry: () => streaming.toggle(),
    dispose: () => streaming.dispose(),
  }
}

export type Dictation = ReturnType<typeof createDictationController>
