import { createNemotronSession } from "./session.ts"
import { transcriptText } from "./protocol.ts"

export const nemotronAdapter = {
  provider: "nemotron",
  label: "Nemotron local",
  createSession: createNemotronSession,
  transcriptText,
}
