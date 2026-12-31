#!/usr/bin/env node
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

// Every supported entrypoint provisions the same pinned Python and isolated
// installer environment. Never pick an arbitrary Python/model environment.
const environment = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "LANG", "VOICE_SETUP_RUNTIME_DIR", "XDG_RUNTIME_DIR",
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
    "http_proxy", "https_proxy", "all_proxy", "no_proxy",
    "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE", "PIP_CERT",
    "GIT_SSL_CAINFO", "GIT_SSL_CAPATH"]
    .filter((key) => process.env[key] !== undefined)
    .map((key) => [key, process.env[key]]),
)

if (process.argv.slice(2).some((argument) => argument === "--help" || argument === "-h")) {
  console.log("Usage: ./setup.sh [--component libra|nemotron|all] [--bootstrap-only] [--confirm] [--destination DIRECTORY]")
  console.log("Bootstraps Node.js and Python locally, then prepares the local voice models: Libra TTS (read-aloud) and/or Nemotron (streaming dictation). Linux x64 requires the NVIDIA driver and PortAudio; macOS requires Apple Silicon.")
  process.exit(0)
}

const setup = fileURLToPath(new URL("../../../setup.sh", import.meta.url))
const child = spawn("sh", [setup, "--installed", ...process.argv.slice(2)], {
  env: environment,
  stdio: "inherit",
})
child.once("error", (error) => {
  console.error(`Não foi possível iniciar o instalador: ${error.message}`)
  process.exitCode = 1
})
child.once("close", (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
