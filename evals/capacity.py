"""Measure warm Whisper service calls on the paired synthetic visit recordings."""

import argparse
import asyncio
import hashlib
import json
import math
import platform
import statistics
import tempfile
import time
import wave
from importlib.metadata import version
from pathlib import Path

from evals.score import ROOT, VOICES, load_visits

BASELINE = ROOT.parent / "docs" / "architecture" / "baseline.json"


def summarize(run):
    """Nearest-rank p95, median, and effective throughput across all full batches."""
    rows = []
    expected = set(run["audio_seconds"])
    if not expected or any(s <= 0 for s in run["audio_seconds"].values()):
        raise ValueError("Expected positive audio durations")
    for size in (1, 4):
        calls = run["batches"][str(size)]
        names = [name for batch in calls for name in batch["latency_ms"]]
        if set(names) != expected or len(names) != len(expected):
            raise ValueError("Each recording must appear exactly once per concurrency level")
        for batch in calls:
            times = batch["latency_ms"].values()
            if len(times) != size or min(times) <= 0 or batch["elapsed_ms"] < max(times):
                raise ValueError("Invalid batch size or timing")
        latencies = sorted(ms for batch in calls for ms in batch["latency_ms"].values())
        seconds = sum(batch["elapsed_ms"] for batch in calls) / 1000
        count = len(latencies)
        rows.append(
            (
                size,
                count,
                statistics.median(latencies) / 1000,
                latencies[math.ceil(count * 0.95) - 1] / 1000,
                seconds,
                count / seconds,
            )
        )
    return rows


async def measure(service, clips, size):
    """Release one batch at a time. Include time waiting for the shared inference lock."""
    if not clips or size < 1 or len(clips) % size:
        raise ValueError("Expected full batches")

    async def call(name, path, started):
        text = await service.transcribe(path)
        elapsed = (time.perf_counter() - started) * 1000
        if not text.strip() or text == "No speech detected in audio file.":
            raise ValueError(f"No transcript for {name}")
        return name, round(elapsed, 3)

    batches = []
    for offset in range(0, len(clips), size):
        batch = clips[offset : offset + size]
        start = time.perf_counter()

        times = await asyncio.gather(*(call(*clip, start) for clip in batch))
        elapsed = (time.perf_counter() - start) * 1000
        batches.append({"elapsed_ms": round(elapsed, 3), "latency_ms": dict(times)})
    return batches


async def benchmark(directory):
    from evals.transcribe import REVISIONS, TranscriptionService, download_model, synthesize

    visits, digest = load_visits()
    reference = json.loads((ROOT / "transcripts.json").read_text(encoding="utf-8"))
    if digest != reference["visits_sha256"]:
        raise ValueError("Reference scripts changed")
    clips, durations, hashes = [], {}, {}
    for visit in visits:
        for voice in VOICES:
            name = f"{visit['id']}-{voice}"
            path = directory / f"{len(clips)}.wav"
            synthesize(visit["text"], voice, directory).rename(path)
            hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
            with wave.open(str(path), "rb") as audio:
                durations[name] = audio.getnframes() / audio.getframerate()
            clips.append((name, path))

    revision = REVISIONS["tiny"]
    service = TranscriptionService(download_model("tiny", revision=revision))
    await service.transcribe(clips[0][1])  # Exclude download, model load and first inference.
    return {
        "tiny_revision": revision,
        "python": platform.python_version(),
        "platform": platform.machine(),
        "packages": {p: version(p) for p in ("ctranslate2", "faster-whisper", "av")},
        "visits_sha256": digest,
        "matches_reference_wavs": hashes == reference["audio_sha256"],
        "audio_seconds": durations,
        "batches": {str(n): await measure(service, clips, n) for n in (1, 4)},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--run", type=Path, help="Run fresh inference and write a new JSON file")
    source.add_argument("--read", type=Path, default=BASELINE, help="Summarize an existing run")
    args = parser.parse_args()
    if args.run:
        if args.run.exists():
            parser.error("Choose a new filename")
        with tempfile.TemporaryDirectory() as tmp:
            result = asyncio.run(benchmark(Path(tmp)))
        rows = summarize(result)
        with args.run.open("x", encoding="utf-8") as output:
            json.dump(result, output, indent=2)
            output.write("\n")
    else:
        result = json.loads(args.read.read_text(encoding="utf-8"))
        rows = summarize(result)
    print(f"Recording time per pass: {sum(result['audio_seconds'].values()):.2f} s")
    print(f"Audio matches the reference WAV files: {result['matches_reference_wavs']}")
    print("| Batch size | Calls | Median | p95 | Elapsed | Clips/s |")
    print("| ---: | ---: | ---: | ---: | ---: | ---: |")
    for size, count, median, p95, elapsed, rate in rows:
        print(f"| {size} | {count} | {median:.2f} s | {p95:.2f} s | {elapsed:.2f} s | {rate:.2f} |")
