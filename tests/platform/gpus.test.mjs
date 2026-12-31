import assert from "node:assert/strict"
import { test } from "node:test"
import { cudaDeviceEnv, parseGpusOutput, resolveGpu, resolveGpuIndex } from "../../src/platform/gpus.ts"

const TWO_GPUS = [
  { index: 0, uuid: "GPU-00000000-0000-0000-0000-000000000000", name: "NVIDIA GeForce RTX 4090", memoryMb: 24576 },
  { index: 1, uuid: "GPU-11111111-1111-1111-1111-111111111111", name: "NVIDIA GeForce RTX 3090", memoryMb: 24576 },
]

test("nvidia-smi output parses GPU indexes, UUIDs, names and optional memory", () => {
  assert.deepEqual(
    parseGpusOutput("0, GPU-00000000-0000-0000-0000-000000000000, NVIDIA GeForce RTX 4090, 24564\n1, GPU-11111111-1111-1111-1111-111111111111, NVIDIA GeForce RTX 3090, 24576\n"),
    [
      { index: 0, uuid: "GPU-00000000-0000-0000-0000-000000000000", name: "NVIDIA GeForce RTX 4090", memoryMb: 24564 },
      { index: 1, uuid: "GPU-11111111-1111-1111-1111-111111111111", name: "NVIDIA GeForce RTX 3090", memoryMb: 24576 },
    ],
  )
  assert.deepEqual(parseGpusOutput("0, MIG-11111111-2222-3333-4444-555555555555, Tesla V100, [N/A]\n\nmalformed\n2, GPU, with comma, 8192\n"), [
    { index: 0, uuid: "MIG-11111111-2222-3333-4444-555555555555", name: "Tesla V100, [N/A]" },
    { index: 2, name: "GPU, with comma", memoryMb: 8192 },
  ])
  assert.deepEqual(parseGpusOutput(""), [])
})

test("GPU resolution applies only a known index when multiple GPUs exist", async () => {
  const detect = async () => TWO_GPUS
  assert.deepEqual(await resolveGpu(1, detect), TWO_GPUS[1])
  assert.equal(await resolveGpu(0, detect), TWO_GPUS[0])
  assert.equal(await resolveGpu(9, detect), undefined)
  assert.equal(await resolveGpu(null, detect), undefined)
  assert.equal(await resolveGpu(undefined, detect), undefined)
  assert.equal(await resolveGpu(-1, detect), undefined)
  assert.equal(await resolveGpu(1.5, detect), undefined)
  assert.equal(await resolveGpu(0, async () => []), undefined)
  assert.equal(await resolveGpu(0, async () => [TWO_GPUS[0]]), undefined)
  assert.equal(await resolveGpuIndex(1, detect), 1)
  assert.equal(await resolveGpuIndex(0, detect), 0)
  assert.equal(await resolveGpuIndex(9, detect), undefined)
})

test("CUDA worker environment selects the exact GPU UUID and falls back to PCI order", () => {
  assert.deepEqual(cudaDeviceEnv(TWO_GPUS[0]), { CUDA_VISIBLE_DEVICES: TWO_GPUS[0].uuid })
  assert.deepEqual(cudaDeviceEnv({ index: 1, name: "Test GPU" }), {
    CUDA_VISIBLE_DEVICES: "1",
    CUDA_DEVICE_ORDER: "PCI_BUS_ID",
  })
})
