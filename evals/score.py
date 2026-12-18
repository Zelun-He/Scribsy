"""Rescore the saved transcription run with only the Python standard library."""

import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
VOICES = ("slt", "rms")
SECTIONS = {"subjective", "objective", "assessment", "plan"}
NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
DIGITS = {str(number): name for number, name in enumerate(NUMBERS)}


def words(text):
    tokens = re.findall(r"[a-z]+|[0-9]+", text.lower())
    return [DIGITS.get(token, token) for token in tokens]


def contains(text, phrase):
    # Spaces on both ends prevent "ear" matching "hearing".
    return f" {' '.join(words(phrase))} " in f" {' '.join(words(text))} "


def edits(reference, hypothesis):
    """Unit-cost Levenshtein distance over words, using two rows of storage."""
    previous = list(range(len(hypothesis) + 1))
    for i, expected in enumerate(reference, 1):
        row = [i]
        for j, actual in enumerate(hypothesis, 1):
            row.append(min(previous[j] + 1, row[-1] + 1, previous[j - 1] + (expected != actual)))
        previous = row
    return previous[-1]


def load_visits():
    data = (ROOT / "visits.json").read_text(encoding="utf-8").encode("utf-8")
    visits = json.loads(data)
    if not visits or len({v["id"] for v in visits}) != len(visits):
        raise ValueError("Expected unique, nonempty visit set")
    for visit in visits:
        phrases = visit["phrases"]
        blank = set(visit["blank"])
        if (
            not phrases
            or (phrases.keys() | blank) - SECTIONS
            or blank.intersection(phrases)
            or len(blank) != len(visit["blank"])
        ):
            raise ValueError(f"Invalid SOAP rubric for {visit['id']}")
        for targets in phrases.values():
            if not targets or any(not words(t) or not contains(visit["text"], t) for t in targets):
                raise ValueError(f"Missing reference phrase in {visit['id']}")
    return visits, hashlib.sha256(data).hexdigest()


def score_run(run):
    visits, digest = load_visits()
    if run["visits_sha256"] != digest:
        raise ValueError("The scripts or targets changed. Generate fresh transcripts.")
    clips = {f"{v['id']}-{voice}": (v, voice) for v in visits for voice in VOICES}
    if set(run["predictions"]) != {"tiny", "base"} or set(run["audio_sha256"]) != clips.keys():
        raise ValueError("Expected paired Tiny and Base runs with all audio hashes")
    rows = []
    for model, outputs in run["predictions"].items():
        if outputs.keys() != clips.keys():
            raise ValueError(f"Missing or unexpected recording for {model}")
        for name, (visit, voice) in clips.items():
            ref = words(visit["text"])
            transcript = outputs[name]
            targets = [t for group in visit["phrases"].values() for t in group]
            missed = [t for t in targets if not contains(transcript, t)]
            rows.append(
                {
                    "model": model,
                    "clip": name,
                    "voice": voice,
                    "words": len(ref),
                    "errors": edits(ref, words(transcript)),
                    "targets": len(targets),
                    "missed": missed,
                }
            )
    return rows


def totals(rows):
    errors = sum(r["errors"] for r in rows)
    count = sum(r["words"] for r in rows)
    targets = sum(r["targets"] for r in rows)
    matched = targets - sum(len(r["missed"]) for r in rows)
    return errors, count, matched, targets


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", nargs="?", type=Path, default=ROOT / "transcripts.json")
    parser.add_argument("--misses", action="store_true", help="List unmatched phrases by clip")
    args = parser.parse_args()
    rows = score_run(json.loads(args.run.read_text(encoding="utf-8")))
    print("| Model | Voice | Word edits | Word error rate | Phrases matched |")
    print("| --- | --- | ---: | ---: | ---: |")
    for model in ("tiny", "base"):
        for voice in ("both", *VOICES):
            group = [r for r in rows if r["model"] == model and voice in ("both", r["voice"])]
            errors, count, matched, targets = totals(group)
            print(
                f"| {model} | {voice} | {errors}/{count} | {errors / count:.1%} | {matched}/{targets} |"
            )
    if args.misses:
        for row in rows:
            if row["missed"]:
                print(row["model"], row["clip"], ", ".join(row["missed"]))
