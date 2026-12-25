export type ModelComponent = "libra" | "whisper" | "nemotron"

export const LOCAL_MODELS = {
  libra: { title: "Modelo Libra TTS", description: "Leitura em voz alta, com oito vozes. Cerca de 1 GB de modelos, além das dependências.", ready: "libraReady" },
  whisper: { title: "Modelo Whisper", description: "Large V3 Turbo Q5: transcreve após gravar. Modelo de 547 MiB, além do runtime.", ready: "whisperReady" },
  nemotron: { title: "Modelo Nemotron", description: "Checkpoint oficial NVIDIA 0,6B (cerca de 2,55 GB), com PyTorch e Transformers. Linux: CUDA. Mac Apple Silicon: MPS quando disponível, senão CPU. Pontuação final local.", ready: "nemotronReady" },
} as const

export function installActive(phase?: string) {
  return phase === "running" || phase === "cancelling"
}
