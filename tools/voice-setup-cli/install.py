"""Explicit, resumable setup for the two local voice models of the plugin:
Libra TTS (read-aloud) and Nemotron (streaming dictation).

Components: `libra` (Libra TTS read-aloud), `nemotron` (Nemotron streaming
dictation) and `all`. Downloads are verified against the pinned SHA-256
digests of the official releases; partial downloads resume from a `.part`
file. Nothing is installed system-wide: every runtime lives under the
destination directory (default ~/.local/share/opencode/voice-models).
"""
import argparse
import ctypes
import ctypes.util
import fcntl
import hashlib
import json
import os
import platform
import re
import shutil
import signal
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

# --- Pinned, factual references (same official releases as the project) ---
LIBRA_REVISION = "2642632179db91866041ba1a90d0988705217a09"
LIBRA_SOURCE_REPOSITORY = "https://github.com/ekambrar100/Libra-TTS.git"
LIBRA_RELEASE_TAG = "libra-model-v1"
LIBRA_RELEASE_URL = f"https://github.com/FerOliveira-dev/opencode-to-speech/releases/download/{LIBRA_RELEASE_TAG}"
LIBRA_MANIFEST_SHA256 = "82b1a69ff893c21d0d4157ad3096e0981083df8d7a80b6e7b1793bf8e477cf01"
LIBRA_TOKENIZERS_VERSION = "0.23.3"
LIBRA_SOURCE_FILES = ("__init__.py", "api.py", "config.py", "frontend.py", "prompt.py")
LIBRA_MODEL_FILES = ("config.json", "tokenizer.json", "model.safetensors", "codec.safetensors",
                     "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json")

NEMOTRON_MODEL = "nemotron-3.5-asr-streaming-0.6b"
NEMOTRON_RELEASE_TAG = "nemotron-model-v1"
NEMOTRON_RELEASE_URL = (
    f"https://github.com/FerOliveira-dev/opencode-to-speech/releases/download/"
    f"{NEMOTRON_RELEASE_TAG}"
)
NEMOTRON_ASSETS = {
    "config.json": ("62d186fd91f518e00e7867500f1f5819225e8ee95ea3e21b546514bf2048e845", 1376),
    "generation_config.json": ("993e5d4cb74a6fe9d6e7084a76b3313c1446740679be4676570c23b664fdc07e", 193),
    "processor_config.json": ("ec47870f1091ea4f25539208387b45b902c92d0e3f997a30061ef88f73437ab0", 2519),
    "tokenizer.json": ("3f3d481deb073b64c2082e8c7860d487a3a62774bf4e9e4faac83007e181f246", 752051),
    "tokenizer_config.json": ("5c641c5b3f50702a60082690d27c1ce7fcb5a92c4a624793bcae0f21eda3d6e0", 881),
    "model.safetensors": ("9eebdd6590289cb3030f310858f3df93256600a800a3e8200c5993d5f967e174", 2552062944),
}
# The 2.55 GB weights file ships as two release assets and is reassembled here.
NEMOTRON_MODEL_PARTS = (
    ("nemotron-model-000.part", "8a6b15a246936af4a821ba4b75be86721908905820afd9b5a6b4bda626d1ba1f", 1500000000),
    ("nemotron-model-001.part", "6879ec460b31fdc03918b72e7f03f4fbf181285c4971b6b014f3a21c7402438e", 1052062944),
)
NEMOTRON_FILES = tuple(NEMOTRON_ASSETS)
TORCH_VERSION = "2.9.1"
NEMOTRON_TRANSFORMERS_VERSION = "5.27.1"
NEMOTRON_TORCH_CUDA_INDEX = "https://download.pytorch.org/whl/cu128"
NEMOTRON_TOKENIZERS_VERSION = "0.23.3"
NEMOTRON_SOXR_VERSION = "0.5.0.post1"
SOUNDDEVICE_VERSION = "0.5.6"

MODEL_MANIFEST_MAX_BYTES = 64 * 1024
NETWORK_ENVIRONMENT = (
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
    "http_proxy", "https_proxy", "all_proxy", "no_proxy",
    "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE", "PIP_CERT",
    "GIT_SSL_CAINFO", "GIT_SSL_CAPATH",
)


def report(message):
    print(message, flush=True)


def tls_context():
    # Explicit contexts avoid process-wide SSL injection on module import.
    # An authorized CA override replaces the default roots and fails closed
    # if it is missing/invalid, rather than silently reverting to system roots.
    cafile = os.environ.get("SSL_CERT_FILE") or None
    capath = os.environ.get("SSL_CERT_DIR") or None
    if cafile or capath:
        return ssl.create_default_context(cafile=cafile, capath=capath)
    try:
        import truststore
    except ImportError as error:
        raise RuntimeError("truststore ausente no ambiente do instalador. Execute ./setup.sh para preparar o ambiente isolado.") from error
    return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)


def run(command, extra_env=None):
    # Do not forward shell environment credentials to installers.
    environment = {key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "LANG", "XDG_RUNTIME_DIR", *NETWORK_ENVIRONMENT) if key in os.environ}
    # pip uses PIP_CERT (or Requests' bundle overrides), not SSL_CERT_FILE.
    if environment.get("SSL_CERT_FILE") and not any(environment.get(key) for key in ("PIP_CERT", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE")):
        environment["PIP_CERT"] = environment["SSL_CERT_FILE"]
    if extra_env:
        environment.update({key: value for key, value in extra_env.items() if value})
    subprocess.run(command, check=True, env=environment, stdout=sys.stderr, stderr=sys.stderr)


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def verified_download(url, target, digest, size):
    """Download with resume and SHA-256 verification; reuse valid files."""
    if target.exists():
        with target.open("rb") as existing:
            valid = target.stat().st_size == size and hashlib.file_digest(existing, "sha256").hexdigest() == digest
        if valid:
            report(f"Reutilizando {target.name}")
            return
        raise ValueError(f"Arquivo existente não corresponde ao modelo oficial: {target.name}. Preserve-o e revise antes de continuar.")
    partial = target.with_name(target.name + ".part")
    target.parent.mkdir(parents=True, exist_ok=True)
    offset = partial.stat().st_size if partial.exists() else 0
    request = urllib.request.Request(url, headers={"Range": f"bytes={offset}-"} if offset else {})
    report(f"Baixando {target.name} ({size / 1048576:.1f} MiB)")
    started = time.monotonic()
    last_report = started
    with urllib.request.urlopen(request, timeout=60, context=tls_context()) as response:
        resume = offset and response.status == 206
        if resume and not response.headers.get("Content-Range", "").startswith(f"bytes {offset}-"):
            raise ValueError("Resposta de retomada inválida")
        with partial.open("ab" if resume else "wb") as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
                if output.tell() > size:
                    raise ValueError("Download excedeu o tamanho oficial")
                now = time.monotonic()
                if now - last_report >= 1 or output.tell() == size:
                    done = output.tell()
                    speed = (done - (offset if resume else 0)) / max(now - started, 0.001) / 1048576
                    report(f"{target.name}: {100 * done / size:.1f}% — {done / 1048576:.1f}/{size / 1048576:.1f} MiB — {speed:.1f} MiB/s")
                    last_report = now
    report(f"Verificando SHA-256 de {target.name}")
    with partial.open("rb") as source:
        valid = partial.stat().st_size == size and hashlib.file_digest(source, "sha256").hexdigest() == digest
    if not valid:
        raise ValueError(f"Download incompleto ou checksum inválido: {target.name}")
    partial.rename(target)


def check_cuda():
    if not shutil.which("nvidia-smi"):
        raise ValueError("Driver NVIDIA ausente: instale o driver e confirme nvidia-smi antes de continuar.")
    run(["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"])


def libra_backend(system, machine):
    if system == "Darwin" and machine == "arm64":
        return "mlx"
    if system == "Linux" and machine == "x86_64":
        return "cuda"
    raise ValueError("O Libra suporta Mac Apple Silicon e Linux x64 com GPU NVIDIA/CUDA.")


def nemotron_backend(system, machine):
    if system == "Darwin" and machine == "arm64":
        return "mps-or-cpu"
    if system == "Linux" and machine == "x86_64":
        return "cuda"
    raise ValueError("Nemotron suporta Mac Apple Silicon e Linux x64.")


def validate_libra_source(source, backend):
    names = [f"libra_tts/{name}" for name in LIBRA_SOURCE_FILES]
    names.append(f"libra_tts/{'torch' if backend == 'cuda' else 'mlx'}_backend.py")
    missing = [name for name in names if not (source / name).is_file() or (source / name).stat().st_size == 0]
    if missing:
        raise ValueError("Código Libra incompleto; arquivos ausentes ou vazios: " + ", ".join(missing) + ". Os arquivos existentes foram preservados.")


def load_libra_manifest():
    manifest_url = f"{LIBRA_RELEASE_URL}/manifest.json?sha256={LIBRA_MANIFEST_SHA256}"
    with urllib.request.urlopen(manifest_url, timeout=30, context=tls_context()) as response:
        data = response.read(MODEL_MANIFEST_MAX_BYTES + 1)
    if len(data) > MODEL_MANIFEST_MAX_BYTES:
        raise ValueError("Manifesto de modelos excedeu o tamanho permitido.")
    if hashlib.sha256(data).hexdigest() != LIBRA_MANIFEST_SHA256:
        raise ValueError("O manifesto de modelos do Libra não corresponde à versão fixada no instalador.")
    try:
        manifest = json.loads(data)
    except (UnicodeDecodeError, ValueError) as error:
        raise ValueError("Manifesto de modelos inválido.") from error
    if not isinstance(manifest, dict) or manifest.get("release") != LIBRA_RELEASE_TAG or not isinstance(manifest.get("assets"), list):
        raise ValueError("Manifesto de modelos inválido ou de outra release.")
    return manifest


def download_libra_models(directory):
    """Download the pinned Libra model files described by the release manifest."""
    manifest = load_libra_manifest()
    entries = {}
    for asset in manifest["assets"]:
        if not isinstance(asset, dict) or not isinstance(asset.get("path"), str):
            raise ValueError("Manifesto contém uma entrada de modelo inválida.")
        if asset["path"] in entries:
            raise ValueError("Manifesto contém caminhos de modelo duplicados.")
        entries[asset["path"]] = asset
    directory.mkdir(parents=True, exist_ok=True)
    for name in LIBRA_MODEL_FILES:
        manifest_path = f"libra/{name}"
        asset = entries.get(manifest_path)
        if not asset:
            raise ValueError(f"Arquivo ausente no manifesto de modelos: {manifest_path}")
        asset_name = asset.get("asset")
        digest = asset.get("sha256")
        size = asset.get("bytes")
        expected_url = f"{LIBRA_RELEASE_URL}/{asset_name}" if isinstance(asset_name, str) else ""
        if (not asset_name or Path(asset_name).name != asset_name or not re.fullmatch(r"[A-Za-z0-9._-]+", asset_name)
                or asset_name != Path(name).name or asset.get("download_url") != expected_url
                or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)
                or type(size) is not int or size <= 0):
            raise ValueError(f"Entrada inválida no manifesto de modelos: {manifest_path}")
        report(f"Baixando/reutilizando libra: {name}")
        verified_download(expected_url, directory / name, digest, size)


def prepare_libra(base):
    backend = libra_backend(platform.system(), platform.machine())
    if backend == "cuda":
        check_cuda()
    directory = base / "libra-tts"
    directory.mkdir(parents=True, exist_ok=True)
    source = directory / "source"
    if not source.exists():
        report("Obtendo código oficial do Libra (revisão fixa)")
        run(["git", "clone", LIBRA_SOURCE_REPOSITORY, str(source)])
        run(["git", "-C", str(source), "checkout", LIBRA_REVISION])
    validate_libra_source(source, backend)
    python = directory / ".venv/bin/python"
    if not python.exists():
        if (directory / ".venv").exists():
            raise ValueError("Ambiente Libra incompleto; foi preservado.")
        report("Criando ambiente Python isolado")
        run([sys.executable, "-m", "venv", str(directory / ".venv")])
    report("Instalando dependências do runtime")
    if backend == "cuda":
        report("Instalando PyTorch 2.9.1 / CUDA 12.8 no ambiente isolado (download adicional de vários GB)")
        run([str(python), "-m", "pip", "install", f"torch=={TORCH_VERSION}", "--index-url", NEMOTRON_TORCH_CUDA_INDEX])
        run([str(python), "-c", "import torch; assert torch.cuda.is_available(), 'PyTorch não inicializou CUDA; confira driver/GPU'"])
        run([str(python), "-m", "pip", "install", "safetensors>=0.4"])
    if (source / "pyproject.toml").is_file():
        run([str(python), "-m", "pip", "install", "--no-deps", str(source)])
    else:
        report("Reutilizando código local sem metadados de pacote; instalando dependências compatíveis")
    dependencies = ["numpy>=1.24", f"tokenizers=={LIBRA_TOKENIZERS_VERSION}", "soundfile>=0.12"]
    if backend == "mlx":
        dependencies.append("mlx>=0.29")
    run([str(python), "-m", "pip", "install", *dependencies])
    download_libra_models(directory / "model")
    report("Validando síntese Libra offline")
    run([str(python), "-c", "import sys; sys.path.insert(0, sys.argv[2]); from libra_tts import LibraTTS; import numpy as np; "
         f"m=LibraTTS(model=sys.argv[1],backend='{backend}',batch_size=1,compile=False); "
         "a=m.synthesize('Olá.',voice='nina',lang='pt'); assert a.size and np.isfinite(a).all()",
         str(directory / "model"), str(source)])


def install_nemotron_model(root):
    """Install the unchanged official checkpoint from the project's pinned release."""
    root.mkdir(parents=True, exist_ok=True)
    target = root / NEMOTRON_MODEL
    target.mkdir(parents=True, exist_ok=True)
    for name in NEMOTRON_FILES:
        if name == "model.safetensors":
            continue
        digest, size = NEMOTRON_ASSETS[name]
        verified_download(f"{NEMOTRON_RELEASE_URL}/{name}", target / name, digest, size)

    model_path = target / "model.safetensors"
    model_digest, model_size = NEMOTRON_ASSETS["model.safetensors"]
    if model_path.exists():
        with model_path.open("rb") as existing:
            valid = (model_path.is_file() and not model_path.is_symlink()
                     and model_path.stat().st_size == model_size
                     and hashlib.file_digest(existing, "sha256").hexdigest() == model_digest)
        if not valid:
            raise ValueError(
                "Arquivo existente não corresponde ao modelo oficial: model.safetensors. "
                "Preserve-o e revise antes de continuar.")
    else:
        with tempfile.TemporaryDirectory(prefix="nemotron-parts-", dir=root) as temporary:
            parts_dir = Path(temporary)
            downloaded = []
            for asset, digest, size in NEMOTRON_MODEL_PARTS:
                part = parts_dir / asset
                verified_download(f"{NEMOTRON_RELEASE_URL}/{asset}", part, digest, size)
                downloaded.append(part)
            fd, pending_name = tempfile.mkstemp(prefix="model.safetensors.", suffix=".part", dir=target)
            pending = Path(pending_name)
            try:
                with os.fdopen(fd, "wb") as combined:
                    for part in downloaded:
                        with part.open("rb") as source:
                            shutil.copyfileobj(source, combined)
                    combined.flush()
                    os.fsync(combined.fileno())
                with pending.open("rb") as combined:
                    valid = (pending.stat().st_size == model_size
                             and hashlib.file_digest(combined, "sha256").hexdigest() == model_digest)
                if not valid:
                    raise ValueError("As partes do Nemotron não formam o checkpoint oficial esperado.")
                pending.replace(model_path)
            finally:
                pending.unlink(missing_ok=True)

    notices = Path(__file__).resolve().parent.parent / "nemotron-local"
    for name in ("LICENSE-OpenMDW-1.1.txt", "NOTICE.md"):
        source = notices / name
        existing = target / name
        if existing.exists():
            if not existing.is_file() or existing.is_symlink():
                raise ValueError(f"Notice existente do Nemotron modificado; foi preservado: {name}")
            if existing.read_bytes() != source.read_bytes():
                raise ValueError(f"Notice existente do Nemotron modificado; foi preservado: {name}")
        else:
            shutil.copyfile(source, existing)
    return target


def cuda_library_path(venv):
    libraries = []
    for python in (venv / "lib").glob("python*"):
        nvidia = python / "site-packages/nvidia"
        if nvidia.is_dir():
            libraries.extend(str(path) for path in nvidia.glob("*/lib") if path.is_dir())
    return os.pathsep.join(sorted(set(libraries)))


def check_nemotron_platform():
    system, machine = platform.system(), platform.machine()
    backend = nemotron_backend(system, machine)
    if backend == "cuda":
        if sys.version_info[:2] != (3, 12):
            raise ValueError("O runtime CUDA do Nemotron usa Python 3.12. Execute o setup pelo script oficial (./setup.sh) para usar o Python fixado.")
        library = ctypes.util.find_library("portaudio")
        try:
            if not library:
                raise OSError("PortAudio não encontrado")
            ctypes.CDLL(library)
        except OSError as error:
            raise ValueError("PortAudio ausente ou incompatível. Instale a biblioteca de áudio do sistema (libportaudio2 no Ubuntu) e tente novamente. O setup não instala pacotes do sistema.") from error


def prepare_nemotron(base):
    check_nemotron_platform()
    backend = nemotron_backend(platform.system(), platform.machine())
    if backend == "cuda":
        check_cuda()
    directory = base / "nemotron"
    directory.mkdir(parents=True, exist_ok=True)
    model = install_nemotron_model(directory)
    python = directory / ".venv/bin/python"
    if not python.exists():
        if (directory / ".venv").exists():
            raise ValueError("Ambiente Nemotron incompleto; foi preservado.")
        run([sys.executable, "-m", "venv", str(directory / ".venv")])
    if backend == "cuda":
        report("Instalando PyTorch 2.9.1 / CUDA 12.8 no runtime isolado do Nemotron (download adicional de vários GB).")
        run([str(python), "-m", "pip", "install", f"torch=={TORCH_VERSION}",
             "--index-url", NEMOTRON_TORCH_CUDA_INDEX])
        run([str(python), "-c",
             "import torch; assert torch.cuda.is_available(), "
             "'PyTorch não inicializou CUDA; confira driver/GPU'"])
    else:
        report("Instalando PyTorch no runtime isolado do Nemotron.")
        run([str(python), "-m", "pip", "install", f"torch=={TORCH_VERSION}"])
    report("Instalando Transformers e dependências do checkpoint oficial.")
    run([str(python), "-m", "pip", "install",
         f"transformers=={NEMOTRON_TRANSFORMERS_VERSION}",
         f"tokenizers=={NEMOTRON_TOKENIZERS_VERSION}",
         "safetensors>=0.4",
         f"sounddevice=={SOUNDDEVICE_VERSION}", "numpy>=1.24",
         f"soxr=={NEMOTRON_SOXR_VERSION}"])
    # Importing validates the audio dependency without opening the microphone.
    try:
        run([str(python), "-c", "import sounddevice"])
    except subprocess.CalledProcessError as error:
        raise ValueError("O runtime de áudio não inicializou. Verifique o serviço de áudio da sessão; o erro completo está em Detalhes.") from error
    report("Validando carregamento e transcrição Nemotron oficial offline, sem acessar o microfone.")
    validate = Path(__file__).resolve().parent.parent / "nemotron-local/validate.py"
    libraries = cuda_library_path(directory / ".venv") if backend == "cuda" else ""
    run([str(python), str(validate), str(model)],
        extra_env={"LD_LIBRARY_PATH": libraries} if libraries else None)
    pending = directory / "capture.json.tmp"
    pending.write_text(json.dumps({
        "backend": "sounddevice",
        "version": SOUNDDEVICE_VERSION,
        "streaming": True,
        "cuda": backend == "cuda",
        "runtime": "transformers",
        "model": NEMOTRON_MODEL,
        "torch": TORCH_VERSION,
        "transformers": NEMOTRON_TRANSFORMERS_VERSION,
    }) + "\n")
    pending.replace(directory / "capture.json")


def preflight(components, base):
    libra_backend(platform.system(), platform.machine())
    if not (3, 11) <= sys.version_info[:2] <= (3, 13):
        raise ValueError("Use Python 3.11, 3.12 ou 3.13 para compatibilidade com os runtimes fixados.")
    if "nemotron" in components:
        check_nemotron_platform()
    needs_git = "libra" in components and not (base / "libra-tts/source").exists()
    if needs_git and not shutil.which("git"):
        raise ValueError("Git não encontrado. Instale Git e tente novamente.")
    if libra_backend(platform.system(), platform.machine()) == "cuda" and "libra" in components:
        check_cuda()
    if platform.system() == "Linux" and platform.machine() == "x86_64" and "nemotron" in components:
        check_cuda()


def prepare_all(base):
    report("Verificando os pré-requisitos para Libra e Nemotron antes de instalar.")
    preflight(("libra", "nemotron"), base)
    report("Pré-checagem concluída. Preparando Libra (1/2).")
    prepare_libra(base)
    report("Libra validado. Preparando Nemotron (2/2).")
    prepare_nemotron(base)
    report("Libra e Nemotron foram preparados e validados.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("component", choices=["all", "libra", "nemotron"])
    parser.add_argument("--confirm", action="store_true")
    parser.add_argument("--destination", type=Path, help="Diretório isolado para testar sem alterar a instalação atual")
    args = parser.parse_args()
    if not args.confirm:
        parser.error("Downloads e instalação exigem --confirm. 'all' prepara Libra e Nemotron.")
    base = (args.destination or Path.home() / ".local/share/opencode/voice-models").expanduser().resolve()
    base.mkdir(parents=True, exist_ok=True)
    previous_tempdir = tempfile.tempdir
    previous_tmpdir = os.environ.get("TMPDIR")
    with tempfile.TemporaryDirectory(prefix=".tmp-", dir=base) as temp_root:
        os.environ["TMPDIR"] = temp_root
        tempfile.tempdir = temp_root
        try:
            with (base / ".install.lock").open("a") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError as error:
                    raise ValueError("Já existe outra instalação de modelos em andamento. Aguarde a conclusão.") from error
                if args.component == "all":
                    prepare_all(base)
                else:
                    preflight((args.component,), base)
                    {"libra": prepare_libra, "nemotron": prepare_nemotron}[args.component](base)
                    report("Preparação concluída")
        finally:
            tempfile.tempdir = previous_tempdir
            if previous_tmpdir is None:
                os.environ.pop("TMPDIR", None)
            else:
                os.environ["TMPDIR"] = previous_tmpdir


if __name__ == "__main__":
    def interrupted(_signal, _frame):
        raise InterruptedError("Instalação interrompida; downloads parciais preservados.")
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except Exception as error:
        report(str(error))
        sys.exit(1)
