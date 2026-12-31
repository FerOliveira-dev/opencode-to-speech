// Sonda manual de validação real em CUDA — somente Libra TTS.
// NÃO faz parte do npm test e NÃO valida o Nemotron/ditado: este produto não
// possui sonda de Nemotron neste checkout. Executa o código real do plugin
// (src/reading/libra.ts) contra o runtime instalado
// (~/.local/share/opencode/voice-models). Requer VRAM livre: pare o
// llama-server antes. O fluxo sem hardware (worker residente, reutilização,
// streaming PCM, cancelamento com drain, recuperação e encerramento) é coberto
// por doubles em tests/libra.test.mjs.
// Uso: node --experimental-strip-types tests/cuda-e2e.mjs
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { synthesizeLibra, stopLibra } from "../src/reading/libra.ts"

const LOG = "/tmp/opencode/cuda-e2e-probe.log"
const LIBRA_DIAGNOSTIC = join(homedir(), ".local/share/opencode/log/libra-worker.log")
const options = { timeoutMs: 600_000 }

function report(message) {
  const line = `[${new Date().toISOString()}] ${message}`
  console.log(line)
  try { appendFileSync(LOG, line + "\n") } catch { /* Console only. */ }
}

function gpus() {
  try { return execFileSync("nvidia-smi", ["--query-gpu=index,memory.used,memory.free", "--format=csv,noheader"]).toString().trim().replaceAll("\n", " | ") }
  catch (error) { return `nvidia-smi falhou: ${error.message}` }
}

function assertPgrepAvailable() {
  // Sem pgrep a contagem de workers devolveria 0 para qualquer estado e as
  // verificações de residente/reutilização/encerramento passariam em falso.
  try { execFileSync("sh", ["-c", "command -v pgrep"], { stdio: "ignore" }) }
  catch { throw new Error("pgrep indisponível; a contagem de workers não é confiável nesta máquina.") }
}

function libraWorkers() {
  try { return Number(execFileSync("pgrep", ["-fc", "libra-local/synthesize.py"]).toString().trim().split("\n").filter(Boolean).length) }
  catch { return 0 }
}

function lastDiagnostics() {
  try {
    const lines = readFileSync(LIBRA_DIAGNOSTIC, "utf8").trim().split("\n")
    return lines.slice(-3).join(" ;; ")
  } catch { return "sem diagnóstico" }
}

async function main() {
  assertPgrepAvailable()
  assert.ok(existsSync(join(homedir(), ".local/share/opencode/voice-models/libra-tts/.venv/bin/python")), "Runtime Libra ausente; execute a preparação primeiro.")
  report(`=== Sonda CUDA real (somente Libra; Nemotron não validado) === GPU antes: ${gpus()}`)

  report(`1. Síntese não-stream (carga do modelo incluída)… processos synthesize.py=${libraWorkers()}`)
  const firstStarted = Date.now()
  const first = await synthesizeLibra(["Olá! Este é um teste real do Libra TTS em CUDA no Ubuntu."], undefined, options)
  assert.equal(first.toString("ascii", 0, 4), "RIFF", "A saída não é WAV RIFF")
  report(`   OK: ${first.length} bytes, ${((Date.now() - firstStarted) / 1000).toFixed(1)}s, sample rate ${first.readUInt32LE(24)} Hz, processos=${libraWorkers()}`)
  assert.equal(libraWorkers(), 1, "Esperava exatamente um worker residente")

  const secondStarted = Date.now()
  const second = await synthesizeLibra(["Segunda leitura para provar que a instância residente foi reutilizada."], undefined, options)
  report(`2. Reutilização do worker: ${second.length} bytes em ${((Date.now() - secondStarted) / 1000).toFixed(1)}s, processos=${libraWorkers()}`)
  assert.ok(second.length > 44)
  assert.equal(libraWorkers(), 1, "O worker deve ser reutilizado, não duplicado")

  const streamChunks = []
  let firstChunkMs = 0
  const streamStarted = Date.now()
  await synthesizeLibra(["Terceira leitura, agora em streaming com blocos PCM incrementais para reproduzir enquanto gera."], undefined, {
    ...options,
    onAudio: (pcm) => { if (!firstChunkMs) firstChunkMs = Date.now() - streamStarted; streamChunks.push(pcm.length) },
  })
  const streamBytes = streamChunks.reduce((total, size) => total + size, 0)
  report(`3. Streaming: ${streamChunks.length} blocos, primeiro bloco em ${firstChunkMs}ms, ${streamBytes} bytes PCM em ${((Date.now() - streamStarted) / 1000).toFixed(1)}s`)
  assert.ok(streamChunks.length >= 2, "Esperava vários blocos PCM incrementais")
  assert.ok(firstChunkMs > 0 && firstChunkMs < Date.now() - streamStarted, "Primeiro bloco deveria chegar antes do fim")

  const controller = new AbortController()
  let received = 0
  let cancelled = null
  await synthesizeLibra(["Quarta leitura longa o suficiente para o cancelamento chegar no meio da geração incremental de áudio. ".repeat(4)], controller.signal, {
    ...options,
    onAudio: (pcm) => { received += pcm.length; if (received > 40_000) controller.abort() },
  }).then(
    () => { cancelled = new Error("a geração terminou antes do abort: o texto não atingiu o limiar de 40 kB") },
    (error) => { cancelled = /Leitura cancelada/.test(error.message) ? null : error },
  )
  assert.equal(cancelled, null, `4. Cancelamento: ${cancelled?.message}. Recebidos ${received} bytes.`)
  report(`4. Cancelamento: interrompida com ${received} bytes recebidos; o worker permanece residente e drena o quadro em curso`)
  const afterCancel = await synthesizeLibra(["Após o cancelamento, a síntese continua funcionando."], undefined, options)
  report(`4b. Pós-cancelamento: ${afterCancel.length} bytes, processos=${libraWorkers()}`)
  assert.ok(afterCancel.length > 44)
  assert.equal(libraWorkers(), 1, "O worker residente deve sobreviver ao cancelamento")
  report(`   Diagnósticos do worker: ${lastDiagnostics()}`)

  await stopLibra()
  await delay(1000)
  report(`5. Limpeza: processos synthesize.py=${libraWorkers()} (esperado 0 após stop)`)
  assert.equal(libraWorkers(), 0, "Workers órfãos após stopLibra")
  report("=== Fim da sonda (Nemotron não foi validado por esta sonda) ===")
}

main().catch(async (error) => {
  report(`FALHA: ${error instanceof Error ? `${error.message}\n${error.stack}` : String(error)}`)
  try { await stopLibra() } catch { /* Best effort. */ }
  process.exitCode = 1
})
