"""Tells voices apart for the FolioNote listening extension.

A second program next to folionote_asr.py, so it neither slows recognition nor
depends on which speech service is in use. It answers each piece of audio with
its turns and what the voice in each sounds like; which turns belong to one
person is worked out in the panel. Nothing is written to disk.
"""

import base64
import sys
from pathlib import Path

from folionote_messages import read_message, write_message

MODELS = Path(__file__).with_name("models")
SAMPLE_RATE = 16_000
# Low, so a change of voice always starts a new turn.
DISTANCE = 0.3


def load():
    import sherpa_onnx as sherpa

    voice_model = sherpa.SpeakerEmbeddingExtractorConfig(
        model=str(MODELS / "voice.onnx"), num_threads=2
    )
    config = sherpa.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa.OfflineSpeakerSegmentationPyannoteModelConfig(
                model=str(MODELS / "turns.onnx")
            ),
            num_threads=2,
        ),
        embedding=voice_model,
        clustering=sherpa.FastClusteringConfig(num_clusters=-1, threshold=DISTANCE),
        min_duration_on=0.3,
        min_duration_off=0.3,
    )
    return (
        sherpa.OfflineSpeakerDiarization(config),
        sherpa.SpeakerEmbeddingExtractor(voice_model),
    )


def turns_in(pcm, diarizer, extractor):
    import numpy as np

    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    turns = []
    for turn in diarizer.process(samples).sort_by_start_time():
        # Every turn is measured by itself: joining turns inside one piece
        # already mixed people up in the trial.
        part = samples[int(turn.start * SAMPLE_RATE) : int(turn.end * SAMPLE_RATE)]
        stream = extractor.create_stream()
        stream.accept_waveform(SAMPLE_RATE, part)
        stream.input_finished()
        voice = np.array(extractor.compute(stream))
        turns.append(
            {
                "start": turn.start,
                "end": turn.end,
                "voice": [
                    round(float(value), 3) for value in voice / np.linalg.norm(voice)
                ],
            }
        )
    return turns


def main():
    source, sink = sys.stdin.buffer, sys.stdout.buffer
    # Libraries that print would corrupt the message stream.
    sys.stdout = sys.stderr
    try:
        models = load()
    except Exception as error:  # noqa: BLE001 - reported to the panel
        write_message(sink, {"id": 0, "error": f"{type(error).__name__}: {error}"})
        return
    write_message(sink, {"id": 0, "ready": True})
    while (message := read_message(source)) is not None:
        reply = {"id": message["id"]}
        try:
            reply["turns"] = turns_in(base64.b64decode(message["pcm"]), *models)
        except Exception as error:  # noqa: BLE001 - reported to the panel
            reply["error"] = f"{type(error).__name__}: {error}"
        write_message(sink, reply)


if __name__ == "__main__":
    main()
