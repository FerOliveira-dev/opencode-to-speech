import { createNemotronSession } from "./session"
import { transcriptText } from "./protocol"

export const nemotronAdapter = {
  provider: "nemotron",
  label: "Nemotron local",
  createSession: createNemotronSession,
  transcriptText,
}
