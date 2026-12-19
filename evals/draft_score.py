"""Rescore complete SOAP runs offline. All matches are lexical checks, not clinical ratings."""

import argparse
import json
import math
import re
import statistics
from collections import Counter
from pathlib import Path

from app.services.ai_summary import parse_summary
from app.services.evidence import KEYS, links_for
from evals.draft_run import LOCAL_MODEL, WEIGHTS_SHA, cases, fingerprint, request
from evals.score import ROOT, contains

BASELINE = ROOT / "qwen-drafts.json"
DOSE = re.compile(r"(\w+) (\d+(?:\.\d+)?) (mg|mcg)")


def matched(text, target):
    """Keep decimal points and require a drug, value and unit together."""
    dose = DOSE.fullmatch(target)
    if dose:
        drug, value, unit = dose.groups()
        return bool(re.search(rf"\b{drug}\s+{re.escape(value)}\s*{unit}\b", text, re.IGNORECASE))
    if target.startswith("no "):
        symptom = re.escape(target[3:])
        return bool(
            re.search(
                rf"\b(?:no|denies|denied|without|negative for)\s+{symptom}\b", text, re.IGNORECASE
            )
        )
    return contains(text, target)


def score_case(visit, row):
    checks = Counter()
    flags = []

    def detect_duplicates(pairs):
        obj = dict(pairs)
        if len(obj) < len(pairs):
            flags.append("Duplicate JSON keys, last value retained by app parser")
            checks["duplicate_keys"] = 1
        return obj

    try:
        if row["finish_reason"] != "stop":
            raise ValueError("Incomplete completion")
        draft = parse_summary(row["content"])
        json.loads(row["content"], object_pairs_hook=detect_duplicates)
    except (ValueError, TypeError):
        # Keep every denominator, including empty-section checks, on failure.
        draft = None
        flags.append("Invalid or truncated draft")
    checks["valid"] = int(draft is not None)
    fields = draft.model_dump() if draft else {}
    refs = draft.references if draft else []
    links = links_for(visit["text"], fields, refs)
    checks["proposed"] = len(refs)
    checks["accepted"] = len(links)
    checks["linked_notes"] = int(bool(links))
    if len(refs) > len(links):
        flags.append(f"{len(refs) - len(links)} rejected or duplicate references")
    placed = []
    for section, targets in visit["phrases"].items():
        for target in targets:
            hit = matched(fields.get(section, ""), target)
            checks["targets"] += 1
            checks["placed"] += hit
            checks[f"{section}_targets"] += 1
            checks[f"{section}_placed"] += hit
            if hit:
                placed.append((section, target))
            else:
                elsewhere = any(matched(value, target) for value in fields.values())
                checks["misplaced" if elsewhere else "unmatched"] += 1
                flags.append(f"{section} / {target} ({'misplaced' if elsewhere else 'unmatched'})")
            if target.startswith("no "):
                checks["negations"] += 1
                checks["negated"] += hit
                checks["negation_anywhere"] += any(matched(x, target) for x in fields.values())
            if DOSE.fullmatch(target):
                checks["doses"] += 1
                checks["dose_matched"] += hit
            checks["paired"] += hit and any(
                link["section"] == section
                and matched(link["text"], target)
                and matched(link["source_quote"], target)
                for link in links
            )
    for section in visit["blank"]:
        checks["blanks"] += 1
        if draft and not fields[section].strip():
            checks["empty"] += 1
        elif draft:
            flags.append(f"Unexpected {section}")
            if fields[section].lower().strip(" .") in ("none", "n/a"):
                checks["placeholder"] += 1
    return {"id": visit["id"], "checks": checks, "flags": flags, "links": links, "placed": placed}


def score(run):
    scripts = cases()
    if run["format"] != 1 or run["cases_sha256"] != fingerprint(scripts):
        raise ValueError("Changed scripts or unsupported run format")
    if run["request_sha256"] != fingerprint(request("", run.get("variant", "app"))):
        raise ValueError("The app prompt or model settings changed. Generate a new run.")
    rows = run["predictions"]
    if [r["id"] for r in rows] != [v["id"] for v in scripts]:
        raise ValueError("Expected every case once in script order")
    if len({r["model"] for r in rows}) != 1:
        raise ValueError("Mixed models in one run")
    if run["provider"] == "llama-cpp-python":
        if run["weights_sha256"] != WEIGHTS_SHA or rows[0]["model"] != LOCAL_MODEL:
            raise ValueError("Unexpected local model")
    elif run["provider"] != "openai":
        raise ValueError("Unknown provider")
    for row in rows:
        for key in ("elapsed_ms", "input_tokens", "output_tokens"):
            if type(row[key]) is not int or row[key] < 0:
                raise ValueError(f"Invalid {key}")
    details = [score_case(v, row) for v, row in zip(scripts, rows, strict=True)]
    counts = Counter()
    for item in details:
        counts.update(item["checks"])
    counts["visits"] = len(rows)
    times = sorted(row["elapsed_ms"] for row in rows)
    return {
        "model": rows[0]["model"],
        "counts": counts,
        "median_ms": statistics.median(times),
        "p95_ms": times[math.ceil(len(times) * 0.95) - 1],
        "input_tokens": sum(r["input_tokens"] for r in rows),
        "output_tokens": sum(r["output_tokens"] for r in rows),
        "cases": details,
    }


METRICS = [
    ("Completed SOAP drafts", "valid", "visits"),
    ("Targets in expected section", "placed", "targets"),
    *((key.title(), f"{key}_placed", f"{key}_targets") for key in KEYS),
    ("Only in a different section", "misplaced", "targets"),
    ("Unmatched in all sections", "unmatched", "targets"),
    ("Negations anywhere", "negation_anywhere", "negations"),
    ("Negations in expected section", "negated", "negations"),
    ("Drug, dose and unit together", "dose_matched", "doses"),
    ("Expected blanks kept empty", "empty", "blanks"),
    ("Distinct links accepted", "accepted", "proposed"),
    ("Drafts with a link", "linked_notes", "visits"),
    ("Targets in both linked text and quote", "paired", "targets"),
]


def table(report):
    counts = report["counts"]
    lines = ["| Check | Count | Rate |", "| --- | ---: | ---: |"]
    for label, hit, total in METRICS:
        a, b = counts[hit], counts[total]
        rate = f"{a / b:.1%}" if b else "n/a"
        lines.append(f"| {label} | {a}/{b} | {rate} |")
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path, nargs="?", default=BASELINE)
    parser.add_argument("--details", action="store_true")
    parser.add_argument("--usd-per-million", type=float, nargs=2, metavar=("INPUT", "OUTPUT"))
    args = parser.parse_args()
    raw = json.loads(args.run.read_text(encoding="utf-8"))
    report = score(raw)
    print("###", report["model"], raw.get("variant", "app"), "\n")
    print(table(report), "\n")
    print(f"Median {report['median_ms']} ms, p95 {report['p95_ms']} ms")
    print(f"Tokens in {report['input_tokens']}, out {report['output_tokens']}")
    if args.usd_per_million:
        if raw["provider"] != "openai" or not all(
            math.isfinite(x) and x >= 0 for x in args.usd_per_million
        ):
            parser.error("Use nonnegative rates with a hosted run only.")
        prompt, completion = args.usd_per_million
        cost = (report["input_tokens"] * prompt + report["output_tokens"] * completion) / 1e6
        print(
            f"Estimated uncached cost USD {cost:.6f} total, {cost / report['counts']['visits']:.6f} per request"
        )
    if args.details:
        for item in report["cases"]:
            print(item["id"], " / ".join(item["flags"]) or "No flags")
