// Model metadata shared by installation and native settings controls.
export type ModelComponent = "libra" | "nemotron"

export const LOCAL_MODELS = {
  libra: {
    title: "Modelo Libra TTS",
    description: "Leitura em voz alta, com oito vozes. Cerca de 1 GB de modelos, além das dependências.",
    ready: "libraReady",
  },
  nemotron: {
    title: "Modelo Nemotron",
    description: "Checkpoint oficial NVIDIA 0,6B (cerca de 2,55 GB), com PyTorch e Transformers. Linux: CUDA. Mac Apple Silicon: MPS quando disponível, senão CPU. Ditado contínuo em streaming com pontuação final local.",
    ready: "nemotronReady",
  },
} as const

export function installActive(phase?: string): boolean {
  return phase === "running" || phase === "cancelling"
}
