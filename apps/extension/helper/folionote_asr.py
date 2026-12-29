"""Speech recognition for the FolioNote listening extension.

The browser starts this program through native messaging and talks to it over
stdin/stdout: each message is a 32-bit length followed by JSON. Audio stays in
memory and nothing is written to disk.
"""

import base64
import json
import os
import re
import struct
import sys

# The model is already on this Mac; never reach for the network.
os.environ.setdefault("HF_HUB_OFFLINE", "1")

MODEL = "mlx-community/whisper-large-v3-turbo"
SAMPLE_RATE = 16_000
# Quieter than any speech; about -55 dBFS.
SILENCE_RMS = 0.0018
# What Whisper makes up when nobody speaks: sign-offs from online videos. Its
# own confidence scores don't tell these apart from speech, so a line that says
# nothing else is dropped.
MADE_UP = {
    "ご視聴ありがとうございました",
    "ご清聴ありがとうございました",
    "ご覧いただきありがとうございます",
    "チャンネル登録お願いします",
}
PUNCTUATION = re.compile(r"[\s、。．，.,!！?？…]+")


def read_message(stream):
    header = stream.read(4)
    if len(header) < 4:
        return None
    (length,) = struct.unpack("=I", header)
    return json.loads(stream.read(length))


def write_message(stream, message):
    body = json.dumps(message, ensure_ascii=False).encode()
    stream.write(struct.pack("=I", len(body)) + body)
    stream.flush()


def is_made_up(segment, samples):
    start, end = (int(segment[key] * SAMPLE_RATE) for key in ("start", "end"))
    part = samples[max(0, start) : max(0, end)]
    if len(part) and float((part**2).mean()) ** 0.5 < SILENCE_RMS:
        return True
    return PUNCTUATION.sub("", segment["text"]) in MADE_UP


def installed_models():
    """Whisper models already on this Mac, by name."""
    try:
        from huggingface_hub import scan_cache_dir

        repos = scan_cache_dir().repos
    except Exception:  # noqa: BLE001 - a listing is not worth failing over
        return [MODEL]
    found = {
        repo.repo_id
        for repo in repos
        if repo.repo_id.startswith("mlx-community/whisper-") and repo.size_on_disk
    }
    return sorted(found | {MODEL})


def transcribe(pcm, model=MODEL):
    import mlx_whisper
    import numpy as np

    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    result = mlx_whisper.transcribe(
        samples,
        path_or_hf_repo=model,
        language="ja",
        word_timestamps=True,
        # Carrying text over made Whisper drop 18 s of speech in the trial.
        condition_on_previous_text=False,
        hallucination_silence_threshold=2.0,
    )
    lines = []
    duration = len(samples) / SAMPLE_RATE
    for segment in result["segments"]:
        text = segment["text"].strip()
        start = max(0.0, float(segment["start"]))
        end = min(duration, float(segment["end"]))
        if text and end > start and not is_made_up(segment, samples):
            lines.append({"start": start, "end": end, "text": text})
    return lines


def serve(source, sink, recognise=transcribe):
    while (message := read_message(source)) is not None:
        reply = {"id": message["id"]}
        try:
            reply["lines"] = recognise(
                base64.b64decode(message["pcm"]), message.get("model", MODEL)
            )
        except Exception as error:  # noqa: BLE001 - reported to the panel
            reply["error"] = f"{type(error).__name__}: {error}"
        write_message(sink, reply)


def main():
    source, sink = sys.stdin.buffer, sys.stdout.buffer
    # Libraries that print would corrupt the message stream.
    sys.stdout = sys.stderr
    # Loads and warms up the model, so the first line doesn't wait for it.
    try:
        transcribe(b"\0\0" * SAMPLE_RATE)
    except Exception as error:  # noqa: BLE001
        write_message(sink, {"id": 0, "error": f"{type(error).__name__}: {error}"})
        return
    write_message(sink, {"id": 0, "ready": True, "models": installed_models()})
    serve(source, sink)


if __name__ == "__main__":
    main()
