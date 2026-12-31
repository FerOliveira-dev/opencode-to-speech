#!/bin/sh
set -eu

# OpenCode to Speech — local voice setup.
# Bootstraps a pinned Node.js/Python runtime, then prepares the local models:
# Libra TTS (read-aloud) and/or Nemotron (streaming dictation).

NODE_VERSION="v22.22.3"
UV_VERSION="0.13.14"
PYTHON_VERSION="3.12.12"
PLUGIN_NAME="opencode-to-speech"
PLUGIN_SPEC="github:FerOliveira-dev/opencode-to-speech#main"

say() {
  printf '%s\n' "$*"
}

fail() {
  printf 'Setup interrompido: %s\n' "$*" >&2
  exit 1
}

clean_env() {
  # Forward network policy and the desktop audio session directory, never
  # arbitrary credentials or options that can disable TLS verification.
  for key in HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY http_proxy https_proxy all_proxy no_proxy \
    SSL_CERT_FILE SSL_CERT_DIR CURL_CA_BUNDLE REQUESTS_CA_BUNDLE PIP_CERT GIT_SSL_CAINFO GIT_SSL_CAPATH \
    XDG_RUNTIME_DIR; do
    if value=$(printenv "$key"); then set -- "$key=$value" "$@"; fi
  done
  env -i \
    HOME="$HOME_DIR" \
    PATH="$PATH" \
    TMPDIR="${TMPDIR:-/tmp}" \
    LANG="${LANG:-C}" \
    "$@"
}

usage() {
  cat <<'EOF'
Uso: ./setup.sh [--component libra|nemotron|all] [--bootstrap-only] [--destination DIRETÓRIO] [--help]

Prepara os modelos locais do plugin de voz:
  libra     leitura em voz alta (Libra TTS)
  nemotron  ditado contínuo em streaming (Nemotron oficial)
  all       ambos (padrão)

--bootstrap-only instala e valida Node.js e Python, sem baixar modelos.
--installed é usado internamente pelo plugin quando o pacote já está instalado.
--destination isola modelos e runtimes de voz, preservando a instalação padrão.

No Linux, o Nemotron requer driver NVIDIA/CUDA e a biblioteca PortAudio
(libportaudio2 no Ubuntu). O setup não instala pacotes do sistema.
EOF
}

MODE="install"
INSTALLED_PACKAGE=0
DESTINATION=""
COMPONENT="all"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --confirm) ;;
    --bootstrap-only) MODE="bootstrap-only" ;;
    --installed) INSTALLED_PACKAGE=1 ;;
    --installed-bootstrap-only) INSTALLED_PACKAGE=1; MODE="bootstrap-only" ;;
    --component)
      [ "$#" -ge 2 ] || fail "--component exige libra, nemotron ou all."
      case "$2" in libra|nemotron|all) COMPONENT=$2 ;; *) fail "--component exige libra, nemotron ou all." ;; esac
      shift ;;
    --destination)
      [ "$#" -ge 2 ] && [ -n "$2" ] || fail "--destination exige um diretório."
      DESTINATION=$2
      shift ;;
    --help|-h) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done

if [ "$INSTALLED_PACKAGE" -eq 1 ]; then
  SCRIPT_DIR=$(CDPATH= cd -P "$(dirname "$0")" && pwd)
  [ -f "$SCRIPT_DIR/package.json" ] || fail "setup instalado fora da pasta do pacote OpenCode."
fi

case "$(uname -s):$(uname -m)" in
  Darwin:arm64)
    NODE_PLATFORM="darwin-arm64"
    NODE_SHA256="0da7ff74ef8611328c8212f17943368713a2ad953fb7d89a8c8a0eae87c23207"
    UV_ARCHIVE="uv-aarch64-apple-darwin.tar.gz"
    UV_SHA256="698daab0890891db80485b6f400c1952b322c651f0a2a0213ce933da91e6a368"
    ;;
  Linux:x86_64)
    NODE_PLATFORM="linux-x64"
    NODE_SHA256="c7a10d6816da8eaaa7534dd73c71c6e2b2c391dbbf845e364902d156615dd1b8"
    UV_ARCHIVE="uv-x86_64-unknown-linux-gnu.tar.gz"
    UV_SHA256="7102a7a85acbd33cd847451ead0b1e955ce28029e17ddb6bcc2bbc35f8fa2595"
    ;;
  *) fail "plataforma não suportada: $(uname -s) $(uname -m). Suporta Mac Apple Silicon e Linux x64." ;;
esac

command -v tar >/dev/null 2>&1 || fail "tar não encontrado."
command -v env >/dev/null 2>&1 || fail "env não encontrado."
if command -v shasum >/dev/null 2>&1; then
  sha256() { shasum -a 256 "$1" | awk '{print $1}'; }
elif command -v sha256sum >/dev/null 2>&1; then
  sha256() { sha256sum "$1" | awk '{print $1}'; }
else
  fail "ferramenta SHA-256 não encontrada (shasum ou sha256sum)."
fi

download() {
  url=$1
  target=$2
  if command -v curl >/dev/null 2>&1; then
    clean_env curl -q --fail --location --retry 3 --progress-bar --show-error --output "$target" "$url"
  elif command -v wget >/dev/null 2>&1; then
    clean_env wget --quiet --output-document="$target" "$url"
  else
    fail "curl ou wget não encontrado; é necessário para obter os runtimes fixados."
  fi
}

download_verified() {
  url=$1
  target=$2
  expected=$3
  say "Baixando $(basename "$target")"
  download "$url" "$target" || fail "não foi possível baixar $url."
  actual=$(sha256 "$target")
  if [ "$actual" != "$expected" ]; then
    rm -f "$target"
    fail "SHA-256 inválido para $(basename "$target"); arquivo removido."
  fi
}

HOME_DIR=${HOME:?A variável HOME precisa estar definida.}
RUNTIME_HOME=${VOICE_SETUP_RUNTIME_DIR:-"$HOME_DIR/.local/share/opencode/voice-setup"}
TEMP_ROOT=${VOICE_SETUP_TMPDIR:-"$RUNTIME_HOME/tmp"}
NODE_HOME="$RUNTIME_HOME/node-$NODE_VERSION"
RUNTIME_BIN="$RUNTIME_HOME/bin"
UV_BIN="$RUNTIME_BIN/uv"
NODE_BIN="$NODE_HOME/bin/node"
PYTHON_BIN="$RUNTIME_BIN/python3.12"
mkdir -p "$RUNTIME_BIN" "$RUNTIME_HOME" "$TEMP_ROOT"
TEMP_DIR=$(mktemp -d "$TEMP_ROOT/setup.XXXXXX") || fail "não foi possível criar diretório temporário."
trap 'rm -rf "$TEMP_DIR"' EXIT HUP INT TERM
TMPDIR="$TEMP_ROOT"
export TMPDIR
PATH="$RUNTIME_BIN:$PATH"
export PATH

if [ -x "$NODE_BIN" ]; then
  [ "$("$NODE_BIN" --version)" = "$NODE_VERSION" ] || fail "Node.js existente em $NODE_HOME tem versão inesperada; foi preservado."
elif [ -e "$NODE_HOME" ]; then
  fail "já existe $NODE_HOME sem o Node.js esperado; o diretório foi preservado."
else
  NODE_ARCHIVE="node-$NODE_VERSION-$NODE_PLATFORM.tar.gz"
  download_verified "https://nodejs.org/dist/$NODE_VERSION/$NODE_ARCHIVE" "$TEMP_DIR/$NODE_ARCHIVE" "$NODE_SHA256"
  mkdir "$TEMP_DIR/node"
  tar -xzf "$TEMP_DIR/$NODE_ARCHIVE" -C "$TEMP_DIR/node" --strip-components=1
  mv "$TEMP_DIR/node" "$NODE_HOME"
fi
PATH="$NODE_HOME/bin:$PATH"
export PATH

if [ -x "$UV_BIN" ]; then
  case "$("$UV_BIN" --version)" in
    "uv $UV_VERSION"|"uv $UV_VERSION ("*) ;;
    *) fail "uv existente em $UV_BIN tem versão inesperada; foi preservado." ;;
  esac
else
  UV_URL="https://github.com/astral-sh/uv/releases/download/$UV_VERSION/$UV_ARCHIVE"
  download_verified "$UV_URL" "$TEMP_DIR/$UV_ARCHIVE" "$UV_SHA256"
  mkdir "$TEMP_DIR/uv"
  tar -xzf "$TEMP_DIR/$UV_ARCHIVE" -C "$TEMP_DIR/uv" --strip-components=1
  [ -x "$TEMP_DIR/uv/uv" ] || fail "o pacote de uv não contém o executável esperado."
  cp "$TEMP_DIR/uv/uv" "$UV_BIN"
  chmod 755 "$UV_BIN"
fi

export UV_PYTHON_INSTALL_DIR="$RUNTIME_HOME/python"
export UV_PYTHON_BIN_DIR="$RUNTIME_BIN"
export UV_CACHE_DIR="$RUNTIME_HOME/cache"
if [ -x "$PYTHON_BIN" ]; then
  PYTHON_ACTUAL=$(clean_env "$PYTHON_BIN" -c 'import platform; print(platform.python_version())')
  [ "$PYTHON_ACTUAL" = "$PYTHON_VERSION" ] || fail "Python existente tem versão inesperado; foi preservado."
else
  say "Instalando Python $PYTHON_VERSION em diretório local do usuário"
  clean_env \
    "UV_PYTHON_INSTALL_DIR=$UV_PYTHON_INSTALL_DIR" \
    "UV_PYTHON_BIN_DIR=$UV_PYTHON_BIN_DIR" \
    "UV_CACHE_DIR=$UV_CACHE_DIR" \
    "$UV_BIN" --system-certs python install "$PYTHON_VERSION"
fi
[ -x "$PYTHON_BIN" ] || fail "uv não produziu $PYTHON_BIN."
PYTHON_ACTUAL=$(clean_env "$PYTHON_BIN" -c 'import platform; print(platform.python_version())')
[ "$PYTHON_ACTUAL" = "$PYTHON_VERSION" ] || fail "a versão instalada de Python não corresponde à versão fixada."
clean_env "$PYTHON_BIN" -m venv "$TEMP_DIR/venv-check" || fail "Python não conseguiu criar um ambiente venv."

say "Node.js $NODE_VERSION validado em $NODE_HOME"
say "Python $PYTHON_VERSION com venv validado em $PYTHON_BIN"

if [ "$INSTALLED_PACKAGE" -eq 0 ]; then
  OPENCODE_BIN=$(command -v opencode 2>/dev/null || true)
  [ -n "$OPENCODE_BIN" ] || fail "OpenCode não foi encontrado no PATH."
  command -v git >/dev/null 2>&1 || fail "Git não encontrado; é necessário para preparar o runtime Libra."
  say "Instalando o plugin pelo OpenCode ($PLUGIN_SPEC)."
  "$OPENCODE_BIN" plugin add "$PLUGIN_SPEC" || fail "o OpenCode não conseguiu instalar o plugin."
  "$OPENCODE_BIN" plugin update "$PLUGIN_SPEC" || say "O OpenCode em execução pode precisar reiniciar para reconhecer o plugin."
  DEBUG_PATHS=$("$OPENCODE_BIN" debug paths) || fail "não foi possível consultar os diretórios do OpenCode."
  CACHE_ROOT=$(printf '%s\n' "$DEBUG_PATHS" | sed -n 's/^cache[[:space:]]*//p' | sed -n '1p')
  [ -n "$CACHE_ROOT" ] || fail "o OpenCode não informou o diretório do cache."
  # Run the setup from the freshly installed package, never from a stale copy.
  PACKAGE_DIR=$(find "$CACHE_ROOT/npm" -maxdepth 4 -type d -path "*/node_modules/$PLUGIN_NAME" 2>/dev/null | sort | tail -n 1)
  [ -n "$PACKAGE_DIR" ] || fail "o pacote instalado não foi encontrado no cache do OpenCode."
  [ -f "$PACKAGE_DIR/setup.sh" ] || fail "o pacote instalado não contém o setup."
  say "Executando o setup do pacote instalado em $PACKAGE_DIR"
  set -- --installed
  if [ "$MODE" = "bootstrap-only" ]; then set -- --installed-bootstrap-only; fi
  if [ -n "$DESTINATION" ]; then set -- "$@" --destination "$DESTINATION"; fi
  if [ "$COMPONENT" != "all" ]; then set -- "$@" --component "$COMPONENT"; fi
  # Keep the explicitly selected runtime root across the cache handoff.
  export VOICE_SETUP_RUNTIME_DIR="$RUNTIME_HOME"
  sh "$PACKAGE_DIR/setup.sh" "$@"
  exit $?
fi

# Bootstrap the installer's own dependency using uv's native system TLS, not
# urllib, pip's initial CA bundle, or an already-installed model environment.
INSTALLER_ENV="$RUNTIME_HOME/installer-py$PYTHON_VERSION-truststore-0.10.5"
INSTALLER_PYTHON="$INSTALLER_ENV/bin/python"
if [ ! -x "$INSTALLER_PYTHON" ]; then
  [ ! -e "$INSTALLER_ENV" ] || fail "ambiente do instalador incompleto em $INSTALLER_ENV; foi preservado."
  clean_env "$PYTHON_BIN" -m venv "$INSTALLER_ENV"
fi
clean_env "UV_CACHE_DIR=$UV_CACHE_DIR" "$UV_BIN" --system-certs pip install --python "$INSTALLER_PYTHON" 'truststore==0.10.5'
clean_env "$INSTALLER_PYTHON" -c 'import importlib.metadata; assert importlib.metadata.version("truststore") == "0.10.5"'
if [ "$MODE" = "bootstrap-only" ]; then
  say "Runtimes preparados. Nenhum modelo foi baixado."
  exit 0
fi

say "Iniciando o instalador local: $COMPONENT."
set -- "$COMPONENT" --confirm
if [ -n "$DESTINATION" ]; then set -- "$@" --destination "$DESTINATION"; fi
clean_env "$INSTALLER_PYTHON" "$SCRIPT_DIR/tools/voice-setup-cli/install.py" "$@"
