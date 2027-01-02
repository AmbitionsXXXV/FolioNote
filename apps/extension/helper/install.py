"""Registers the recognition programs with the browsers on this Mac.

Run once, and again after an update: python3 apps/extension/helper/install.py
"""

import hashlib
import io
import json
import shlex
import shutil
import subprocess
import sys
import tarfile
import urllib.request
from pathlib import Path

EXTENSION_ID = "eomlcaejmnajhdnkbpofnaajbjhaagap"
SUPPORT = Path.home() / "Library" / "Application Support"
FOLDER = SUPPORT / "FolioNote"
# Each browser reads its own folder; only the ones installed here are used.
BROWSERS = [
    "Google/Chrome",
    "Google/Chrome for Testing",
    "Google/ChromeForTesting",
    "Chromium",
    "Dia",
    "Dia/User Data",
]

SHERPA = "sherpa-onnx==2.0.4"
RELEASES = "https://github.com/k2-fsa/sherpa-onnx/releases/download"
# File name, where it comes from, its place in the archive, its SHA-256.
MODELS = [
    (
        "turns.onnx",
        f"{RELEASES}/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2",
        "sherpa-onnx-pyannote-segmentation-3-0/model.onnx",
        "220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079",
    ),
    (
        "voice.onnx",
        # "recongition" is how the release is spelled.
        f"{RELEASES}/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh-cn_16k-common.onnx",
        None,
        "e6af4d4c444f3dab01d991bb9b7d5af98eb979e329f6c8880a19d5553561ed25",
    ),
]


def whisper_python():
    command = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    try:
        first_line = Path(command).read_text().splitlines()[0]
    except (OSError, IndexError):
        sys.exit("没有找到 mlx_whisper，请先运行 uv tool install mlx-whisper")
    return first_line.removeprefix("#!").strip()


def speakers_python():
    """Its own environment, so Whisper's stays as it is."""
    environment = FOLDER / "speakers"
    python = environment / "bin" / "python"
    uv = shutil.which("uv") or str(Path.home() / ".local/bin/uv")
    if not python.exists():
        subprocess.run([uv, "venv", "--quiet", str(environment)], check=True)
    subprocess.run(
        [uv, "pip", "install", "--quiet", "--python", str(python), SHERPA, "numpy"],
        check=True,
    )
    return python


def fetch_models():
    folder = FOLDER / "models"
    folder.mkdir(exist_ok=True)
    for name, url, member, checksum in MODELS:
        target = folder / name
        if target.exists() and digest(target.read_bytes()) == checksum:
            continue
        print(f"正在下载：{name}")
        with urllib.request.urlopen(url) as response:
            data = response.read()
        if member:
            with tarfile.open(fileobj=io.BytesIO(data)) as archive:
                data = archive.extractfile(member).read()
        if digest(data) != checksum:
            sys.exit(f"下载的 {name} 不完整，请再运行一次")
        target.write_bytes(data)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def register(host, python, script):
    # A wrapper, because a "#!" line can't hold the space in the folder's path.
    program = FOLDER / script.removesuffix(".py").replace("_", "-")
    command = shlex.join([str(python), str(FOLDER / script)])
    program.write_text(f"#!/bin/sh\nexec {command}\n")
    program.chmod(0o755)
    manifest = {
        "name": host,
        "description": "FolioNote speech recognition",
        "path": str(program),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{EXTENSION_ID}/"],
    }
    for browser in BROWSERS:
        if not (SUPPORT / browser).is_dir():
            continue
        folder = SUPPORT / browser / "NativeMessagingHosts"
        folder.mkdir(exist_ok=True)
        (folder / f"{host}.json").write_text(json.dumps(manifest, indent=2))
        print(f"已安装：{folder / host}")


def main():
    FOLDER.mkdir(parents=True, exist_ok=True)
    for script in Path(__file__).parent.glob("folionote_*.py"):
        shutil.copy(script, FOLDER)
    register("xyz.folionote.asr", whisper_python(), "folionote_asr.py")
    fetch_models()
    register("xyz.folionote.speakers", speakers_python(), "folionote_speakers.py")


if __name__ == "__main__":
    main()
