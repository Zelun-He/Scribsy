"""Offline checks for the synthetic service benchmark."""

import asyncio
import json

import pytest

from evals.capacity import BASELINE, measure, summarize
from evals.score import ROOT, load_visits


def test_baseline_covers_the_same_audio_in_both_passes():
    baseline = json.loads(BASELINE.read_text())
    reference = json.loads((ROOT / "transcripts.json").read_text())
    assert baseline["matches_reference_wavs"]
    assert baseline["visits_sha256"] == load_visits()[1]
    assert set(baseline["audio_seconds"]) == set(reference["audio_sha256"])
    assert baseline["tiny_revision"] == reference["revisions"]["tiny"]
    assert [(size, n) for size, n, *_ in summarize(baseline)] == [(1, 20), (4, 20)]


def test_latency_percentiles_are_per_call_but_throughput_uses_batch_time():
    names = [str(i) for i in range(1, 21)]
    times = {n: int(n) * 1000 for n in names}

    def batch(group):
        per_call = {n: times[n] for n in group}
        return {"elapsed_ms": max(per_call.values()), "latency_ms": per_call}

    run = {
        "audio_seconds": dict.fromkeys(names, 1),
        "batches": {
            "1": [batch([n]) for n in names],
            "4": [batch(names[i : i + 4]) for i in range(0, 20, 4)],
        },
    }
    assert summarize(run) == [
        (1, 20, 10.5, 19, 210, 20 / 210),
        (4, 20, 10.5, 19, 60, 20 / 60),
    ]
    run["batches"]["4"].pop()
    with pytest.raises(ValueError, match="exactly once"):
        summarize(run)


def test_measure_releases_full_batches_and_does_not_save_text():
    class Service:
        active = 0
        peak = 0

        async def transcribe(self, path):
            self.active += 1
            self.peak = max(self.peak, self.active)
            await asyncio.sleep(0)
            self.active -= 1
            return "fictional transcript"

    service = Service()
    calls = asyncio.run(measure(service, [(str(i), i) for i in range(8)], 4))
    assert service.peak == 4
    assert len(calls) == 2
    assert "fictional transcript" not in json.dumps(calls)


def test_missing_speech_cannot_look_like_fast_inference():
    class Empty:
        async def transcribe(self, path):
            return "No speech detected in audio file."

    with pytest.raises(ValueError, match="No transcript"):
        asyncio.run(measure(Empty(), [("clip", None)], 1))
