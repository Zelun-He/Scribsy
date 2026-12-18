"""Run the application's CPU transcription path on paired synthetic recordings."""

import asyncio
import hashlib
import json
import subprocess
import tempfile
from importlib.metadata import version
from pathlib import Path

from faster_whisper.utils import download_model

from app.services.transcription import TranscriptionService
from evals.score import VOICES, load_visits

REVISIONS = {
    "tiny": "d90ca5fe260221311c53c58e660288d3deb8d356",
    "base": "ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66",
}


def synthesize(text, voice, directory):
    # Keep free text out of the filter expression.
    (directory / "input.txt").write_text(text, encoding="utf-8")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"flite=textfile=input.txt:voice={voice}",
            "-ar",
            "16000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            "clip.wav",
        ],
        cwd=directory,
        check=True,
    )
    return directory / "clip.wav"


async def transcribe(service, clips):
    return {name: await service.transcribe(path) for name, path in clips}


def run(directory):
    visits, digest = load_visits()
    clips = []
    for visit in visits:
        for voice in VOICES:
            name = f"{visit['id']}-{voice}"
            audio = synthesize(visit["text"], voice, directory)
            target = directory / f"{len(clips)}.wav"
            audio.rename(target)
            clips.append((name, target))

    predictions = {}
    for model, revision in REVISIONS.items():
        model_path = download_model(model, revision=revision)
        predictions[model] = asyncio.run(transcribe(TranscriptionService(model_path), clips))

    return {
        "visits_sha256": digest,
        "revisions": REVISIONS,
        "versions": {p: version(p) for p in ("faster-whisper", "ctranslate2", "av")},
        "ffmpeg": subprocess.check_output(["ffmpeg", "-version"], text=True).splitlines()[0],
        "audio_sha256": {k: hashlib.sha256(p.read_bytes()).hexdigest() for k, p in clips},
        "predictions": predictions,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New JSON file for all transcripts")
    output = parser.parse_args().output
    if output.exists():
        parser.error("Choose a new output filename.")
    with tempfile.TemporaryDirectory() as tmp:
        results = run(Path(tmp))
    with output.open("x", encoding="utf-8") as stream:
        json.dump(results, stream, indent=2, ensure_ascii=False)
        stream.write("\n")
