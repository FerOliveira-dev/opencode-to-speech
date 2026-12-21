"""Explicit, resumable setup for Libra and the selected local dictation runtime."""
import argparse
import ctypes
import ctypes.util
import fcntl
import hashlib
import http.client
import io
import json
import os
import platform
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import uuid
import wave
import zipfile
from pathlib import Path

LIBRA_REVISION = "2642632179db91866041ba1a90d0988705217a09"
MODEL_RELEASE_TAG = "voice-models-v1"
MODEL_RELEASE_URL = f"https://github.com/FerOliveira-dev/opencode-to-speech/releases/download/{MODEL_RELEASE_TAG}"
MODEL_MANIFEST_SHA256 = "b5ed122af1fef34bdec9e9151ed400ff61c7fe8e55e1f386285f64b7fb03f95b"
MODEL_MANIFEST_URL = f"{MODEL_RELEASE_URL}/manifest.json?sha256={MODEL_MANIFEST_SHA256}"
MODEL_MANIFEST_MAX_BYTES = 64 * 1024
LIBRA_SOURCE_FILES = ("__init__.py", "api.py", "config.py", "frontend.py", "prompt.py")
LIBRA_MODEL_FILES = ("config.json", "tokenizer.json", "model.safetensors", "codec.safetensors",
                     "frontend/en_lexicon.tsv", "frontend/en_acronyms.txt", "frontend/zh_rare_tokens.json")
WHISPER_MODEL_FILE = "ggml-large-v3-turbo-q5_0.bin"
NEMOTRON_MODEL = "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11"
NEMOTRON_ARCHIVE = NEMOTRON_MODEL + ".tar.bz2"
NEMOTRON_SHA256 = "a81909a1780d84cff16d73c15e13e67d9d81d8839faf14870d507d8499f7a61a"
NEMOTRON_BYTES = 475273363
NEMOTRON_FILES = ("encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt")
SHERPA_ONNX_VERSION = "2.0.4"
SOUNDDEVICE_VERSION = "0.5.6"
WHISPER_RUNTIME_VERSION = "0.0.12"
WHISPER_RUNTIME_URL = f"https://github.com/OpenWhispr/whisper.cpp/releases/download/{WHISPER_RUNTIME_VERSION}"
WHISPER_RUNTIMES = {
    ("Linux", "x86_64"): ("linux-x64-cuda", "0e58fb38921b4aed3537a43435a2209fa5095e90ec11f7ab6e863eafafb9d92d", 800070911),
    ("Darwin", "arm64"): ("darwin-arm64", "1bdd96ee22869f6ee431caab8443ae1b2dc01a44fa0f3507fe44df263a9b77f7", 1316946),
}
WHISPER_LICENSE_URL = f"https://raw.githubusercontent.com/OpenWhispr/whisper.cpp/{WHISPER_RUNTIME_VERSION}/LICENSE"
WHISPER_LICENSE_SHA256 = "94f29bbed6a22c35b992c5c6ebf0e7c92f13b836b90f36f461c9cf2f0f1d010d"
NETWORK_ENVIRONMENT = (
    "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY",
    "http_proxy", "https_proxy", "all_proxy", "no_proxy",
    "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE", "PIP_CERT",
    "GIT_SSL_CAINFO", "GIT_SSL_CAPATH",
)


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


def missing_files(directory, names):
    return [name for name in names if not (directory / name).is_file() or (directory / name).stat().st_size == 0]


def validate_libra_source(source, backend):
    names = [f"libra_tts/{name}" for name in LIBRA_SOURCE_FILES]
    names.append(f"libra_tts/{'torch' if backend == 'cuda' else 'mlx'}_backend.py")
    missing = missing_files(source, names)
    if missing:
        raise ValueError("Código Libra incompleto; arquivos ausentes ou vazios: " + ", ".join(missing) + ". Os arquivos existentes foram preservados.")


def load_model_manifest():
    with urllib.request.urlopen(MODEL_MANIFEST_URL, timeout=30, context=tls_context()) as response:
        data = response.read(MODEL_MANIFEST_MAX_BYTES + 1)
    if len(data) > MODEL_MANIFEST_MAX_BYTES:
        raise ValueError("Manifesto de modelos excedeu o tamanho permitido.")
    if hashlib.sha256(data).hexdigest() != MODEL_MANIFEST_SHA256:
        raise ValueError("Manifesto de modelos não corresponde à versão fixada no instalador.")
    try:
        manifest = json.loads(data)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError("Manifesto de modelos inválido.") from error
    if not isinstance(manifest, dict) or manifest.get("release") != MODEL_RELEASE_TAG or not isinstance(manifest.get("assets"), list):
        raise ValueError("Manifesto de modelos inválido ou de outra release.")
    return manifest


def download_model_assets(component, destination, names):
    if component not in ("libra", "whisper"):
        raise ValueError("Componente de modelo inválido.")
    manifest = load_model_manifest()
    prefix = component
    entries = {}
    for asset in manifest["assets"]:
        if not isinstance(asset, dict) or not isinstance(asset.get("path"), str):
            raise ValueError("Manifesto contém uma entrada de modelo inválida.")
        if asset["path"] in entries:
            raise ValueError("Manifesto contém caminhos de modelo duplicados.")
        entries[asset["path"]] = asset

    destination.mkdir(parents=True, exist_ok=True)
    for name in names:
        manifest_path = f"{prefix}/{name}"
        asset = entries.get(manifest_path)
        if not asset:
            raise ValueError(f"Arquivo ausente no manifesto de modelos: {manifest_path}")
        asset_name = asset.get("asset")
        digest = asset.get("sha256")
        size = asset.get("bytes")
        expected_url = f"{MODEL_RELEASE_URL}/{asset_name}" if isinstance(asset_name, str) else ""
        if (not asset_name or Path(asset_name).name != asset_name or not re.fullmatch(r"[A-Za-z0-9._-]+", asset_name)
                or asset_name != Path(name).name or asset.get("download_url") != expected_url
                or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)
                or type(size) is not int or size <= 0):
            raise ValueError(f"Entrada inválida no manifesto de modelos: {manifest_path}")
        report(f"Baixando/reutilizando {component}: {name}")
        verified_download(expected_url, destination / name, digest, size)


def prepare_libra_model(directory):
    download_model_assets("libra", directory / "model", LIBRA_MODEL_FILES)


def backend_for(system, machine):
    if system == "Darwin" and machine == "arm64":
        return "mlx"
    if system == "Linux" and machine in ("x86_64", "aarch64"):
        return "cuda"
    raise ValueError("Suporta Mac Apple Silicon e Linux com GPU NVIDIA/CUDA.")


def check_cuda():
    if not shutil.which("nvidia-smi"):
        raise ValueError("Driver NVIDIA ausente: instale o driver e confirme nvidia-smi antes de continuar.")
    run(["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"])


def report(message):
    print(message, flush=True)


def run(command):
    # Do not forward shell environment credentials to installers.
    environment = {key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "LANG", "XDG_RUNTIME_DIR", *NETWORK_ENVIRONMENT) if key in os.environ}
    # pip uses PIP_CERT (or Requests' bundle overrides), not SSL_CERT_FILE.
    if environment.get("SSL_CERT_FILE") and not any(environment.get(key) for key in ("PIP_CERT", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE")):
        environment["PIP_CERT"] = environment["SSL_CERT_FILE"]
    subprocess.run(command, check=True, env=environment, stdout=sys.stderr, stderr=sys.stderr)


def verified_download(url, target, digest, size):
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


def prepare_libra(base):
    backend = backend_for(platform.system(), platform.machine())
    if backend == "cuda":
        check_cuda()
    directory = base / "libra-tts"
    directory.mkdir(parents=True, exist_ok=True)
    source = directory / "source"
    if not source.exists():
        report("Obtendo código oficial do Libra (revisão fixa)")
        run(["git", "clone", "https://github.com/ekambrar100/Libra-TTS.git", str(source)])
        run(["git", "-C", str(source), "checkout", LIBRA_REVISION])
    validate_libra_source(source, backend)
    python = directory / ".venv/bin/python"
    if not python.exists():
        report("Criando ambiente Python isolado")
        run([sys.executable, "-m", "venv", str(directory / ".venv")])
    report("Instalando dependências do runtime")
    if backend == "cuda":
        report("Instalando PyTorch 2.9.1 / CUDA 12.8 no ambiente isolado (download adicional de vários GB)")
        run([str(python), "-m", "pip", "install", "torch==2.9.1", "--index-url", "https://download.pytorch.org/whl/cu128"])
        run([str(python), "-c", "import torch; assert torch.cuda.is_available(), 'PyTorch não inicializou CUDA; confira driver/GPU' "])
        run([str(python), "-m", "pip", "install", "safetensors>=0.4"])
    if (source / "pyproject.toml").is_file():
        run([str(python), "-m", "pip", "install", "--no-deps", str(source)])
    else:
        report("Reutilizando código local sem metadados de pacote; instalando dependências compatíveis")
    dependencies = ["numpy>=1.24", "tokenizers>=0.20", "soundfile>=0.12"]
    if backend == "mlx":
        dependencies.append("mlx>=0.29")
    run([str(python), "-m", "pip", "install", *dependencies])
    prepare_libra_model(directory)
    report("Validando síntese Libra offline")
    run([str(python), "-c", "import sys; sys.path.insert(0, sys.argv[2]); from libra_tts import LibraTTS; import numpy as np; "
         f"m=LibraTTS(model=sys.argv[1],backend='{backend}',batch_size=1,compile=False); "
          "a=m.synthesize('Olá.',voice='nina',lang='pt'); assert a.size and np.isfinite(a).all()", str(directory / "model"), str(source)])


def prepare_whisper(base):
    backend = backend_for(platform.system(), platform.machine())
    runtime = whisper_runtime()
    directory = base / "whisper-cpp"
    if backend == "cuda":
        check_cuda()
    directory.mkdir(parents=True, exist_ok=True)
    executable = install_whisper_runtime(directory, runtime)
    download_model_assets("whisper", directory, (WHISPER_MODEL_FILE,))
    run([str(executable), "--help"])
    validate_whisper_runtime(executable, directory / WHISPER_MODEL_FILE, backend)
    manifest = {"provider": "openwhispr", "version": WHISPER_RUNTIME_VERSION, "platform": runtime[0],
                "transport": "tcp", "executable": str(executable.relative_to(directory))}
    pending = directory / "runtime.json.tmp"
    pending.write_text(json.dumps(manifest) + "\n")
    pending.replace(directory / "runtime.json")
    report(f"Whisper OpenWhispr {WHISPER_RUNTIME_VERSION} validado e ativado; runtime anterior preservado.")


def whisper_runtime():
    runtime = WHISPER_RUNTIMES.get((platform.system(), platform.machine()))
    if not runtime:
        raise ValueError("Não há runtime Whisper pré-compilado validado para esta plataforma. Suporta Linux x64 com NVIDIA e Mac Apple Silicon; não haverá compilação nem fallback para CPU.")
    return runtime


def install_whisper_runtime(directory, runtime):
    variant, digest, size = runtime
    name = f"whisper-server-{variant}"
    archive = directory / ".downloads" / f"{name}.zip"
    verified_download(f"{WHISPER_RUNTIME_URL}/{name}.zip", archive, digest, size)
    root = directory / "runtimes"
    root.mkdir(exist_ok=True)
    destination = root / f"openwhispr-{WHISPER_RUNTIME_VERSION}-{variant}"
    expected = {name}
    if variant.endswith("-cuda"):
        expected.update(("libcudart.so.12", "libcublas.so.12", "libcublasLt.so.12", "CUDA-12.9-LICENSE.txt"))
    with tempfile.TemporaryDirectory(prefix=".unpack-", dir=root) as temporary:
        stage = Path(temporary) / "runtime"
        stage.mkdir()
        with zipfile.ZipFile(archive) as package:
            entries = package.infolist()
            if len(entries) != len(expected) or {entry.filename for entry in entries} != expected:
                raise ValueError("Conteúdo inesperado no pacote de runtime Whisper.")
            for entry in entries:
                if entry.file_size <= 0 or entry.file_size > 2 * 1024**3 or (entry.external_attr >> 16) & 0o170000 == 0o120000:
                    raise ValueError("Entrada inválida no pacote de runtime Whisper.")
                with package.open(entry) as source, (stage / entry.filename).open("wb") as target:
                    shutil.copyfileobj(source, target)
        (stage / name).rename(stage / "whisper-server")
        (stage / "whisper-server").chmod(0o755)
        # Upstream archives omit the MIT license; retrieve its pinned contents too.
        license_file = directory / ".downloads" / "OpenWhispr-LICENSE"
        verified_download(WHISPER_LICENSE_URL, license_file, WHISPER_LICENSE_SHA256, 1078)
        shutil.copyfile(license_file, stage / "LICENSE")
        if destination.exists():
            if destination.is_symlink() or {file.name for file in destination.iterdir()} != {file.name for file in stage.iterdir()}:
                raise ValueError(f"Runtime existente inconsistente: {destination}. Foi preservado.")
            for file in stage.iterdir():
                installed = destination / file.name
                if installed.is_symlink() or not installed.is_file() or file_digest(installed) != file_digest(file):
                    raise ValueError(f"Runtime existente inconsistente: {installed}. Foi preservado.")
        else:
            stage.rename(destination)
    return destination / "whisper-server"


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def validate_whisper_runtime(executable, model, backend):
    executable, model = executable.resolve(), model.resolve()
    report("Testando Whisper pré-compilado: carregamento na GPU e transcrição offline de silêncio.")
    with tempfile.TemporaryDirectory(prefix="voice-whisper-check-") as temporary:
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        prefix = "/" + uuid.uuid4().hex
        environment = {key: os.environ[key] for key in ("HOME", "PATH", "LANG", "TMPDIR") if key in os.environ}
        with tempfile.TemporaryFile(mode="w+") as log:
            child = subprocess.Popen([str(executable), "-m", str(model), "--host", "127.0.0.1", "--port", str(port),
                                      "--request-path", prefix, "--inference-path", "/v1/audio/transcriptions", "--public", temporary],
                                     env=environment, stdout=log, stderr=log, cwd=temporary)
            try:
                deadline = time.monotonic() + 40
                while True:
                    if child.poll() is not None or time.monotonic() >= deadline:
                        raise ValueError("Whisper não iniciou com o modelo e as bibliotecas locais.")
                    try:
                        status, _ = whisper_request(port, prefix + "/health")
                        if status == 200:
                            break
                    except OSError:
                        pass
                    time.sleep(0.15)
                public_status, _ = whisper_request(port, "/health")
                if public_status == 200:
                    raise ValueError("O runtime ignorou o prefixo privado das rotas.")
                audio = io.BytesIO()
                with wave.open(audio, "wb") as output:
                    output.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                    output.writeframes(b"\0" * 32000)
                boundary = uuid.uuid4().hex
                body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="silence.wav"\r\nContent-Type: audio/wav\r\n\r\n'.encode()
                        + audio.getvalue() + f'\r\n--{boundary}--\r\n'.encode())
                status, response = whisper_request(port, prefix + "/v1/audio/transcriptions", body, boundary)
                if status != 200 or not isinstance(json.loads(response).get("text"), str):
                    raise ValueError("Whisper não passou no teste de transcrição offline.")
                log.seek(0)
                diagnostic = log.read()
                if backend == "cuda" and not re.search(r"using CUDA\d+ backend", diagnostic):
                    raise ValueError("O runtime não confirmou uso de CUDA; fallback para CPU não será aceito.")
                if backend == "mlx" and not re.search(r"whisper_backend_init_gpu: using (?:MTL\d+|Metal) backend\b", diagnostic):
                    raise ValueError("O runtime não confirmou uso de Metal; fallback para CPU não será aceito.")
            except Exception:
                log.seek(0)
                report(log.read()[-6000:])
                raise
            finally:
                child.terminate()
                try:
                    child.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()


def whisper_request(port, path, body=None, boundary=None):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=45 if body else 1)
    try:
        connection.request("POST" if body else "GET", path, body,
                           {"Content-Type": f"multipart/form-data; boundary={boundary}"} if body else {})
        response = connection.getresponse()
        return response.status, response.read().decode()
    finally:
        connection.close()


def check_nemotron_platform():
    target = (platform.system(), platform.machine())
    if target not in (("Darwin", "arm64"), ("Linux", "x86_64")):
        raise ValueError("Nemotron suporta Mac Apple Silicon e Linux x64.")
    if target[0] == "Linux":
        library = ctypes.util.find_library("portaudio")
        try:
            if not library:
                raise OSError("PortAudio não encontrado")
            ctypes.CDLL(library)
        except OSError as error:
            raise ValueError("PortAudio ausente ou incompatível. Instale a biblioteca de áudio do sistema (libportaudio2 no Ubuntu) e tente novamente. O setup não instala pacotes do sistema.") from error


def install_nemotron_model(archive, root):
    """Stage only regular files under the expected root; never overwrite a model."""
    root.mkdir(parents=True, exist_ok=True)
    target = root / NEMOTRON_MODEL
    with tempfile.TemporaryDirectory(prefix=".nemotron-", dir=root) as temporary:
        stage = Path(temporary)
        seen = set()
        total = 0
        # Stream the bzip archive once, rather than decompressing it for each file.
        with tarfile.open(archive, mode="r|bz2") as package:
            for member in package:
                path = Path(member.name)
                if (path.is_absolute() or ".." in path.parts or not path.parts
                        or path.parts[0] != NEMOTRON_MODEL or member.name in seen
                        or not (member.isdir() or member.isfile())):
                    raise ValueError("Conteúdo inesperado no pacote Nemotron.")
                seen.add(member.name)
                total += member.size
                if len(seen) > 128 or member.size < 0 or total > 1024 * 1024 * 1024:
                    raise ValueError("Pacote Nemotron excedeu os limites permitidos.")
                output = stage / path
                if member.isdir():
                    output.mkdir(parents=True, exist_ok=True)
                else:
                    output.parent.mkdir(parents=True, exist_ok=True)
                    with package.extractfile(member) as source, output.open("xb") as destination:
                        shutil.copyfileobj(source, destination)
        model = stage / NEMOTRON_MODEL
        required = (*NEMOTRON_FILES, "test_wavs/fr.wav", "README.md")
        if missing_files(model, required):
            raise ValueError("Pacote Nemotron incompleto; instalação existente preservada.")
        if target.exists():
            for name in required:
                existing = target / name
                expected = model / name
                if not existing.is_file() or existing.is_symlink():
                    raise ValueError("Modelo Nemotron existente incompleto; foi preservado.")
                with existing.open("rb") as left, expected.open("rb") as right:
                    if hashlib.file_digest(left, "sha256").digest() != hashlib.file_digest(right, "sha256").digest():
                        raise ValueError("Modelo Nemotron existente modificado; foi preservado.")
            report("Reutilizando modelo Nemotron verificado.")
        else:
            notices = Path(__file__).resolve().parents[1] / "nemotron-local"
            for name in ("LICENSE-OpenMDW-1.1.txt", "NOTICE.md"):
                shutil.copyfile(notices / name, model / name)
            model.rename(target)
    return target


def prepare_nemotron(base):
    check_nemotron_platform()
    directory = base / "nemotron"
    directory.mkdir(parents=True, exist_ok=True)
    archive = directory / NEMOTRON_ARCHIVE
    verified_download(f"{MODEL_RELEASE_URL}/{NEMOTRON_ARCHIVE}", archive, NEMOTRON_SHA256, NEMOTRON_BYTES)
    model = install_nemotron_model(archive, directory)
    python = directory / ".venv/bin/python"
    if not python.exists():
        if (directory / ".venv").exists():
            raise ValueError("Ambiente Nemotron incompleto; foi preservado.")
        run([sys.executable, "-m", "venv", str(directory / ".venv")])
    report("Instalando runtime Nemotron isolado (sherpa-onnx/CPU).")
    run([str(python), "-m", "pip", "install", f"sherpa-onnx=={SHERPA_ONNX_VERSION}",
         f"sounddevice=={SOUNDDEVICE_VERSION}", "numpy>=1.24"])
    # Importing validates the audio dependency without opening the microphone.
    try:
        run([str(python), "-c", "import sounddevice"])
    except subprocess.CalledProcessError as error:
        raise ValueError("O runtime de áudio não inicializou. Verifique o serviço de áudio da sessão; o erro completo está em Detalhes.") from error
    report("Validando carregamento e transcrição Nemotron offline, sem acessar o microfone.")
    validate = Path(__file__).resolve().parents[1] / "nemotron-local/validate.py"
    run([str(python), str(validate), str(model)])
    pending = directory / "capture.json.tmp"
    pending.write_text(json.dumps({"backend": "sounddevice", "version": SOUNDDEVICE_VERSION, "streaming": True}) + "\n")
    pending.replace(directory / "capture.json")


def preflight(components, base):
    backend_for(platform.system(), platform.machine())
    if not (3, 11) <= sys.version_info[:2] <= (3, 13):
        raise ValueError("Use Python 3.11, 3.12 ou 3.13 para compatibilidade com os runtimes fixados.")

    libra_source = base / "libra-tts/source"
    if "whisper" in components:
        whisper_runtime()
    if "nemotron" in components:
        check_nemotron_platform()
    needs_git = "libra" in components and not libra_source.exists()
    if needs_git and not shutil.which("git"):
        raise ValueError("Git não encontrado. Instale Git e tente novamente.")

    backend = backend_for(platform.system(), platform.machine())
    if backend == "cuda":
        if "libra" in components:
            check_cuda()
        if "whisper" in components:
            check_cuda()


def prepare_all(base, stt="whisper"):
    if stt not in ("whisper", "nemotron"):
        raise ValueError("Escolha whisper ou nemotron.")
    components = ("libra", stt)
    report(f"Verificando os pré-requisitos para Libra e {stt} antes de instalar.")
    preflight(components, base)
    report("Pré-checagem concluída. Preparando Libra (1/2).")
    prepare_libra(base)
    report(f"Libra validado. Preparando {stt} (2/2).")
    (prepare_whisper if stt == "whisper" else prepare_nemotron)(base)
    save_stt_selection(base, stt)
    report(f"Libra e {stt} foram preparados e validados.")
    report("Configurações de ditado já salvas no OpenCode são preservadas; escolha o provedor em Settings → Voice se necessário.")


def save_stt_selection(base, stt):
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=base, prefix=".stt-", delete=False) as output:
        json.dump({"provider": stt}, output)
    Path(output.name).replace(base / "stt.json")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("component", choices=["all", "libra", "whisper", "nemotron"])
    parser.add_argument("--stt", choices=["whisper", "nemotron"], default="whisper",
                        help="Ditado preparado junto com Libra quando component=all")
    parser.add_argument("--confirm", action="store_true")
    parser.add_argument("--destination", type=Path, help="Diretório isolado para testar sem alterar a instalação atual")
    args = parser.parse_args()
    if not args.confirm:
        parser.error("Downloads e instalação exigem --confirm. 'all' prepara Libra e o ditado escolhido com --stt.")
    base = (args.destination or Path.home() / ".local/share/opencode/voice-models").expanduser().resolve()
    base.mkdir(parents=True, exist_ok=True)
    with (base / ".install.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise ValueError("Já existe outra instalação de modelos em andamento. Aguarde a conclusão.") from error
        if args.component == "all":
            prepare_all(base, args.stt)
        else:
            preflight((args.component,), base)
            {"libra": prepare_libra, "whisper": prepare_whisper, "nemotron": prepare_nemotron}[args.component](base)
            if args.component in ("whisper", "nemotron"):
                save_stt_selection(base, args.component)
            report("Preparação concluída")


if __name__ == "__main__":
    def interrupted(_signal, _frame):
        raise InterruptedError("Instalação interrompida; downloads parciais preservados.")
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except Exception as error:
        report(str(error))
        sys.exit(1)
