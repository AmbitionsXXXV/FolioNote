"""Registers the speech recognition program with the browsers on this Mac.

Run once: python3 apps/extension/helper/install.py
"""

import json
import shutil
import stat
import sys
from pathlib import Path

HOST_NAME = "xyz.folionote.asr"
EXTENSION_ID = "eomlcaejmnajhdnkbpofnaajbjhaagap"
SUPPORT = Path.home() / "Library" / "Application Support"
PROGRAM = SUPPORT / "FolioNote" / "folionote-asr"
# Each browser reads its own folder; only the ones installed here are used.
BROWSERS = [
    "Google/Chrome",
    "Google/Chrome for Testing",
    "Google/ChromeForTesting",
    "Chromium",
    "Dia",
    "Dia/User Data",
]


def whisper_python():
    command = shutil.which("mlx_whisper") or str(Path.home() / ".local/bin/mlx_whisper")
    try:
        first_line = Path(command).read_text().splitlines()[0]
    except (OSError, IndexError):
        sys.exit("没有找到 mlx_whisper，请先运行 uv tool install mlx-whisper")
    return first_line.removeprefix("#!").strip()


def main():
    source = Path(__file__).with_name("folionote_asr.py").read_text()
    PROGRAM.parent.mkdir(parents=True, exist_ok=True)
    PROGRAM.write_text(f"#!{whisper_python()}\n{source}")
    PROGRAM.chmod(PROGRAM.stat().st_mode | stat.S_IXUSR)

    manifest = {
        "name": HOST_NAME,
        "description": "FolioNote speech recognition",
        "path": str(PROGRAM),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{EXTENSION_ID}/"],
    }
    for browser in BROWSERS:
        if not (SUPPORT / browser).is_dir():
            continue
        folder = SUPPORT / browser / "NativeMessagingHosts"
        folder.mkdir(exist_ok=True)
        (folder / f"{HOST_NAME}.json").write_text(json.dumps(manifest, indent=2))
        print(f"已安装：{folder}")


if __name__ == "__main__":
    main()
