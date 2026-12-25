import hashlib
import importlib.util
import io
import json
import os
import ssl
import subprocess
import tarfile
import tempfile
import threading
import unittest
import urllib.error
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("installer", Path(__file__).parent.parent / "tools/voice-setup-cli/install.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


class InstallerTest(unittest.TestCase):
    def setUp(self):
        # Unit doubles need no installed third-party TLS dependency. Real
        # certificate handshakes are covered independently below.
        context = patch.object(installer, "tls_context", return_value=ssl.create_default_context())
        context.start()
        self.addCleanup(context.stop)

    def libra_fixture(self, base, model=True):
        source = base / "libra-tts/source"
        for name in [*installer.LIBRA_SOURCE_FILES, "mlx_backend.py", "torch_backend.py"]:
            file = source / "libra_tts" / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("# synthetic fixture\n")
        if model:
            for name in installer.LIBRA_MODEL_FILES:
                file = base / "libra-tts/model" / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"synthetic")
        return source

    def test_whisper_prebuilt_does_not_require_git_compiler_or_nvcc(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.shutil, "which", return_value=None):
                installer.preflight(("whisper",), base)
            self.assertFalse((base / "whisper-cpp/bin/whisper-server").exists())
    def test_completed_file_is_reused_without_network(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "model.bin"
            target.write_bytes(b"synthetic")
            with patch.object(installer.urllib.request, "urlopen", side_effect=AssertionError("network forbidden")):
                installer.verified_download("https://example.invalid", target, hashlib.sha256(b"synthetic").hexdigest(), 9)

    def test_inconsistent_existing_file_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "model.bin"
            target.write_bytes(b"original")
            with self.assertRaises(ValueError):
                installer.verified_download("https://example.invalid", target, "0" * 64, 9)
            self.assertEqual(target.read_bytes(), b"original")

    def test_download_progress_and_checksum_are_reported(self):
        data = b"fixture download"
        response = io.BytesIO(data)
        response.status = 200
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.urllib.request, "urlopen", return_value=response), patch.object(installer, "report") as report:
            target = Path(directory) / "asset.bin"
            installer.verified_download("https://example.invalid/asset.bin", target, hashlib.sha256(data).hexdigest(), len(data))
            self.assertEqual(target.read_bytes(), data)
            messages = [call.args[0] for call in report.call_args_list]
            self.assertTrue(any("100.0%" in message and "MiB/s" in message for message in messages))
            self.assertTrue(any("SHA-256" in message for message in messages))

    def test_bad_download_digest_never_activates_partial_file(self):
        response = io.BytesIO(b"bad")
        response.status = 200
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.urllib.request, "urlopen", return_value=response):
            target = Path(directory) / "asset.bin"
            with self.assertRaisesRegex(ValueError, "checksum"):
                installer.verified_download("https://example.invalid", target, "0" * 64, 3)
            self.assertFalse(target.exists())
            self.assertTrue(target.with_name("asset.bin.part").exists())

    def test_incorrect_download_size_never_activates_file(self):
        for expected_size in (2, 4):
            with self.subTest(expected_size=expected_size), tempfile.TemporaryDirectory() as directory:
                response = io.BytesIO(b"abc")
                response.status = 200
                target = Path(directory) / "asset.bin"
                with patch.object(installer.urllib.request, "urlopen", return_value=response):
                    with self.assertRaises(ValueError):
                        installer.verified_download("https://example.invalid", target, hashlib.sha256(b"abc").hexdigest(), expected_size)
                self.assertFalse(target.exists())

    def test_backend_selection(self):
        for system, machine, expected in [("Darwin", "arm64", "mlx"), ("Linux", "x86_64", "cuda"), ("Linux", "aarch64", "cuda")]:
            with self.subTest(system=system, machine=machine):
                self.assertEqual(installer.backend_for(system, machine), expected)
        for system, machine in [("Windows", "AMD64"), ("Darwin", "x86_64"), ("Linux", "i686")]:
            with self.subTest(system=system, machine=machine), self.assertRaises(ValueError):
                installer.backend_for(system, machine)

    def test_cuda_missing_driver_stops_before_installation(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.shutil, "which", return_value=None), patch.object(installer, "run") as run:
            with self.assertRaisesRegex(ValueError, "Driver NVIDIA ausente"):
                installer.prepare_libra(Path(directory))
            run.assert_not_called()
            self.assertFalse((Path(directory) / "libra-tts").exists())

    def test_whisper_cuda_does_not_require_toolkit(self):
        with patch.object(installer.shutil, "which", side_effect=lambda name: "/usr/bin/nvidia-smi" if name == "nvidia-smi" else None), patch.object(installer, "run") as run:
            installer.check_cuda()
            run.assert_called_once()

    def test_linux_arm64_stops_before_download_instead_of_building_or_using_cpu(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="aarch64"), patch.object(installer, "verified_download") as download:
            with self.assertRaisesRegex(ValueError, "pré-compilado"):
                installer.preflight(("libra", "whisper"), Path(directory))
            download.assert_not_called()

    def test_cuda_libra_installs_isolated_torch_and_selects_cuda_weights(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            self.libra_fixture(base)
            (base / "libra-tts/source/pyproject.toml").write_text("[build-system]\nrequires = []\nbuild-backend = 'setuptools.build_meta'\n")
            with patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda"), patch.object(installer.subprocess, "check_output", return_value=installer.LIBRA_REVISION), patch.object(installer, "download_model_assets") as download, patch.object(installer, "run") as run:
                installer.prepare_libra(base)
            commands = [call.args[0] for call in run.call_args_list]
            torch = next(command for command in commands if "torch==2.9.1" in command)
            self.assertEqual(torch[0], str(base / "libra-tts/.venv/bin/python"))
            self.assertIn("https://download.pytorch.org/whl/cu128", torch)
            self.assertTrue(any("--no-deps" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.LIBRA_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertFalse(any("huggingface_hub" in part for command in commands for part in command))
            self.assertTrue(any("backend='cuda'" in part for command in commands for part in command))
            download.assert_called_once_with("libra", base / "libra-tts/model", installer.LIBRA_MODEL_FILES)

    def test_existing_source_without_git_or_package_metadata_is_reused(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            source = self.libra_fixture(base)
            with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.subprocess, "check_output", side_effect=AssertionError("git forbidden")), patch.object(installer, "download_model_assets") as download, patch.object(installer, "run") as run:
                installer.prepare_libra(base)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertFalse(any(command[0] == "git" for command in commands))
            self.assertFalse(any("huggingface_hub" in part for command in commands for part in command))
            self.assertTrue(any("mlx>=0.29" in command for command in commands))
            download.assert_called_once_with("libra", base / "libra-tts/model", installer.LIBRA_MODEL_FILES)
            self.assertEqual((source / "libra_tts/api.py").read_text(), "# synthetic fixture\n")

    def test_incomplete_source_reports_missing_file_without_overwriting(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            source = self.libra_fixture(base)
            (source / "libra_tts/api.py").unlink()
            with self.assertRaisesRegex(ValueError, "libra_tts/api.py"):
                installer.validate_libra_source(source, "mlx")
            self.assertTrue((source / "libra_tts/config.py").exists())

    def test_libra_model_files_use_release_manifest_and_versioned_github_urls(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            release_tag, release_url, _ = installer.MODEL_RELEASES["libra"]
            manifest_assets = []
            for name in installer.LIBRA_MODEL_FILES:
                content = b"synthetic " + name.encode()
                asset_name = Path(name).name
                manifest_assets.append({
                    "path": f"libra/{name}",
                    "asset": asset_name,
                    "bytes": len(content),
                    "sha256": hashlib.sha256(content).hexdigest(),
                    "download_url": f"{release_url}/{asset_name}",
                })
            manifest = {"release": release_tag, "assets": manifest_assets}
            target = base / "libra-tts/model"
            with patch.object(installer, "load_model_manifest", return_value=manifest), patch.object(installer, "verified_download") as download:
                installer.prepare_libra_model(base / "libra-tts")
            self.assertEqual(download.call_count, len(installer.LIBRA_MODEL_FILES))
            for name, call in zip(installer.LIBRA_MODEL_FILES, download.call_args_list):
                args = call.args
                self.assertEqual(args[0], f"{release_url}/{Path(name).name}")
                self.assertEqual(args[1], target / name)

    def test_whisper_model_uses_its_own_release(self):
        release_tag, release_url, _ = installer.MODEL_RELEASES["whisper"]
        content = b"whisper fixture"
        asset = {
            "path": f"whisper/{installer.WHISPER_MODEL_FILE}",
            "asset": installer.WHISPER_MODEL_FILE,
            "bytes": len(content),
            "sha256": hashlib.sha256(content).hexdigest(),
            "download_url": f"{release_url}/{installer.WHISPER_MODEL_FILE}",
        }
        manifest = {"release": release_tag, "assets": [asset]}
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "load_model_manifest", return_value=manifest) as load, \
                patch.object(installer, "verified_download") as download:
            installer.download_model_assets(
                "whisper", Path(directory), (installer.WHISPER_MODEL_FILE,))
        load.assert_called_once_with("whisper")
        download.assert_called_once_with(
            f"{release_url}/{installer.WHISPER_MODEL_FILE}",
            Path(directory) / installer.WHISPER_MODEL_FILE,
            asset["sha256"], len(content))

    def test_model_manifests_are_pinned_per_component(self):
        for component, (release_tag, release_url, _) in installer.MODEL_RELEASES.items():
            with self.subTest(component=component):
                self.assertNotEqual(release_tag, "voice-models-v1")
                self.assertIn(release_tag, release_url)
                self.assertRegex(installer.MODEL_RELEASES[component][2], r"^[0-9a-f]{64}$")

    def test_manifest_digest_is_pinned_before_entries_are_used(self):
        release_tag, release_url, _ = installer.MODEL_RELEASES["libra"]
        data = json.dumps({"release": release_tag, "assets": []}).encode()
        response = io.BytesIO(data)
        with patch.dict(installer.MODEL_RELEASES, {"libra": (
                release_tag, release_url, hashlib.sha256(data).hexdigest())}), \
                patch.object(installer.urllib.request, "urlopen", return_value=response) as urlopen:
            manifest = installer.load_model_manifest("libra")
        self.assertEqual(manifest["release"], release_tag)
        urlopen.assert_called_once_with(
            f"{release_url}/manifest.json?sha256={hashlib.sha256(data).hexdigest()}",
            timeout=30, context=installer.tls_context())

    def test_unpinned_or_invalid_manifest_is_rejected(self):
        response = io.BytesIO(b'{"release":"voice-models-v1","assets":[]}')
        with patch.object(installer.urllib.request, "urlopen", return_value=response), self.assertRaisesRegex(ValueError, "não corresponde"):
            installer.load_model_manifest("libra")

    def test_manifest_cannot_redirect_asset_download_to_another_host(self):
        asset = {
            "path": "whisper/ggml-large-v3-turbo-q5_0.bin",
            "asset": "ggml-large-v3-turbo-q5_0.bin",
            "bytes": 1,
            "sha256": "0" * 64,
            "download_url": "https://huggingface.co/malicious.bin",
        }
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "load_model_manifest", return_value={"release": installer.MODEL_RELEASES["whisper"][0], "assets": [asset]}), patch.object(installer, "verified_download") as download:
            with self.assertRaisesRegex(ValueError, "Entrada inválida"):
                installer.download_model_assets("whisper", Path(directory), (installer.WHISPER_MODEL_FILE,))
        download.assert_not_called()

    def test_whisper_activates_versioned_runtime_only_after_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            executable = base / "whisper-cpp/runtimes/openwhispr-0.0.12-linux-x64-cuda/whisper-server"
            with patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda"), patch.object(installer, "install_whisper_runtime", return_value=executable), patch.object(installer, "download_model_assets"), patch.object(installer, "run"), patch.object(installer, "validate_whisper_runtime") as validate:
                validate.side_effect = ValueError("incompatible GPU")
                with self.assertRaisesRegex(ValueError, "incompatible GPU"):
                    installer.prepare_whisper(base)
                self.assertFalse((base / "whisper-cpp/runtime.json").exists())
                validate.side_effect = None
                installer.prepare_whisper(base)
            manifest = json.loads((base / "whisper-cpp/runtime.json").read_text())
            self.assertEqual(manifest["version"], "0.0.12")
            self.assertEqual(manifest["transport"], "tcp")

    def test_runtime_archive_extraction_is_pinned_and_preserves_old_server(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            old = root / "bin/whisper-server"
            old.parent.mkdir()
            old.write_bytes(b"old server")
            def download(url, target, digest, size):
                target.parent.mkdir(parents=True, exist_ok=True)
                if url == installer.WHISPER_LICENSE_URL:
                    target.write_bytes(b"MIT fixture")
                else:
                    self.assertIn("/0.0.12/whisper-server-darwin-arm64.zip", url)
                    self.assertEqual(digest, installer.WHISPER_RUNTIMES[("Darwin", "arm64")][1])
                    with zipfile.ZipFile(target, "w") as package:
                        package.writestr("whisper-server-darwin-arm64", b"new server")
            with patch.object(installer, "verified_download", side_effect=download):
                executable = installer.install_whisper_runtime(root, installer.WHISPER_RUNTIMES[("Darwin", "arm64")])
                self.assertEqual(executable.read_bytes(), b"new server")
                self.assertEqual(old.read_bytes(), b"old server")
                self.assertEqual(installer.install_whisper_runtime(root, installer.WHISPER_RUNTIMES[("Darwin", "arm64")]), executable)
                executable.write_bytes(b"modified")
                with self.assertRaisesRegex(ValueError, "preservado"):
                    installer.install_whisper_runtime(root, installer.WHISPER_RUNTIMES[("Darwin", "arm64")])
                self.assertEqual(executable.read_bytes(), b"modified")

    def test_runtime_archive_rejects_traversal_before_extraction(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def download(url, target, digest, size):
                target.parent.mkdir(parents=True, exist_ok=True)
                with zipfile.ZipFile(target, "w") as package:
                    package.writestr("../escape", b"bad")
            with patch.object(installer, "verified_download", side_effect=download):
                with self.assertRaisesRegex(ValueError, "Conteúdo inesperado"):
                    installer.install_whisper_runtime(root, installer.WHISPER_RUNTIMES[("Darwin", "arm64")])
            self.assertFalse((root / "escape").exists())

    def test_runtime_validation_requires_gpu_and_always_stops_the_process(self):
        for backend, diagnostic, succeeds in [
            ("cuda", "using CUDA0 backend", True),
            ("cuda", "using CUDA12 backend", True),
            ("cuda", "using CPU backend", False),
            ("cuda", "found CUDA0 device", False),
            ("cuda", "whisper_backend_init_gpu: using MTL0 backend", False),
            ("mlx", "whisper_backend_init_gpu: using MTL0 backend", True),
            ("mlx", "whisper_backend_init_gpu: using MTL12 backend", True),
            ("mlx", "whisper_backend_init_gpu: using Metal backend", True),
            ("mlx", "whisper_backend_init_gpu: using CPU backend", False),
            ("mlx", "whisper_backend_init_gpu: using CUDA0 backend", False),
            ("mlx", "ggml_metal_init: found device: Apple M2", False),
            ("mlx", "GPU name: MTL0 (Apple M2)", False),
            ("mlx", "Metal support compiled; using CPU backend", False),
            ("mlx", "using Metal backend", False),
            ("mlx", "whisper_backend_init_gpu: using Metal backendFake", False),
        ]:
            with self.subTest(backend=backend, diagnostic=diagnostic):
                class Child:
                    stopped = False
                    def poll(self):
                        return None
                    def terminate(self):
                        self.stopped = True
                    def wait(self, timeout=None):
                        return 0
                child = Child()
                def start(args, **options):
                    options["stdout"].write(diagnostic)
                    options["stdout"].flush()
                    self.assertIn("127.0.0.1", args)
                    self.assertNotIn("SECRET", options["env"])
                    self.assertIn("--request-path", args)
                    return child
                with patch.dict(installer.os.environ, {"SECRET": "not forwarded"}), patch.object(installer.subprocess, "Popen", side_effect=start), patch.object(installer, "whisper_request", side_effect=[(200, "{}"), (404, ""), (200, '{"text":""}')]):
                    if succeeds:
                        installer.validate_whisper_runtime(Path("/fixture/whisper-server"), Path("/fixture/model"), backend)
                    else:
                        with self.assertRaisesRegex(ValueError, "fallback"):
                            installer.validate_whisper_runtime(Path("/fixture/whisper-server"), Path("/fixture/model"), backend)
                self.assertTrue(child.stopped)

    def test_all_preflight_failure_stops_before_preparing_either_component(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "preflight", side_effect=ValueError("missing nvcc")), patch.object(installer, "prepare_libra") as libra, patch.object(installer, "prepare_whisper") as whisper:
            with self.assertRaisesRegex(ValueError, "missing nvcc"):
                installer.prepare_all(Path(directory))
        libra.assert_not_called()
        whisper.assert_not_called()

    def test_all_prepares_libra_then_whisper_after_preflight(self):
        order = []
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "preflight", side_effect=lambda components, base: order.append(("preflight", components))), patch.object(installer, "prepare_libra", side_effect=lambda base: order.append(("libra", base))), patch.object(installer, "prepare_whisper", side_effect=lambda base: order.append(("whisper", base))), patch.object(installer, "report"):
            installer.prepare_all(Path(directory))
        self.assertEqual(order, [
            ("preflight", ("libra", "whisper")),
            ("libra", Path(directory)),
            ("whisper", Path(directory)),
        ])

    def test_all_preflight_accepts_driver_without_cuda_toolkit(self):
        def which(name):
            if name in ("git", "nvidia-smi", "cc", "c++"):
                return f"/usr/bin/{name}"
            return None
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.shutil, "which", side_effect=which), patch.object(installer, "run") as run:
            installer.preflight(("libra", "whisper"), Path(directory))
        self.assertEqual(run.call_count, 2, "only the NVIDIA driver checks ran")

    def test_cli_all_runs_combined_installer(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.sys, "argv", ["install.py", "all", "--confirm", "--destination", directory]), patch.object(installer, "prepare_all") as prepare:
            installer.main()
        prepare.assert_called_once()

    def test_cli_uses_disk_temp_inside_models_and_restores_environment(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            previous_tmpdir = installer.os.environ.get("TMPDIR")
            observed = {}

            def prepare(base_directory, stt):
                observed["TMPDIR"] = installer.os.environ.get("TMPDIR")
                observed["tempdir"] = installer.tempfile.tempdir
                observed["base"] = base_directory

            with patch.object(installer.sys, "argv", ["install.py", "all", "--confirm", "--destination", directory]), \
                    patch.object(installer, "prepare_all", side_effect=prepare):
                installer.main()

            self.assertEqual(observed["base"], base.resolve())
            self.assertTrue(observed["TMPDIR"])
            self.assertTrue(observed["tempdir"])
            self.assertEqual(Path(observed["TMPDIR"]).parent, base.resolve())
            self.assertEqual(observed["tempdir"], observed["TMPDIR"])
            self.assertFalse(Path(observed["TMPDIR"]).exists())
            self.assertEqual(installer.os.environ.get("TMPDIR"), previous_tmpdir)

    def test_concurrent_installers_cannot_write_the_same_models(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.sys, "argv", ["install.py", "all", "--confirm", "--destination", directory]), patch.object(installer, "prepare_all") as prepare:
            with (Path(directory) / ".install.lock").open("a") as lock:
                installer.fcntl.flock(lock, installer.fcntl.LOCK_EX | installer.fcntl.LOCK_NB)
                with self.assertRaisesRegex(ValueError, "outra instalação"):
                    installer.main()
            prepare.assert_not_called()

    def test_nemotron_model_downloads_pinned_release_assets_and_reassembles_weights(self):
        checkpoint = b"official checkpoint fixture"
        parts = (b"official ", b"checkpoint fixture")
        part_records = tuple(
            (name, hashlib.sha256(content).hexdigest(), len(content))
            for (name, _, _), content in zip(installer.NEMOTRON_MODEL_PARTS, parts))
        model_assets = dict(installer.NEMOTRON_ASSETS)
        model_assets["model.safetensors"] = (
            hashlib.sha256(checkpoint).hexdigest(), len(checkpoint))

        def download(url, target, digest, size):
            if target.name in {record[0] for record in part_records}:
                content = parts[[record[0] for record in part_records].index(target.name)]
                target.write_bytes(content)

        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download", side_effect=download) as fetch, \
                patch.object(installer, "NEMOTRON_ASSETS", model_assets), \
                patch.object(installer, "NEMOTRON_MODEL_PARTS", part_records):
            root = Path(directory)
            model = installer.install_nemotron_model(root)
            self.assertEqual(model, root / installer.NEMOTRON_MODEL)
            self.assertEqual(fetch.call_count, len(installer.NEMOTRON_FILES) - 1 + len(part_records))
            calls = {call.args[1].name: call.args for call in fetch.call_args_list}
            self.assertEqual(
                set(calls),
                (set(installer.NEMOTRON_FILES) - {"model.safetensors"})
                | {record[0] for record in part_records})
            for name in set(installer.NEMOTRON_FILES) - {"model.safetensors"}:
                digest, size = model_assets[name]
                url, target, expected_digest, expected_size = calls[name]
                self.assertEqual(target, model / name)
                self.assertEqual(url, f"{installer.NEMOTRON_RELEASE_URL}/{name}")
                self.assertEqual(expected_digest, digest)
                self.assertEqual(expected_size, size)
            for name, digest, size in part_records:
                url, _, expected_digest, expected_size = calls[name]
                self.assertEqual(url, f"{installer.NEMOTRON_RELEASE_URL}/{name}")
                self.assertEqual((expected_digest, expected_size), (digest, size))
            self.assertEqual((model / "model.safetensors").read_bytes(), checkpoint)
            self.assertTrue((model / "NOTICE.md").is_file())
            self.assertTrue((model / "LICENSE-OpenMDW-1.1.txt").is_file())

    def test_nemotron_model_rejects_modified_notices_without_overwriting(self):
        assets = dict(installer.NEMOTRON_ASSETS)
        assets["model.safetensors"] = (hashlib.sha256(b"fixture").hexdigest(), 7)
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download"), \
                patch.object(installer, "NEMOTRON_ASSETS", assets):
            root = Path(directory)
            model_dir = root / installer.NEMOTRON_MODEL
            model_dir.mkdir()
            (model_dir / "model.safetensors").write_bytes(b"fixture")
            model = installer.install_nemotron_model(root)
            (model / "NOTICE.md").write_text("modificado")
            with self.assertRaisesRegex(ValueError, "NOTICE.md"):
                installer.install_nemotron_model(root)
            self.assertEqual((model / "NOTICE.md").read_text(), "modificado")

    def test_nemotron_model_updates_the_previous_punctuation_notice(self):
        assets = dict(installer.NEMOTRON_ASSETS)
        assets["model.safetensors"] = (hashlib.sha256(b"fixture").hexdigest(), 7)
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download"), \
                patch.object(installer, "NEMOTRON_ASSETS", assets):
            root = Path(directory)
            model_dir = root / installer.NEMOTRON_MODEL
            model_dir.mkdir()
            (model_dir / "model.safetensors").write_bytes(b"fixture")
            model = installer.install_nemotron_model(root)
            source = Path(__file__).resolve().parents[1] / "tools/nemotron-local/NOTICE.md"
            old = source.read_text().replace(
                "These unchanged files come from the official checkpoint at the pinned\n"
                "revision. The project distributes them in its `nemotron-model-v1` GitHub\n"
                "Release; the 2.55 GB weights file is split into two release assets and\n"
                "reassembled and verified by the installer. No third-party conversions or\n"
                "quantized ONNX exports are used:",
                "The installer downloads these files directly from the official checkpoint at\n"
                "the pinned revision, without third-party conversions or quantized ONNX\n"
                "exports:")
            old = old.replace(
                "Runtime: Hugging Face Transformers 5.27.1 (`AutoProcessor` and\n"
                "`AutoModelForRNNT`) with PyTorch 2.9.1. The checkpoint runs in `float16` on\n"
                "CUDA on Linux and on MPS on Apple Silicon, falling back to `float32` on CPU,\n"
                "using the official cache-aware streaming processor options and\n"
                "encoder/decoder caches. No sherpa-onnx graphs or third-party FP16 ONNX\n"
                "conversions are installed or used.",
                "Runtime: Hugging Face Transformers 5.27.1 (`AutoProcessor` and\n"
                "`AutoModelForRNNT`) with PyTorch 2.9.1. The checkpoint runs in `float16` on\n"
                "CUDA on Linux and on Apple Silicon, using the official cache-aware streaming\n"
                "processor options and encoder/decoder caches. No sherpa-onnx graphs or\n"
                "third-party FP16 ONNX conversions are installed or used.")
            old = old.replace(
                "smoke test of the model loader; it is not part of the checkpoint.\n",
                "smoke test of the model loader; it is not part of the checkpoint. The local\n"
                "punctuation model is documented in `NOTICE-PUNCTUATION.md`.\n")
            self.assertEqual(
                hashlib.sha256(old.encode()).hexdigest(),
                installer.NEMOTRON_LEGACY_NOTICE_SHA256)
            (model / "NOTICE.md").write_text(old)
            installer.install_nemotron_model(root)
            self.assertEqual((model / "NOTICE.md").read_bytes(), source.read_bytes())

    def test_nemotron_linux_preflight_checks_portaudio_and_cuda(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.ctypes.util, "find_library", return_value="libportaudio.so.2"), patch.object(installer.ctypes, "CDLL") as library, patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "run") as run:
            installer.preflight(("nemotron",), Path(directory))
            library.assert_called_once_with("libportaudio.so.2")
            check_cuda.assert_called_once_with()
            run.assert_not_called()

    def test_missing_linux_portaudio_stops_before_downloading_models(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.ctypes.util, "find_library", return_value=None), patch.object(installer, "verified_download") as download, patch.object(installer, "prepare_libra") as libra:
            with self.assertRaisesRegex(ValueError, "libportaudio2"):
                installer.prepare_all(Path(directory), "nemotron")
            download.assert_not_called()
            libra.assert_not_called()

    def test_nemotron_on_mac_does_not_require_swift(self):
        with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.shutil, "which", return_value=None), patch.object(installer, "run") as run:
            installer.check_nemotron_platform()
            run.assert_not_called()

    def test_all_selects_only_nemotron_and_persists_after_success(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "preflight") as preflight, patch.object(installer, "prepare_libra"), patch.object(installer, "prepare_nemotron") as nemotron, patch.object(installer, "prepare_whisper") as whisper:
            base = Path(directory)
            installer.prepare_all(base, "nemotron")
            preflight.assert_called_once_with(("libra", "nemotron"), base)
            nemotron.assert_called_once_with(base)
            whisper.assert_not_called()
            self.assertEqual(json.loads((base / "stt.json").read_text()), {"provider": "nemotron"})
            nemotron.side_effect = ValueError("validation failed")
            installer.save_stt_selection(base, "whisper")
            with self.assertRaises(ValueError):
                installer.prepare_all(base, "nemotron")
            self.assertEqual(json.loads((base / "stt.json").read_text()), {"provider": "whisper"})

    def test_nemotron_mac_installs_transformers_and_cpu_runtime(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "install_nemotron_model") as install, patch.object(installer, "verified_download") as download, patch.object(installer, "run") as run:
            base = Path(directory)
            install.return_value = base / "nemotron" / installer.NEMOTRON_MODEL
            installer.prepare_nemotron(base)
            check_cuda.assert_not_called()
            install.assert_called_once_with(base / "nemotron")
            download.assert_called_once_with(
                installer.SILERO_VAD_URL, base / "nemotron/silero_vad.onnx",
                installer.SILERO_VAD_SHA256, installer.SILERO_VAD_BYTES)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(any(f"torch=={installer.NEMOTRON_TORCH_VERSION}" in command for command in commands))
            self.assertTrue(any(f"transformers=={installer.NEMOTRON_TRANSFORMERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"sounddevice=={installer.SOUNDDEVICE_VERSION}" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.NEMOTRON_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"sherpa-onnx=={installer.SHERPA_ONNX_VERSION}" in command for command in commands))
            self.assertFalse(any("whisper" in " ".join(command) for command in commands))
            self.assertFalse(any("nvidia-" in part for command in commands for part in command))
            self.assertEqual(commands[-1][0], str(base / "nemotron/.venv/bin/python"))
            self.assertTrue(commands[-1][1].endswith("/nemotron-local/validate.py"))
            self.assertIsNone(run.call_args_list[-1].kwargs.get("extra_env"))
            capture = json.loads((base / "nemotron/capture.json").read_text())
            self.assertEqual(capture["streaming"], True)
            self.assertEqual(capture["cuda"], False)
            self.assertEqual(capture["runtime"], "transformers")
            self.assertEqual(capture["model"], installer.NEMOTRON_MODEL)

    def test_nemotron_linux_installs_torch_cuda_and_validates_official_checkpoint(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "install_nemotron_model") as install, patch.object(installer, "verified_download") as download, patch.object(installer, "run") as run:
            base = Path(directory)
            install.return_value = base / "nemotron" / installer.NEMOTRON_MODEL
            (base / "nemotron/.venv/bin").mkdir(parents=True)
            (base / "nemotron/.venv/bin/python").write_text("fixture")
            nvidia = base / "nemotron/.venv/lib/python3.12/site-packages/nvidia"
            (nvidia / "cudnn/lib").mkdir(parents=True)
            (nvidia / "cublas/lib").mkdir(parents=True)
            installer.prepare_nemotron(base)
            check_cuda.assert_called_once_with()
            install.assert_called_once_with(base / "nemotron")
            download.assert_called_once_with(
                installer.SILERO_VAD_URL, base / "nemotron/silero_vad.onnx",
                installer.SILERO_VAD_SHA256, installer.SILERO_VAD_BYTES)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(any(f"torch=={installer.NEMOTRON_TORCH_VERSION}" in command for command in commands))
            self.assertTrue(any(installer.NEMOTRON_TORCH_CUDA_INDEX in command for command in commands))
            self.assertTrue(any(f"transformers=={installer.NEMOTRON_TRANSFORMERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.NEMOTRON_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"soxr=={installer.NEMOTRON_SOXR_VERSION}" in command for command in commands))
            self.assertTrue(any(f"sherpa-onnx=={installer.SHERPA_ONNX_VERSION}" in command for command in commands))
            self.assertFalse(any("onnxruntime-gpu" in "\n".join(command) for command in commands))
            expected_libraries = installer.os.pathsep.join([
                str(nvidia / "cublas/lib"), str(nvidia / "cudnn/lib"),
            ])
            self.assertEqual(run.call_args_list[-1].kwargs["extra_env"], {"LD_LIBRARY_PATH": expected_libraries})
            self.assertEqual(commands[-1][0], str(base / "nemotron/.venv/bin/python"))
            self.assertTrue(commands[-1][1].endswith("/nemotron-local/validate.py"))
            capture = json.loads((base / "nemotron/capture.json").read_text())
            self.assertEqual(capture["streaming"], True)
            self.assertEqual(capture["cuda"], True)
            self.assertEqual(capture["runtime"], "transformers")
            self.assertEqual(capture["model"], installer.NEMOTRON_MODEL)
            self.assertEqual(capture["revision"], installer.NEMOTRON_REVISION)

    def test_nemotron_release_descriptor_matches_pinned_checkpoint(self):
        path = Path(__file__).resolve().parents[1] / "tools/nemotron-local/nemotron-manifest.json"
        manifest = json.loads(path.read_text())
        self.assertEqual(manifest["model"], installer.NEMOTRON_MODEL)
        self.assertEqual(manifest["repository"], installer.NEMOTRON_REPOSITORY)
        self.assertEqual(manifest["revision"], installer.NEMOTRON_REVISION)
        self.assertEqual(manifest["source_url"], f"https://huggingface.co/{installer.NEMOTRON_REPOSITORY}")
        self.assertEqual(
            manifest["distribution_release"],
            f"https://github.com/FerOliveira-dev/opencode-to-speech/releases/tag/{installer.NEMOTRON_RELEASE_TAG}")
        self.assertEqual(set(manifest["files"]), set(installer.NEMOTRON_FILES))
        for name, (digest, size) in installer.NEMOTRON_ASSETS.items():
            entry = manifest["files"][name]
            self.assertEqual(entry["sha256"], digest)
            self.assertEqual(entry["bytes"], size)
        self.assertEqual(
            manifest["files"]["model.safetensors"]["release_parts"],
            [{"asset": name, "sha256": digest, "bytes": size}
             for name, digest, size in installer.NEMOTRON_MODEL_PARTS])

    def test_subprocess_preserves_network_policy_but_not_unrelated_secrets(self):
        settings = {key: "authorized" for key in installer.NETWORK_ENVIRONMENT}
        settings.update(PATH="/usr/bin", HOME="/fixture", XDG_RUNTIME_DIR="/run/user/audio-session", SECRET_TOKEN="private", PIP_TRUSTED_HOST="unsafe", PYTHONPATH="unsafe")
        with patch.dict(os.environ, settings, clear=True), patch.object(installer.subprocess, "run") as run:
            installer.run(["fixture"])
        environment = run.call_args.kwargs["env"]
        for key in installer.NETWORK_ENVIRONMENT:
            self.assertEqual(environment[key], "authorized", key)
        self.assertEqual(environment["XDG_RUNTIME_DIR"], "/run/user/audio-session")
        for key in ("SECRET_TOKEN", "PIP_TRUSTED_HOST", "PYTHONPATH"):
            self.assertNotIn(key, environment)
        with patch.dict(os.environ, {"SSL_CERT_FILE": "/authorized.pem"}, clear=True), patch.object(installer.subprocess, "run") as run:
            installer.run(["fixture"])
        self.assertEqual(run.call_args.kwargs["env"]["PIP_CERT"], "/authorized.pem")

    def test_failed_validation_preserves_existing_runtime_activation(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            activation = base / "whisper-cpp/runtime.json"
            activation.parent.mkdir()
            activation.write_bytes(b'{"existing":"preserve byte for byte"}\n')
            original = activation.read_bytes()
            with patch.object(installer, "backend_for", return_value="cuda"), patch.object(installer, "whisper_runtime"), patch.object(installer, "check_cuda"), patch.object(installer, "install_whisper_runtime", return_value=base / "server"), patch.object(installer, "download_model_assets"), patch.object(installer, "run"), patch.object(installer, "validate_whisper_runtime", side_effect=ValueError("fallback")):
                with self.assertRaisesRegex(ValueError, "fallback"):
                    installer.prepare_whisper(base)
            self.assertEqual(activation.read_bytes(), original)


class TLSConfigurationTest(unittest.TestCase):
    def test_import_never_injects_global_ssl(self):
        original = ssl.SSLContext
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertIs(ssl.SSLContext, original)

    def test_system_context_is_explicit_and_verifying(self):
        import truststore
        with patch.dict(os.environ, {}, clear=True), patch.object(truststore, "SSLContext", wraps=truststore.SSLContext) as factory:
            context = installer.tls_context()
        factory.assert_called_once_with(ssl.PROTOCOL_TLS_CLIENT)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(context.check_hostname)

    def test_invalid_authorized_bundle_fails_closed(self):
        with patch.dict(os.environ, {"SSL_CERT_FILE": "/nonexistent/authorized-ca.pem"}, clear=True):
            with self.assertRaises(FileNotFoundError):
                installer.tls_context()

    def test_missing_truststore_has_actionable_error(self):
        with patch.dict(os.environ, {}, clear=True), patch.dict("sys.modules", {"truststore": None}):
            with self.assertRaisesRegex(RuntimeError, "ambiente isolado"):
                installer.tls_context()

    def test_local_https_manifest_and_assets_validate_certificates_and_integrity(self):
        # Real local TLS, with a temporary CA, deterministic expired certificate,
        # and hostname mismatch. No dependence on badssl or the public network.
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def openssl(*args):
                subprocess.run(["openssl", *args], cwd=root, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

            openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "ca.key", "-out", "ca.pem", "-days", "2", "-subj", "/CN=Installer test CA")
            (root / "index").write_text("")
            (root / "serial").write_text("1000\n")
            (root / "ca.cnf").write_text("""[ca]
default_ca = local
[local]
database = index
serial = serial
new_certs_dir = .
certificate = ca.pem
private_key = ca.key
default_md = sha256
default_days = 2
policy = policy
unique_subject = no
x509_extensions = server
[policy]
commonName = supplied
[server]
subjectAltName = DNS:localhost
extendedKeyUsage = serverAuth
basicConstraints = CA:FALSE
""")
            openssl("req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", "server.key", "-out", "server.csr", "-subj", "/CN=localhost")
            openssl("ca", "-batch", "-config", "ca.cnf", "-in", "server.csr", "-out", "valid.pem")
            openssl("ca", "-batch", "-config", "ca.cnf", "-in", "server.csr", "-out", "expired.pem", "-startdate", "20000101000000Z", "-enddate", "20010101000000Z")

            release_tag, release_url, _ = installer.MODEL_RELEASES["libra"]
            manifest = json.dumps({"release": release_tag, "assets": []}).encode()
            content = b"local verified asset"

            class Handler(BaseHTTPRequestHandler):
                def do_GET(self):
                    self.send_response(200)
                    self.end_headers()
                    self.wfile.write(manifest if self.path.startswith("/manifest.json") else content)

                def log_message(self, *args):
                    pass

            for certificate, hostname, trusted, succeeds in [
                ("valid.pem", "localhost", True, True),
                ("expired.pem", "localhost", True, False),
                ("valid.pem", "127.0.0.1", True, False),
                ("valid.pem", "localhost", False, False),
            ]:
                with self.subTest(certificate=certificate, hostname=hostname, trusted=trusted):
                    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
                    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                    context.load_cert_chain(root / certificate, root / "server.key")
                    server.socket = context.wrap_socket(server.socket, server_side=True)
                    thread = threading.Thread(target=server.serve_forever, daemon=True)
                    thread.start()
                    url = f"https://{hostname}:{server.server_port}"
                    environment = {"NO_PROXY": "localhost,127.0.0.1"}
                    if trusted:
                        environment["SSL_CERT_FILE"] = str(root / "ca.pem")
                    try:
                        with patch.dict(os.environ, environment, clear=True), patch.dict(installer.MODEL_RELEASES, {"libra": (release_tag, url, hashlib.sha256(manifest).hexdigest())}):
                            for kind in ("manifest", "model", "runtime"):
                                target = root / f"{certificate}-{hostname}-{trusted}-{kind}.bin"
                                def download():
                                    if kind == "manifest":
                                        return installer.load_model_manifest("libra")
                                    return installer.verified_download(url + "/" + kind, target, hashlib.sha256(content).hexdigest(), len(content))
                                if succeeds:
                                    download()
                                    if kind != "manifest":
                                        self.assertEqual(target.read_bytes(), content)
                                        # Reuse must verify locally without a second request.
                                        with patch.object(installer.urllib.request, "urlopen", side_effect=AssertionError("no network")):
                                            download()
                                else:
                                    with self.assertRaises(urllib.error.URLError) as error:
                                        download()
                                    self.assertIsInstance(error.exception.reason, ssl.SSLCertVerificationError)
                                    self.assertFalse(target.exists())
                    finally:
                        server.shutdown()
                        server.server_close()
                        thread.join()
