import { execFile } from "node:child_process"

export interface GpuInfo {
  index: number
  /** CUDA device UUID; uniquely identifies the physical GPU across enumeration orders. */
  uuid?: string
  name: string
  memoryMb?: number
}

const QUERY = ["--query-gpu=index,uuid,name,memory.total", "--format=csv,noheader,nounits"]
const UUID_PATTERN = /^(?:GPU|MIG)-[0-9A-Za-z-]+$/

export function parseGpusOutput(output: string): GpuInfo[] {
  const gpus: GpuInfo[] = []
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const parts = line.split(",").map((part) => part.trim())
    const index = Number(parts[0])
    if (!Number.isInteger(index) || index < 0) continue
    let rest = parts.slice(1)
    let uuid: string | undefined
    if (rest[0] && UUID_PATTERN.test(rest[0])) {
      uuid = rest[0]
      rest = rest.slice(1)
    }
    let nameParts = rest
    let memoryMb: number | undefined
    const last = nameParts.at(-1)
    if (nameParts.length > 1 && last !== undefined && /^\d+(?:\.\d+)?$/.test(last)) {
      const memory = Number(last)
      if (Number.isFinite(memory) && memory > 0) {
        memoryMb = Math.round(memory)
        nameParts = nameParts.slice(0, -1)
      }
    }
    const name = nameParts.join(", ").trim() || `GPU ${index}`
    gpus.push({ index, ...(uuid === undefined ? {} : { uuid }), name, ...(memoryMb === undefined ? {} : { memoryMb }) })
  }
  return gpus
}

/** Lists NVIDIA GPUs on Linux; unsupported platforms or missing drivers yield none. */
export function detectGpus(): Promise<GpuInfo[]> {
  if (process.platform !== "linux") return Promise.resolve([])
  return new Promise((resolve) => {
    execFile("nvidia-smi", QUERY, { timeout: 3000, windowsHide: true }, (error, stdout) => {
      if (error) {
        resolve([])
        return
      }
      resolve(parseGpusOutput(String(stdout)))
    })
  })
}

/**
 * Resolves a configured nvidia-smi GPU index to the detected physical device.
 * Automatic selection, a single-GPU machine, an undetectable driver or a stale
 * index all fall back to the default device instead of breaking the worker.
 */
export async function resolveGpu(
  gpu: number | null | undefined,
  detect: () => Promise<GpuInfo[]> = detectGpus,
): Promise<GpuInfo | undefined> {
  if (typeof gpu !== "number" || !Number.isInteger(gpu) || gpu < 0) return undefined
  let gpus: GpuInfo[]
  try { gpus = await detect() } catch { return undefined }
  if (gpus.length <= 1) return undefined
  return gpus.find((info) => info.index === gpu)
}

export async function resolveGpuIndex(
  gpu: number | null | undefined,
  detect: () => Promise<GpuInfo[]> = detectGpus,
): Promise<number | undefined> {
  const device = await resolveGpu(gpu, detect)
  return device?.index
}

/**
 * Environment variables that pin CUDA to the selected physical GPU. The UUID
 * is exact regardless of CUDA's enumeration order; numeric fallback is only
 * for drivers that omit UUIDs and aligns with nvidia-smi via PCI bus order.
 */
export function cudaDeviceEnv(device: GpuInfo): Record<string, string> {
  if (device.uuid) return { CUDA_VISIBLE_DEVICES: device.uuid }
  return { CUDA_VISIBLE_DEVICES: String(device.index), CUDA_DEVICE_ORDER: "PCI_BUS_ID" }
}

