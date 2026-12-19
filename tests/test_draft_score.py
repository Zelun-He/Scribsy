"""Replay synthetic drafts only. No credentials, model weights or network required."""

import json
from copy import deepcopy

import pytest

from evals.draft_run import cases, request, run
from evals.draft_score import BASELINE, matched, score, score_case


def recorded():
    return json.loads(BASELINE.read_text(encoding="utf-8"))


def test_app_request_only_contains_the_script_and_system_instructions():
    for visit in cases():
        payload = request(visit["text"])
        assert payload["messages"][1:] == [{"role": "user", "content": visit["text"]}]
        assert request(visit["text"], "example")["messages"][0]["content"].startswith(
            payload["messages"][0]["content"]
        )
        assert "My elbow aches" not in payload["messages"][0]["content"]


def test_run_aborts_on_transport_error():
    def fail(kwargs):
        raise TimeoutError("no inference")

    with pytest.raises(TimeoutError):
        run(fail, {})


@pytest.mark.parametrize(
    "changed", ["drop", "repeat", "wrong-model", "prompt", "cases", "observations"]
)
def test_refuse_stale_or_incomplete_runs(changed):
    raw = recorded()
    rows = raw["predictions"]
    if changed == "drop":
        rows.pop()
    elif changed == "repeat":
        rows[-1] = deepcopy(rows[0])
    elif changed == "wrong-model":
        rows[0]["model"] = "different"
    elif changed == "prompt":
        raw["request_sha256"] = "old"
    elif changed == "cases":
        raw["cases_sha256"] = "old"
    else:
        rows[0]["elapsed_ms"] = -1
    with pytest.raises(ValueError):
        score(raw)


def test_invalid_completion_cannot_earn_blank_points():
    raw = recorded()
    first = raw["predictions"][0]
    first["finish_reason"] = "length"
    second = raw["predictions"][1]
    second["content"] = "not json"
    result = score(raw)
    assert result["counts"]["valid"] == 12
    for row in result["cases"][:2]:
        assert row["checks"]["blanks"] == 2
        assert row["checks"]["empty"] == 0
        assert row["checks"]["placed"] == 0


def test_dose_and_negation_boundaries():
    assert matched("Amlodipine 2.5mg daily", "amlodipine 2.5 mg")
    assert not matched("Amlodipine 25 mg", "amlodipine 2.5 mg")
    assert not matched("Amlodipine 2 5 mg", "amlodipine 2.5 mg")
    assert not matched("Levothyroxine 75 mg", "levothyroxine 75 mcg")
    assert not matched("Atorvastatin 500 mg and metformin 20 mg", "metformin 500 mg")
    assert matched("Denies dizziness.", "no dizziness")
    assert not matched("No. Dizziness.", "no dizziness")
    assert not matched("Dizziness.", "no dizziness")


def test_source_match_and_target_support_are_different():
    visit = cases()[0]
    claim = "Denies numbness."
    quote = "It hurts to walk but I have no numbness."
    reference = {"section": "subjective", "text": claim, "quote": quote}
    wrong = {**reference, "quote": "I twisted my right ankle on Saturday."}
    note = {
        "subjective": claim,
        "objective": "",
        "assessment": "",
        "plan": "",
        "references": [wrong, {**reference, "quote": "I have no numbness."}],
    }

    def check():
        row = {"finish_reason": "stop", "content": json.dumps(note)}
        return score_case(visit, row)["checks"]

    assert check()["proposed"] == 2
    assert check()["accepted"] == 1
    assert check()["paired"] == 0
    note["references"] = [reference, reference]
    assert check()["accepted"] == 1
    assert check()["paired"] == 1


def test_local_app_prompt_replay():
    report = score(recorded())
    result = report["counts"]
    assert result["visits"] == result["valid"] == 14
    assert (result["placed"], result["misplaced"], result["unmatched"]) == (32, 8, 2)
    assert (result["negated"], result["negations"], result["negation_anywhere"]) == (9, 12, 12)
    assert (result["dose_matched"], result["doses"]) == (5, 5)
    assert (result["empty"], result["blanks"]) == (21, 27)
    assert result["proposed"] == result["paired"] == 0
    assert report["median_ms"] == 3660.5 and report["p95_ms"] == 7357


def test_example_gains_and_losses_are_visible_even_when_the_total_ties():
    raw = json.loads(BASELINE.with_name("qwen-example.json").read_text(encoding="utf-8"))
    assert raw["variant"] == "example"
    baseline = recorded()
    assert raw["options"] == baseline["options"]
    assert raw["version"] == baseline["version"]
    result = score(raw)
    counts = result["counts"]
    assert counts["valid"] == 14
    assert counts["placed"] == 32
    assert (counts["negated"], counts["negation_anywhere"]) == (3, 10)
    assert (counts["dose_matched"], counts["empty"], counts["placeholder"]) == (5, 4, 6)
    assert (counts["proposed"], counts["accepted"], counts["linked_notes"], counts["paired"]) == (
        11,
        8,
        4,
        7,
    )
    assert counts["duplicate_keys"] == 1
    assert result["median_ms"] == 3343 and result["p95_ms"] == 15206

    def targets(report):
        return {(item["id"], *pair) for item in report["cases"] for pair in item["placed"]}

    before, after = targets(score(baseline)), targets(result)
    assert len(before - after) == len(after - before) == 7


@pytest.mark.parametrize(
    "filename, expected",
    [
        ("qwen-drafts.json", {"subjective": 26, "objective": 3, "assessment": 2, "plan": 1}),
        ("qwen-example.json", {"subjective": 19, "objective": 4, "assessment": 2, "plan": 7}),
    ],
)
def test_section_counts(filename, expected):
    raw = json.loads(BASELINE.with_name(filename).read_text(encoding="utf-8"))
    counts = score(raw)["counts"]
    totals = {"subjective": 28, "objective": 5, "assessment": 2, "plan": 7}
    for section, denominator in totals.items():
        assert counts[f"{section}_targets"] == denominator
        assert counts[f"{section}_placed"] == expected[section]
    assert sum(expected.values()) == counts["placed"]
