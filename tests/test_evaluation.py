"""The saved model run and synthetic SOAP tests require no network or model weights."""

import asyncio
import json

import pytest

from app.services.ai_summary import NoteSummary
from app.services.preferences import DEFAULT_PREFS
from evals.score import ROOT, contains, edits, load_visits, score_run, totals, words
from evals.soap import check_note, evaluate


@pytest.fixture
def recorded():
    return json.loads((ROOT / "transcripts.json").read_text(encoding="utf-8"))


def test_phrase_checks_use_whole_words_and_preserve_negation():
    assert contains("Returns in 10 days.", "ten days")
    assert contains("NO, dizziness.", "no dizziness")  # lexical match only
    assert not contains("Dizziness.", "no dizziness")
    assert not contains("hearing test", "ear")
    assert not contains("no left arm pain", "right arm")
    assert not contains("eye exams", "eye exam")


@pytest.mark.parametrize(
    "reference,output,cost",
    [
        ("five days", "5 days", 0),
        ("no fever", "fever", 1),
        ("right ear", "right inner ear", 1),
        ("dry cough", "dry cuff", 1),
        ("left wrist", "", 2),
        ("", "unexpected output", 2),
    ],
)
def test_word_edits(reference, output, cost):
    assert edits(words(reference), words(output)) == cost


def test_published_results(recorded):
    rows = score_run(recorded)
    assert len(rows) == 40
    assert totals([r for r in rows if r["model"] == "tiny"]) == (32, 506, 48, 60)
    assert totals([r for r in rows if r["model"] == "base"]) == (27, 506, 54, 60)


def test_replay_refuses_incomplete_pairs(recorded):
    del recorded["predictions"]["tiny"]["vision-slt"]
    with pytest.raises(ValueError, match="recording"):
        score_run(recorded)


def test_replay_refuses_changed_scripts(recorded):
    recorded["visits_sha256"] = "stale"
    with pytest.raises(ValueError, match="scripts"):
        score_run(recorded)


def test_empty_output_counts_as_deletions(recorded):
    recorded["predictions"]["tiny"]["ankle-slt"] = ""
    row = next(r for r in score_run(recorded) if r["model"] == "tiny" and r["clip"] == "ankle-slt")
    assert row["errors"] == row["words"]
    assert len(row["missed"]) == 3


def test_soap_checks_section_placement_and_absent_information():
    visits, _ = load_visits()
    visit = next(v for v in visits if v["id"] == "ankle")
    note = {
        "subjective": "Right ankle. No numbness. Mild swelling.",
        "objective": "",
        "assessment": "Sprain",
        "plan": "  ",
    }
    assert check_note(visit, note) == {
        "missed": [("objective", "mild swelling")],
        "unexpected_content": ["assessment"],
    }


def test_soap_runner_passes_only_reference_text_and_default_preferences():
    visits, _ = load_visits()
    calls = []

    async def empty_response(text, preferences):
        calls.append((text, preferences))
        return NoteSummary(subjective="", objective="", assessment="", plan="")

    result = asyncio.run(evaluate(visits, empty_response))
    assert calls == [(v["text"], DEFAULT_PREFS) for v in visits]
    assert result["phrases_in_expected_section"] == 0
    assert result["phrase_checks"] == 30
    assert result["expected_sections_left_empty"] == result["empty_section_checks"] == 18


def test_soap_failure_does_not_score_partial_run():
    visits, _ = load_visits()

    async def unavailable(text, preferences):
        raise RuntimeError("offline")

    with pytest.raises(RuntimeError, match="offline"):
        asyncio.run(evaluate(visits, unavailable))
