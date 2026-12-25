#!/bin/sh
set -eu

NODE_VERSION="v22.22.3"
UV_VERSION="0.13.14"
PYTHON_VERSION="3.12.12"
SETUP_PROTOCOL="3"
PLUGIN_NAME="opencode-to-speech"
PLUGIN_BASE="github:FerOliveira-dev/opencode-to-speech"
PLUGIN_SPEC="$PLUGIN_BASE#main"
LEGACY_PLUGIN_NAME="opencode-plugin-voice"

say() {
  printf '%s\n' "$*"
}

fail() {
  printf 'Setup interrompido: %s\n' "$*" >&2
  exit 1
}

clean_env() {
  # Forward network policy and the desktop audio session directory, never arbitrary credentials or options
  # that can disable TLS verification. Do not invent empty certificate paths.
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

remove_plugin_spec() {
  spec=$1
  output=$("$OPENCODE_BIN" plugin remove "$spec") || return 1
  case "$output" in
    *" is not configured") return 0 ;;
    "") return 0 ;;
    *) say "$output" ;;
  esac
}

update_plugin() {
  if update_output=$("$OPENCODE_BIN" plugin update "$PLUGIN_SPEC" 2>&1); then
    [ -n "$update_output" ] && say "$update_output"
    return 0
  fi
  case "$update_output" in
    *"Plugin is not configured"*)
      # Um OpenCode já em execução pode não ter recarregado o registro recém-adicionado.
      # A revisão no cache ainda será conferida antes de qualquer execução.
      say "O OpenCode em execução ainda não reconheceu o plugin adicionado; vou conferir a revisão instalada no cache."
      return 0 ;;
  esac
  printf '%s\n' "$update_output" >&2
  return 1
}

# Resolve qual revisão do plugin instalar.
# Com --opencode-version, usa a versão informada diretamente; sem ele,
# lê a versão do OpenCode instalado. Versões anteriores a 2.6 usam a branch 2.0;
# 2.6 ou mais recentes usam a main. Sem detecção possível, usa a main.
resolve_plugin_revision() {
  remote_url="https://github.com/FerOliveira-dev/opencode-to-speech.git"
  if [ -n "$OPENCODE_VERSION_ARG" ]; then
    oc_version=$(printf '%s\n' "$OPENCODE_VERSION_ARG" | grep -Eo '[0-9]+\.[0-9]+' | head -n 1)
    [ -n "$oc_version" ] || fail "--opencode-version inválida: $OPENCODE_VERSION_ARG (ex.: 2.6)."
    explicit=1
  else
    raw=$("$OPENCODE_BIN" --version 2>/dev/null | head -n 1 || true)
    oc_version=$(printf '%s\n' "$raw" | grep -Eo '[0-9]+\.[0-9]+' | head -n 1)
    explicit=0
    if [ -z "$oc_version" ]; then
      say "Não foi possível detectar a versão do OpenCode; usando main."
      PLUGIN_SPEC="$PLUGIN_BASE#main"
      EXPECTED_REVISION=$(clean_env git ls-remote "$remote_url" refs/heads/main | awk '$2 == "refs/heads/main" {print $1}')
      return 0
    fi
  fi
  oc_major=${oc_version%%.*}
  oc_minor=${oc_version#*.}
  old=0
  if [ "$oc_major" -lt 2 ] || { [ "$oc_major" -eq 2 ] && [ "$oc_minor" -lt 6 ]; }; then
    old=1
  fi
  if [ "$old" -eq 0 ]; then
    PLUGIN_SPEC="$PLUGIN_BASE#main"
    EXPECTED_REVISION=$(clean_env git ls-remote "$remote_url" refs/heads/main | awk '$2 == "refs/heads/main" {print $1}')
    say "OpenCode $oc_version é 2.6 ou mais recente; usando main ($EXPECTED_REVISION)."
    return 0
  fi
  branch_rev=$(clean_env git ls-remote "$remote_url" refs/heads/2.0 | awk '$2 == "refs/heads/2.0" {print $1}')
  if ! printf '%s\n' "$branch_rev" | grep -Eq '^([0-9a-f]{40}|[0-9a-f]{64})$'; then
    if [ "$explicit" -eq 1 ]; then
      fail "a branch 2.0 ainda não existe no repositório."
    fi
    say "A branch 2.0 ainda não existe no repositório; usando main."
  else
    PLUGIN_SPEC="$PLUGIN_BASE#2.0"
    EXPECTED_REVISION="$branch_rev"
    say "OpenCode $oc_version é anterior a 2.6; instalando a branch 2.0 ($branch_rev)."
  fi
}

usage() {
  cat <<'EOF'
Uso: curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh
     ou ./setup.sh [--stt whisper|nemotron] [--component libra|whisper|nemotron] [--bootstrap-only] [--destination DIRETÓRIO] [--opencode-version VERSÃO] [--help]

Instala o plugin pelo OpenCode (`opencode plugin add`) e prepara Node.js, Python, Libra e o ditado escolhido.
O setup pergunta qual ditado instalar: Nemotron (recommended, streaming contínuo) ou Whisper (stable, áudio gravado).
--stt pré-define Whisper ou Nemotron sem perguntar. Sem ele, pergunta no terminal; sem terminal, usa Whisper (stable).
A pergunta aguarda 30 segundos; sem resposta, usa Nemotron (recommended). VOICE_SETUP_CHOICE_TIMEOUT altera o tempo em segundos.
--component instala somente o modelo informado, sem perguntar nem instalar os demais.
Nemotron usa captura contínua no Mac Apple Silicon e Linux x64, sem Swift.
No Linux, requer a biblioteca PortAudio do sistema (libportaudio2 no Ubuntu).
--opencode-version informa a versão do OpenCode para escolher a revisão do plugin (ex.: 2.0 ou 2.6).
Versões anteriores a 2.6 instalam a branch 2.0; 2.6 ou mais recentes usam a main. Sem ele, usa a versão detectada no OpenCode instalado.
Exemplo: curl -fsSL .../setup.sh | sh -s -- --opencode-version 2.6
--bootstrap-only instala e valida Node.js e Python, sem baixar modelos.
--destination isola modelos e runtimes de voz, preservando a instalação padrão.
EOF
}

# Lê uma linha do terminal com limite de tempo sem bloquear o setup.
# Retorna 124 quando o tempo esgota, 1 em erro/EOF e 0 com a linha em stdout.
read_choice() {
  input=$1
  choice_timeout=$2
  if [ -n "${PYTHON_BIN:-}" ] && [ -x "$PYTHON_BIN" ]; then
    clean_env "$PYTHON_BIN" -c '
import os, select, sys
try:
    fd = os.open(sys.argv[1], os.O_RDONLY)
except OSError:
    sys.exit(1)
ready, _, _ = select.select([fd], [], [], float(sys.argv[2]))
if not ready:
    os.close(fd)
    sys.exit(124)
data = bytearray()
while b"\n" not in data:
    chunk = os.read(fd, 1024)
    if not chunk:
        break
    data.extend(chunk)
os.close(fd)
if not data:
    sys.exit(1)
line = data.split(b"\n", 1)[0].rstrip(b"\r")
sys.stdout.write(line.decode("utf-8", "replace"))
' "$input" "$choice_timeout"
    return $?
  fi
  IFS= read -r choice <"$input" || return 1
  printf '%s' "$choice"
}

# Escolhe o ditado local quando o setup instala o conjunto completo.
# A leitura e o prompt usam o terminal por padrão para funcionar também via curl | sh.
choose_stt() {
  input_tty=${1:-/dev/tty}
  output_tty=${2:-/dev/tty}
  [ "$COMPONENT" = "all" ] && [ -z "$STT" ] || return 0
  if [ "$NODE_PLATFORM" = "linux-arm64" ]; then
    STT="whisper"
    say "Nemotron não é suportado nesta plataforma; usando Whisper (stable)."
    return 0
  fi
  if ( : <"$input_tty" ) 2>/dev/null; then
    choice_timeout=${VOICE_SETUP_CHOICE_TIMEOUT:-30}
    case "$choice_timeout" in
      ''|*[!0-9]*) fail "VOICE_SETUP_CHOICE_TIMEOUT inválido; use um número inteiro positivo de segundos." ;;
    esac
    [ "$choice_timeout" -gt 0 ] 2>/dev/null || fail "VOICE_SETUP_CHOICE_TIMEOUT inválido; use um número inteiro positivo de segundos."
    say "Escolha o ditado que será instalado:"
    say "  1) Nemotron (recommended) - streaming contínuo"
    say "  2) Whisper (stable) - áudio gravado"
    say "Sem resposta em $choice_timeout s, usa Nemotron (recommended)."
    printf 'Opção [1]: ' >"$output_tty"
    choice=
    if choice=$(read_choice "$input_tty" "$choice_timeout"); then
      read_status=0
    else
      read_status=$?
    fi
    if [ "$read_status" -eq 124 ]; then
      printf '\n' >"$output_tty"
      say "Tempo esgotado sem resposta; usando Nemotron (recommended)."
      STT="nemotron"
      return 0
    fi
    [ "$read_status" -eq 0 ] || fail "não foi possível ler a escolha; use --stt."
    case "$choice" in
      ""|1|nemotron) STT="nemotron" ;;
      2|whisper) STT="whisper" ;;
      *) fail "opção inválida; use --stt whisper ou --stt nemotron." ;;
    esac
  else
    STT="whisper"
    say "Sem terminal interativo; usando Whisper (stable). Para pré-definir, passe --stt whisper ou --stt nemotron."
  fi
}

MODE="install"
INSTALLED_PACKAGE=0
DESTINATION=""
OPENCODE_VERSION_ARG=""
STT=""
COMPONENT="all"
while [ "$#" -gt 0 ]; do
case "$1" in
  --confirm) ;;
  --bootstrap-only) MODE="bootstrap-only" ;;
  --installed) INSTALLED_PACKAGE=1 ;;
  --installed-bootstrap-only) INSTALLED_PACKAGE=1; MODE="bootstrap-only" ;;
  --stt)
    [ "$#" -ge 2 ] || fail "--stt exige whisper ou nemotron."
    case "$2" in whisper|nemotron) STT=$2 ;; *) fail "--stt exige whisper ou nemotron." ;; esac
    shift ;;
  --component)
    [ "$#" -ge 2 ] || fail "--component exige libra, whisper ou nemotron."
    case "$2" in libra|whisper|nemotron) COMPONENT=$2 ;; *) fail "--component exige libra, whisper ou nemotron." ;; esac
    shift ;;
  --opencode-version)
    [ "$#" -ge 2 ] && [ -n "$2" ] || fail "--opencode-version exige uma versão (ex.: 2.6)."
    OPENCODE_VERSION_ARG=$2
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
  Linux:aarch64|Linux:arm64)
    NODE_PLATFORM="linux-arm64"
    NODE_SHA256="cc8bc82b2dd0b595c3b95a4c3c9c8c350907cff011afbdee3d1379e812e1e3e3"
    UV_ARCHIVE="uv-aarch64-unknown-linux-gnu.tar.gz"
    UV_SHA256="491d65a789c851fd4c05d7bcd053086bcfd0c949f4bacf80dff267da2d2b16bc"
    ;;
  *) fail "plataforma não suportada: $(uname -s) $(uname -m)." ;;
esac

if { [ "$STT" = "nemotron" ] || [ "$COMPONENT" = "nemotron" ]; } && [ "$NODE_PLATFORM" != "darwin-arm64" ] && [ "$NODE_PLATFORM" != "linux-x64" ]; then
  fail "Nemotron suporta Mac Apple Silicon e Linux x64."
fi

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
  [ "$PYTHON_ACTUAL" = "$PYTHON_VERSION" ] || fail "Python existente tem versão inesperada; foi preservado."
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
  resolve_plugin_revision || fail "não foi possível resolver a versão compatível do plugin."
  printf '%s\n' "$EXPECTED_REVISION" | grep -Eq '^([0-9a-f]{40}|[0-9a-f]{64})$' || fail "não foi possível resolver a revisão de $PLUGIN_SPEC."
  say "Instalando e atualizando o plugin pelo OpenCode ($PLUGIN_SPEC)."
  "$OPENCODE_BIN" plugin add "$PLUGIN_SPEC" || fail "o OpenCode não conseguiu instalar o plugin."
  update_plugin || fail "o OpenCode não conseguiu atualizar o plugin; nenhuma cópia antiga será executada."
  DEBUG_PATHS=$("$OPENCODE_BIN" debug paths) || fail "não foi possível consultar os diretórios do OpenCode."
  CACHE_ROOT=$(printf '%s\n' "$DEBUG_PATHS" | sed -n 's/^cache[[:space:]]*//p' | sed -n '1p')
  [ -n "$CACHE_ROOT" ] || fail "o OpenCode não informou o diretório do cache."
  # Read the same lockfile metadata used by OpenCode's Npm.installedRevision.
  # Never infer freshness from mtime, plugin registration, or package version.
  PACKAGE_DIR=$(clean_env "$PYTHON_BIN" - "$CACHE_ROOT" "$PLUGIN_SPEC" "$EXPECTED_REVISION" "$SETUP_PROTOCOL" <<'PY'
import json
import re
import sys
from pathlib import Path

cache, spec, revision, protocol = sys.argv[1:]
name = "opencode-to-speech"
matches = []
for bucket in (Path(cache) / "npm").glob("*"):
    generations = sorted((p for p in bucket.glob("*") if p.is_dir() and p.name.isdigit()
                          and not (bucket / (p.name + ".rejected")).exists()), key=lambda p: int(p.name))
    if not generations:
        continue
    root = generations[-1]
    try:
        if json.loads((root / "package.json").read_text()).get("dependencies", {}).get(name) != spec:
            continue
        package = root / "node_modules" / name
        if json.loads((package / "package.json").read_text()).get("name") != name:
            continue
        resolved_revision = None
        for lock in (root / "package-lock.json", root / "node_modules/.package-lock.json"):
            try:
                resolved = json.loads(lock.read_text()).get("packages", {}).get("node_modules/" + name, {}).get("resolved", "")
                match = re.search(r"#([0-9a-f]{40}|[0-9a-f]{64})(?=::|$)", resolved)
            except (OSError, ValueError, TypeError, AttributeError):
                continue
            if match:
                resolved_revision = match[1]
                break
        if resolved_revision != revision:
            continue
        if f'SETUP_PROTOCOL="{protocol}"' not in (package / "setup.sh").read_text().splitlines():
            continue
        if not (package / "tools/voice-setup-cli/install.py").is_file():
            continue
        matches.append(package)
    except (OSError, ValueError, TypeError, AttributeError):
        continue
if len(matches) != 1:
    sys.exit("Não foi encontrada uma única revisão atual e compatível do instalador no cache; arquivos preservados. Se o OpenCode já estava aberto, reinicie-o e execute o setup novamente.")
print(matches[0])
PY
  ) || fail "não foi possível comprovar a revisão do instalador."

  # Migrate only this repository's obsolete registrations, never delete files.
  remove_plugin_spec "$PLUGIN_BASE" || fail "não foi possível migrar a referência antiga; arquivos preservados."
  for candidate in "$CACHE_ROOT"/npm/*/*/node_modules/"$PLUGIN_NAME" "$CACHE_ROOT"/npm/*/*/node_modules/"$LEGACY_PLUGIN_NAME"; do
    [ -f "$candidate/../../package.json" ] || continue
    OLD_SPECS=$(grep -Eo '"github:FerOliveira-dev/(opencode-to-speech#([0-9a-f]{40}|[0-9a-f]{64})|opencode-plugin-voice(#[0-9a-f]{40}|#[0-9a-f]{64})?)"' "$candidate/../../package.json" | tr -d '"' | sort -u || true)
    for OLD_SPEC in $OLD_SPECS; do
      remove_plugin_spec "$OLD_SPEC" || fail "não foi possível migrar uma referência antiga; arquivos preservados."
    done
  done
  say "Executando revisão $EXPECTED_REVISION em $PACKAGE_DIR"
  set -- --installed
  if [ "$MODE" = "bootstrap-only" ]; then set -- --installed-bootstrap-only; fi
  if [ -n "$DESTINATION" ]; then set -- "$@" --destination "$DESTINATION"; fi
  if [ -n "$STT" ]; then set -- "$@" --stt "$STT"; fi
  if [ "$COMPONENT" != "all" ]; then set -- "$@" --component "$COMPONENT"; fi
  # Keep the explicitly selected runtime root across the cache handoff.
  export VOICE_SETUP_RUNTIME_DIR="$RUNTIME_HOME"
  sh "$PACKAGE_DIR/setup.sh" "$@"
  exit $?
fi

# Bootstrap the installer's own dependency using uv's native system TLS, not
# urllib, pip's initial CA bundle, or an already-installed Libra environment.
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

choose_stt
say "Iniciando o instalador local: $COMPONENT${STT:+ (ditado: $STT)}."
set -- "$COMPONENT" --confirm
if [ "$COMPONENT" = "all" ]; then set -- "$@" --stt "$STT"; fi
if [ -n "$DESTINATION" ]; then set -- "$@" --destination "$DESTINATION"; fi
clean_env "$INSTALLER_PYTHON" "$SCRIPT_DIR/tools/voice-setup-cli/install.py" "$@"
