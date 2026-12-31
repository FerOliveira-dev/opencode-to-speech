"""Regression tests for the local installer (Libra TTS + Nemotron).

Coverage: pinned digests and sizes per release, staged downloads, preservation
of modified files, Nemotron two-part checkpoint reassembly, third-party
notices, platform/driver/PortAudio requirements, preflight before downloads,
isolated runtimes and safe subprocess environments, lock against concurrent
installs, temporary directories inside the destination with environment
restoration, validation before activation, and real local TLS with valid,
expired, hostname-mismatched and untrusted certificates. These tests never
touch the public network (doubles or a local TLS server) and never install
real weights.
"""
import hashlib
import importlib.util
import io
import json
import os
import ssl
import subprocess
import tempfile
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("installer", Path(__file__).resolve().parents[2] / "tools/voice-setup-cli/install.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


def nemotron_parts_fixture():
    """Small stand-ins for the pinned Nemotron assets: (assets, parts, download).

    The download double writes the fixture part contents so reassembly runs
    against real bytes without touching the 2.55 GB checkpoint.
    """
    checkpoint = b"official checkpoint fixture"
    parts = (b"official ", b"checkpoint fixture")
    part_records = tuple(
        (name, hashlib.sha256(content).hexdigest(), len(content))
        for (name, _, _), content in zip(installer.NEMOTRON_MODEL_PARTS, parts))
    assets = dict(installer.NEMOTRON_ASSETS)
    assets["model.safetensors"] = (hashlib.sha256(checkpoint).hexdigest(), len(checkpoint))

    def download(url, target, digest, size):
        target.parent.mkdir(parents=True, exist_ok=True)
        names = [record[0] for record in part_records]
        if target.name in names:
            target.write_bytes(parts[names.index(target.name)])

    return assets, part_records, download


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

    def test_mac_nemotron_preflight_needs_no_git_compiler_or_driver(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.sys, "version_info", (3, 12, 0)), patch.object(installer.shutil, "which", return_value=None), patch.object(installer, "run") as run:
                installer.preflight(("nemotron",), base)
            run.assert_not_called()
            self.assertFalse((base / "nemotron").exists())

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
        for system, machine, expected in [
            ("Darwin", "arm64", "mlx"), ("Linux", "x86_64", "cuda"),
        ]:
            with self.subTest(engine="libra", system=system, machine=machine):
                self.assertEqual(installer.libra_backend(system, machine), expected)
            with self.subTest(engine="nemotron", system=system, machine=machine):
                self.assertEqual(installer.nemotron_backend(system, machine), "mps-or-cpu" if system == "Darwin" else "cuda")
        for system, machine in [("Windows", "AMD64"), ("Darwin", "x86_64"), ("Linux", "aarch64"), ("Linux", "i686")]:
            with self.subTest(engine="libra", system=system, machine=machine), self.assertRaises(ValueError):
                installer.libra_backend(system, machine)
            with self.subTest(engine="nemotron", system=system, machine=machine), self.assertRaises(ValueError):
                installer.nemotron_backend(system, machine)

    def test_cuda_missing_driver_stops_before_installation(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.shutil, "which", return_value=None), patch.object(installer, "run") as run:
            with self.assertRaisesRegex(ValueError, "Driver NVIDIA ausente"):
                installer.prepare_libra(Path(directory))
            run.assert_not_called()
            self.assertFalse((Path(directory) / "libra-tts").exists())

    def test_cuda_check_requires_driver_only(self):
        with patch.object(installer.shutil, "which", side_effect=lambda name: "/usr/bin/nvidia-smi" if name == "nvidia-smi" else None), patch.object(installer, "run") as run:
            installer.check_cuda()
        run.assert_called_once_with(["nvidia-smi", "--query-gpu=name,driver_version", "--format=csv,noheader"])

    def test_linux_arm64_stops_before_download(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="aarch64"), patch.object(installer, "verified_download") as download:
            with self.assertRaisesRegex(ValueError, "Mac Apple Silicon e Linux x64"):
                installer.preflight(("libra", "nemotron"), Path(directory))
            download.assert_not_called()

    def test_cuda_libra_installs_isolated_torch_and_selects_cuda_weights(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            self.libra_fixture(base)
            (base / "libra-tts/source/pyproject.toml").write_text("[build-system]\nrequires = []\nbuild-backend = 'setuptools.build_meta'\n")
            with patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda"), patch.object(installer, "download_libra_models") as download, patch.object(installer, "run") as run:
                installer.prepare_libra(base)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertFalse(any(command[0] == "git" for command in commands))
            torch = next(command for command in commands if f"torch=={installer.TORCH_VERSION}" in command)
            self.assertEqual(torch[0], str(base / "libra-tts/.venv/bin/python"))
            self.assertIn(installer.NEMOTRON_TORCH_CUDA_INDEX, torch)
            self.assertTrue(any("torch.cuda.is_available" in part for command in commands for part in command))
            self.assertTrue(any("--no-deps" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.LIBRA_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertFalse(any("huggingface_hub" in part for command in commands for part in command))
            self.assertTrue(any("backend='cuda'" in part for command in commands for part in command))
            download.assert_called_once_with(base / "libra-tts/model")

    def test_existing_source_without_git_or_package_metadata_is_reused(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            source = self.libra_fixture(base)
            with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.subprocess, "check_output", side_effect=AssertionError("git forbidden")), patch.object(installer, "download_libra_models") as download, patch.object(installer, "run") as run:
                installer.prepare_libra(base)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertFalse(any(command[0] == "git" for command in commands))
            self.assertFalse(any("huggingface_hub" in part for command in commands for part in command))
            self.assertFalse(any(f"torch=={installer.TORCH_VERSION}" in command for command in commands))
            self.assertTrue(any("mlx>=0.29" in command for command in commands))
            download.assert_called_once_with(base / "libra-tts/model")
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
            manifest_assets = []
            for name in installer.LIBRA_MODEL_FILES:
                content = b"synthetic " + name.encode()
                asset_name = Path(name).name
                manifest_assets.append({
                    "path": f"libra/{name}",
                    "asset": asset_name,
                    "bytes": len(content),
                    "sha256": hashlib.sha256(content).hexdigest(),
                    "download_url": f"{installer.LIBRA_RELEASE_URL}/{asset_name}",
                })
            manifest = {"release": installer.LIBRA_RELEASE_TAG, "assets": manifest_assets}
            target = Path(directory) / "libra-tts/model"
            with patch.object(installer, "load_libra_manifest", return_value=manifest), patch.object(installer, "verified_download") as download:
                installer.download_libra_models(target)
            self.assertEqual(download.call_count, len(installer.LIBRA_MODEL_FILES))
            for name, call in zip(installer.LIBRA_MODEL_FILES, download.call_args_list):
                args = call.args
                self.assertEqual(args[0], f"{installer.LIBRA_RELEASE_URL}/{Path(name).name}")
                self.assertEqual(args[1], target / name)
                asset = next(entry for entry in manifest_assets if entry["path"] == f"libra/{name}")
                self.assertEqual((args[2], args[3]), (asset["sha256"], asset["bytes"]))

    def test_libra_and_nemotron_use_separate_pinned_releases(self):
        self.assertNotEqual(installer.LIBRA_RELEASE_TAG, installer.NEMOTRON_RELEASE_TAG)
        for tag, url in [(installer.LIBRA_RELEASE_TAG, installer.LIBRA_RELEASE_URL), (installer.NEMOTRON_RELEASE_TAG, installer.NEMOTRON_RELEASE_URL)]:
            self.assertIn(tag, url)
            self.assertTrue(url.startswith("https://github.com/FerOliveira-dev/opencode-to-speech/releases/download/"))

    def test_model_digests_and_sizes_are_pinned(self):
        self.assertRegex(installer.LIBRA_MANIFEST_SHA256, r"^[0-9a-f]{64}$")
        for name, (digest, size) in installer.NEMOTRON_ASSETS.items():
            with self.subTest(asset=name):
                self.assertRegex(digest, r"^[0-9a-f]{64}$")
                self.assertIsInstance(size, int)
                self.assertGreater(size, 0)
        parts = installer.NEMOTRON_MODEL_PARTS
        self.assertEqual(sum(size for _, _, size in parts), installer.NEMOTRON_ASSETS["model.safetensors"][1])
        for _, digest, size in parts:
            self.assertRegex(digest, r"^[0-9a-f]{64}$")
            self.assertGreater(size, 0)

    def test_manifest_digest_is_pinned_before_entries_are_used(self):
        data = json.dumps({"release": installer.LIBRA_RELEASE_TAG, "assets": []}).encode()
        digest = hashlib.sha256(data).hexdigest()
        response = io.BytesIO(data)
        sentinel = object()
        with patch.object(installer, "LIBRA_MANIFEST_SHA256", digest), \
                patch.object(installer, "tls_context", return_value=sentinel), \
                patch.object(installer.urllib.request, "urlopen", return_value=response) as urlopen:
            manifest = installer.load_libra_manifest()
        self.assertEqual(manifest["release"], installer.LIBRA_RELEASE_TAG)
        urlopen.assert_called_once_with(
            f"{installer.LIBRA_RELEASE_URL}/manifest.json?sha256={digest}",
            timeout=30, context=sentinel)

    def test_unpinned_or_invalid_manifest_is_rejected(self):
        data = json.dumps({"release": installer.LIBRA_RELEASE_TAG, "assets": []}).encode()
        cases = [
            ("0" * 64, data, None, "não corresponde"),
            (hashlib.sha256(b"not json").hexdigest(), b"not json", None, "inválido"),
            (hashlib.sha256(json.dumps({"release": "other-release", "assets": []}).encode()).hexdigest(),
             json.dumps({"release": "other-release", "assets": []}).encode(), None, "outra release"),
            (None, b'{"release":"x","assets":[]}', 8, "excedeu o tamanho"),
        ]
        for digest, payload, max_bytes, message in cases:
            with self.subTest(message=message), tempfile.TemporaryDirectory() as directory:
                expected = digest if digest is not None else hashlib.sha256(payload).hexdigest()
                patches = [patch.object(installer.urllib.request, "urlopen", return_value=io.BytesIO(payload)),
                           patch.object(installer, "LIBRA_MANIFEST_SHA256", expected)]
                if max_bytes is not None:
                    patches.append(patch.object(installer, "MODEL_MANIFEST_MAX_BYTES", max_bytes))
                with patch.multiple(installer, **{}) if False else patches[0], patches[1]:
                    if max_bytes is not None:
                        with patches[2]:
                            with self.assertRaisesRegex(ValueError, message):
                                installer.load_libra_manifest()
                    else:
                        with self.assertRaisesRegex(ValueError, message):
                            installer.load_libra_manifest()

    def test_manifest_entries_are_validated_before_download(self):
        valid = {
            "path": f"libra/{installer.LIBRA_MODEL_FILES[0]}",
            "asset": Path(installer.LIBRA_MODEL_FILES[0]).name,
            "bytes": 1,
            "sha256": "0" * 64,
            "download_url": f"{installer.LIBRA_RELEASE_URL}/{Path(installer.LIBRA_MODEL_FILES[0]).name}",
        }
        mutated = [
            ("redirect", dict(valid, download_url="https://huggingface.co/malicious.bin"), "Entrada inválida"),
            ("traversal", dict(valid, asset="../../escape.bin", download_url=f"{installer.LIBRA_RELEASE_URL}/../../escape.bin"), "Entrada inválida"),
            ("bad digest", dict(valid, sha256="XYZ"), "Entrada inválida"),
            ("bad size", dict(valid, bytes=0), "Entrada inválida"),
            ("duplicate", None, "duplicados"),
        ]
        for name, asset, message in mutated:
            with self.subTest(case=name), tempfile.TemporaryDirectory() as directory:
                assets = [asset, dict(asset)] if asset is not None and name == "duplicate" else [asset]
                if name == "duplicate":
                    assets = [valid, dict(valid)]
                manifest = {"release": installer.LIBRA_RELEASE_TAG, "assets": assets}
                with patch.object(installer, "load_libra_manifest", return_value=manifest), patch.object(installer, "verified_download") as download:
                    with self.assertRaisesRegex(ValueError, message):
                        installer.download_libra_models(Path(directory))
                download.assert_not_called()

    def test_manifest_missing_pinned_file_is_reported(self):
        manifest = {"release": installer.LIBRA_RELEASE_TAG, "assets": []}
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "load_libra_manifest", return_value=manifest), patch.object(installer, "verified_download") as download:
            with self.assertRaisesRegex(ValueError, "Arquivo ausente no manifesto"):
                installer.download_libra_models(Path(directory))
        download.assert_not_called()

    def test_nemotron_activation_written_only_after_validation(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            with patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "install_nemotron_model") as install, patch.object(installer, "run") as run:
                install.return_value = base / "nemotron" / installer.NEMOTRON_MODEL
                installer.prepare_nemotron(base)
            check_cuda.assert_not_called()
            capture = json.loads((base / "nemotron/capture.json").read_text())
            self.assertEqual(capture["streaming"], True)
            self.assertEqual(capture["cuda"], False)
            self.assertEqual(capture["runtime"], "transformers")
            self.assertEqual(capture["model"], installer.NEMOTRON_MODEL)
            self.assertEqual(capture["version"], installer.SOUNDDEVICE_VERSION)
            self.assertFalse((base / "nemotron/capture.json.tmp").exists())
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(commands[-1][1].endswith("/nemotron-local/validate.py"))

    def test_existing_complete_nemotron_model_is_reused_without_network(self):
        contents = {
            name: (b"official checkpoint fixture" if name == "model.safetensors" else b"asset fixture " + name.encode())
            for name in installer.NEMOTRON_FILES
        }
        assets = {name: (hashlib.sha256(content).hexdigest(), len(content)) for name, content in contents.items()}
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model_dir = root / installer.NEMOTRON_MODEL
            model_dir.mkdir(parents=True)
            for name, content in contents.items():
                model_dir.joinpath(name).write_bytes(content)
            with patch.object(installer, "NEMOTRON_ASSETS", assets), patch.object(installer.urllib.request, "urlopen", side_effect=AssertionError("network forbidden")):
                model = installer.install_nemotron_model(root)
            self.assertEqual(model, model_dir)
            self.assertEqual((model_dir / "model.safetensors").read_bytes(), b"official checkpoint fixture")
            self.assertTrue((model_dir / "NOTICE.md").is_file())
            self.assertTrue((model_dir / "LICENSE-OpenMDW-1.1.txt").is_file())

    def test_nemotron_parts_that_fail_reassembly_never_activate(self):
        assets, _, _ = nemotron_parts_fixture()

        def download(url, target, digest, size):
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(b"wrong part content")

        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "verified_download", side_effect=download), patch.object(installer, "NEMOTRON_ASSETS", assets):
            root = Path(directory)
            with self.assertRaisesRegex(ValueError, "checkpoint oficial"):
                installer.install_nemotron_model(root)
            model_dir = root / installer.NEMOTRON_MODEL
            self.assertFalse((model_dir / "model.safetensors").exists())
            self.assertEqual(list(model_dir.glob("model.safetensors.*.part")), [])

    def test_cuda_nemotron_requires_torch_cuda_and_validates_before_activation(self):
        assets, _, download = nemotron_parts_fixture()
        for fail in (False, True):
            with self.subTest(fail=fail), tempfile.TemporaryDirectory() as directory:
                base = Path(directory)
                (base / "nemotron/.venv/bin").mkdir(parents=True)
                (base / "nemotron/.venv/bin/python").write_text("fixture")

                def run(command, extra_env=None):
                    if fail and "torch.cuda.is_available" in command[-1]:
                        raise subprocess.CalledProcessError(1, command)

                with patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda"), patch.object(installer, "install_nemotron_model", side_effect=lambda root: root / installer.NEMOTRON_MODEL), patch.object(installer, "run", side_effect=run):
                    if fail:
                        with self.assertRaises(subprocess.CalledProcessError):
                            installer.prepare_nemotron(base)
                        self.assertFalse((base / "nemotron/capture.json").exists())
                    else:
                        installer.prepare_nemotron(base)
                        self.assertTrue((base / "nemotron/capture.json").is_file())

    def test_all_preflight_failure_stops_before_preparing_either_component(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "preflight", side_effect=ValueError("missing nvcc")), patch.object(installer, "prepare_libra") as libra, patch.object(installer, "prepare_nemotron") as nemotron:
            with self.assertRaisesRegex(ValueError, "missing nvcc"):
                installer.prepare_all(Path(directory))
        libra.assert_not_called()
        nemotron.assert_not_called()

    def test_all_prepares_libra_then_nemotron_after_preflight(self):
        order = []
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "preflight", side_effect=lambda components, base: order.append(("preflight", components))), patch.object(installer, "prepare_libra", side_effect=lambda base: order.append(("libra", base))), patch.object(installer, "prepare_nemotron", side_effect=lambda base: order.append(("nemotron", base))), patch.object(installer, "report"):
            installer.prepare_all(Path(directory))
        self.assertEqual(order, [
            ("preflight", ("libra", "nemotron")),
            ("libra", Path(directory)),
            ("nemotron", Path(directory)),
        ])

    def test_all_preflight_accepts_driver_without_cuda_toolkit(self):
        def which(name):
            if name in ("git", "nvidia-smi"):
                return f"/usr/bin/{name}"
            return None
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.sys, "version_info", (3, 12, 0)), patch.object(installer.shutil, "which", side_effect=which), patch.object(installer.ctypes.util, "find_library", return_value="libportaudio.so.2"), patch.object(installer.ctypes, "CDLL"), patch.object(installer, "run") as run:
            installer.preflight(("libra", "nemotron"), Path(directory))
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

            def prepare(base_directory):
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

    def test_cli_component_selection_runs_only_the_selected_component(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            with patch.object(installer.sys, "argv", ["install.py", "nemotron", "--confirm", "--destination", directory]), patch.object(installer, "preflight") as preflight, patch.object(installer, "prepare_libra") as libra, patch.object(installer, "prepare_nemotron") as nemotron:
                installer.main()
            preflight.assert_called_once_with(("nemotron",), base.resolve())
            nemotron.assert_called_once_with(base.resolve())
            libra.assert_not_called()
            self.assertFalse((base / "stt.json").exists())
            with patch.object(installer.sys, "argv", ["install.py", "libra", "--confirm", "--destination", directory]), patch.object(installer, "preflight"), patch.object(installer, "prepare_libra") as libra, patch.object(installer, "prepare_nemotron") as nemotron:
                installer.main()
            libra.assert_called_once()
            nemotron.assert_not_called()
            with patch.object(installer.sys, "argv", ["install.py", "nemotron", "--confirm", "--destination", directory]), patch.object(installer, "preflight"), patch.object(installer, "prepare_nemotron", side_effect=ValueError("validation failed")):
                with self.assertRaisesRegex(ValueError, "validation failed"):
                    installer.main()

    def test_nemotron_model_downloads_pinned_release_assets_and_reassembles_weights(self):
        assets, part_records, download = nemotron_parts_fixture()
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download", side_effect=download) as fetch, \
                patch.object(installer, "NEMOTRON_ASSETS", assets), \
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
                digest, size = assets[name]
                url, target, expected_digest, expected_size = calls[name]
                self.assertEqual(target, model / name)
                self.assertEqual(url, f"{installer.NEMOTRON_RELEASE_URL}/{name}")
                self.assertEqual((expected_digest, expected_size), (digest, size))
            for name, digest, size in part_records:
                url, _, expected_digest, expected_size = calls[name]
                self.assertEqual(url, f"{installer.NEMOTRON_RELEASE_URL}/{name}")
                self.assertEqual((expected_digest, expected_size), (digest, size))
            self.assertEqual((model / "model.safetensors").read_bytes(), b"official checkpoint fixture")
            self.assertTrue((model / "NOTICE.md").is_file())
            self.assertTrue((model / "LICENSE-OpenMDW-1.1.txt").is_file())

    def test_nemotron_model_rejects_modified_notices_without_overwriting(self):
        assets, _, download = nemotron_parts_fixture()
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download", side_effect=download), \
                patch.object(installer, "NEMOTRON_ASSETS", assets):
            root = Path(directory)
            model = installer.install_nemotron_model(root)
            (model / "NOTICE.md").write_text("modificado")
            with self.assertRaisesRegex(ValueError, "NOTICE.md"):
                installer.install_nemotron_model(root)
            self.assertEqual((model / "NOTICE.md").read_text(), "modificado")

    def test_nemotron_identical_notices_are_reused_on_rerun(self):
        assets, _, download = nemotron_parts_fixture()
        source = Path(__file__).resolve().parents[2] / "tools/nemotron-local/NOTICE.md"
        with tempfile.TemporaryDirectory() as directory, \
                patch.object(installer, "verified_download", side_effect=download), \
                patch.object(installer, "NEMOTRON_ASSETS", assets):
            root = Path(directory)
            model = installer.install_nemotron_model(root)
            self.assertEqual((model / "NOTICE.md").read_bytes(), source.read_bytes())
            model = installer.install_nemotron_model(root)
            self.assertEqual((model / "NOTICE.md").read_bytes(), source.read_bytes())

    def test_nemotron_linux_preflight_checks_portaudio_and_cuda(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.sys, "version_info", (3, 12, 0)), patch.object(installer.ctypes.util, "find_library", return_value="libportaudio.so.2"), patch.object(installer.ctypes, "CDLL") as library, patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "run") as run:
            installer.preflight(("nemotron",), Path(directory))
            library.assert_called_once_with("libportaudio.so.2")
            check_cuda.assert_called_once_with()
            run.assert_not_called()

    def test_missing_linux_portaudio_stops_before_downloading_models(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer.sys, "version_info", (3, 12, 0)), patch.object(installer.ctypes.util, "find_library", return_value=None), patch.object(installer, "verified_download") as download, patch.object(installer, "prepare_libra") as libra:
            with self.assertRaisesRegex(ValueError, "libportaudio2"):
                installer.prepare_all(Path(directory))
            download.assert_not_called()
            libra.assert_not_called()

    def test_nemotron_on_mac_does_not_require_swift(self):
        with patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer.shutil, "which", return_value=None), patch.object(installer, "run") as run:
            installer.check_nemotron_platform()
            run.assert_not_called()

    def test_nemotron_mac_installs_transformers_and_cpu_runtime(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "install_nemotron_model") as install, patch.object(installer, "run") as run:
            base = Path(directory)
            install.return_value = base / "nemotron" / installer.NEMOTRON_MODEL
            installer.prepare_nemotron(base)
            check_cuda.assert_not_called()
            install.assert_called_once_with(base / "nemotron")
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(any(f"torch=={installer.TORCH_VERSION}" in command for command in commands))
            self.assertFalse(any(installer.NEMOTRON_TORCH_CUDA_INDEX in command for command in commands))
            self.assertTrue(any(f"transformers=={installer.NEMOTRON_TRANSFORMERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"sounddevice=={installer.SOUNDDEVICE_VERSION}" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.NEMOTRON_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"soxr=={installer.NEMOTRON_SOXR_VERSION}" in command for command in commands))
            self.assertFalse(any("onnxruntime" in " ".join(command) for command in commands))
            self.assertFalse(any("whisper" in " ".join(command) for command in commands))
            self.assertFalse(any("sherpa-onnx" in " ".join(command) for command in commands))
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
        with tempfile.TemporaryDirectory() as directory, patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Linux"), patch.object(installer.platform, "machine", return_value="x86_64"), patch.object(installer, "check_cuda") as check_cuda, patch.object(installer, "install_nemotron_model") as install, patch.object(installer, "run") as run:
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
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(any(f"torch=={installer.TORCH_VERSION}" in command for command in commands))
            self.assertTrue(any(installer.NEMOTRON_TORCH_CUDA_INDEX in command for command in commands))
            self.assertTrue(any(f"transformers=={installer.NEMOTRON_TRANSFORMERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"tokenizers=={installer.NEMOTRON_TOKENIZERS_VERSION}" in command for command in commands))
            self.assertTrue(any(f"soxr=={installer.NEMOTRON_SOXR_VERSION}" in command for command in commands))
            self.assertFalse(any("sherpa-onnx" in "\n".join(command) for command in commands))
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
            self.assertEqual(capture["torch"], installer.TORCH_VERSION)
            self.assertEqual(capture["transformers"], installer.NEMOTRON_TRANSFORMERS_VERSION)
            self.assertNotIn("revision", capture)

    def test_nemotron_release_descriptor_matches_pinned_checkpoint(self):
        path = Path(__file__).resolve().parents[2] / "tools/nemotron-local/nemotron-manifest.json"
        manifest = json.loads(path.read_text())
        self.assertEqual(manifest["model"], installer.NEMOTRON_MODEL)
        self.assertEqual(manifest["repository"], "nvidia/nemotron-3.5-asr-streaming-0.6b")
        self.assertRegex(manifest["revision"], r"^[0-9a-f]{40}$")
        self.assertEqual(manifest["source_url"], f"https://huggingface.co/{manifest['repository']}")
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
        self.assertEqual(manifest["license_asset"], "LICENSE-OpenMDW-1.1.txt")
        self.assertEqual(manifest["notice_asset"], "NOTICE.md")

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

    def test_failed_validation_preserves_existing_activation(self):
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory)
            activation = base / "nemotron/capture.json"
            activation.parent.mkdir()
            activation.write_bytes(b'{"existing":"preserve byte for byte"}\n')
            original = activation.read_bytes()

            def run(command, extra_env=None):
                if any(part.endswith("/nemotron-local/validate.py") for part in command):
                    raise subprocess.CalledProcessError(1, command)

            with patch.object(installer, "check_nemotron_platform"), patch.object(installer.platform, "system", return_value="Darwin"), patch.object(installer.platform, "machine", return_value="arm64"), patch.object(installer, "check_cuda"), patch.object(installer, "install_nemotron_model", return_value=base / "nemotron" / installer.NEMOTRON_MODEL), patch.object(installer, "run", side_effect=run):
                with self.assertRaises(subprocess.CalledProcessError):
                    installer.prepare_nemotron(base)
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

            manifest = json.dumps({"release": installer.LIBRA_RELEASE_TAG, "assets": []}).encode()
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
                        with patch.dict(os.environ, environment, clear=True), \
                                patch.object(installer, "LIBRA_RELEASE_URL", url), \
                                patch.object(installer, "LIBRA_MANIFEST_SHA256", hashlib.sha256(manifest).hexdigest()):
                            for kind in ("manifest", "asset"):
                                target = root / f"{certificate}-{hostname}-{trusted}-{kind}.bin"

                                def download():
                                    if kind == "manifest":
                                        return installer.load_libra_manifest()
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


if __name__ == "__main__":
    unittest.main()
