# Listening extension

A side panel for listening along to Japanese videos on fan club pages. It is loaded by hand and is not in any extension store.

Speech is recognized on this Mac by `mlx-whisper` while the video plays. The video is never saved. Lines stay in memory until the browser quits; only words and sentences you save are kept, with the page link and time. A word you tap is looked up on the FolioNote server.

## Install

Needs an Apple silicon Mac with `mlx-whisper` (`uv tool install mlx-whisper`) and the `mlx-community/whisper-large-v3-turbo` model already downloaded.

```bash
vp install
vp run --filter extension build
python3 apps/extension/helper/install.py
```

Then open `chrome://extensions`, turn on developer mode, choose "Load unpacked", and pick `apps/extension/dist`.

Open a video page such as `https://oneokrock-pf.com/movies/detail/87` and click the extension's button in the toolbar.

After pulling a new version, run the same commands and reload the extension.

## Development

- `VITE_SERVER_URL=http://localhost:3000 vp run --filter extension build` uses a local FolioNote server.
- `vp test --project extension` runs the tests.
- The manifest is generated in `vite.config.ts`. Its `key` fixes the extension id, which `helper/install.py` also uses.
