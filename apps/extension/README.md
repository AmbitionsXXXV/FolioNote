# Listening extension

A side panel for listening along to Japanese videos on fan club pages. It is loaded by hand and is not in any extension store.

Speech is recognized while the video plays, by `mlx-whisper` on this Mac unless you pick Gemini or OpenAI in the settings. The video is never saved. Lines stay in memory until the browser quits; only what you save is kept, with the page link and time. A saved line, dialogue or whole piece is stored in your FolioNote account with its text, furigana and any translation, and shows up on the web and on the iPhone. Without a sign-in it waits in the browser until you have signed in. A word you tap is looked up on the FolioNote server.

Translation is off until you turn it on. It uses Gemini, OpenAI, or an OpenAI-compatible server on this Mac such as Ollama. A cloud service gets the audio (for recognition) or the lines (for translation), and needs your own API key, which is stored only in this browser. OpenAI returns no times, so the lines it recognizes are placed by estimate.

Telling speakers apart is off until you turn it on in the settings. A second program on this Mac (`sherpa-onnx`) compares the voices; tap a "说话人" label to say who it is. The names and the numbers that describe each voice stay in this browser. Short replies and people talking over each other are often labelled wrong.

## Install

Needs an Apple silicon Mac with `mlx-whisper` (`uv tool install mlx-whisper`) and the `mlx-community/whisper-large-v3-turbo` model already downloaded. The install script also needs `uv` and downloads about 35 MB of voice models from GitHub, checked against fixed checksums.

```bash
vp install
vp run --filter extension build
python3 apps/extension/helper/install.py
```

Then open `chrome://extensions`, turn on developer mode, choose "Load unpacked", and pick `apps/extension/dist`.

Open a video page such as `https://oneokrock-pf.com/movies/detail/87` and click the extension's button in the toolbar.

After pulling a new version, run the same commands (they also update the recognition programs) and reload the extension.

## Development

- `VITE_SERVER_URL=http://localhost:3000 vp run --filter extension build` uses a local FolioNote server.
- `vp test --project extension` runs the tests.
- The manifest is generated in `vite.config.ts`. Its `key` fixes the extension id, which `helper/install.py` also uses.
