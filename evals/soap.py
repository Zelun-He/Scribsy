"""Optional, billable check of the real SOAP service using fictional text only."""

import argparse
import asyncio
import json

from evals.score import contains, load_visits


def check_note(visit, note):
    missed = [
        (section, phrase)
        for section, phrases in visit["phrases"].items()
        for phrase in phrases
        if not contains(note[section], phrase)
    ]
    unexpected = [section for section in visit["blank"] if note[section].strip()]
    return {"missed": missed, "unexpected_content": unexpected}


async def evaluate(visits, generate):
    from app.services.preferences import DEFAULT_PREFS

    rows = []
    for visit in visits:
        summary = await generate(visit["text"], preferences=DEFAULT_PREFS)
        note = summary.model_dump()
        rows.append({"id": visit["id"], "note": note, **check_note(visit, note)})
    targets = sum(len(ts) for v in visits for ts in v["phrases"].values())
    blanks = sum(len(v["blank"]) for v in visits)
    return {
        "phrases_in_expected_section": targets - sum(len(r["missed"]) for r in rows),
        "phrase_checks": targets,
        "expected_sections_left_empty": blanks - sum(len(r["unexpected_content"]) for r in rows),
        "empty_section_checks": blanks,
        "visits": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live",
        action="store_true",
        required=True,
        help="Send the bundled fictional scripts to the configured provider",
    )
    parser.parse_args()
    from app.config import settings
    from app.services.ai_summary import summarize_note

    if not settings.openai_api_key.strip():
        parser.error("Set OPENAI_API_KEY to run this check.")
    scripts, digest = load_visits()
    report = asyncio.run(evaluate(scripts, summarize_note))
    print(json.dumps({"visits_sha256": digest, **report}, indent=2))
