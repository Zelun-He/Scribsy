"""Generate raw SOAP predictions from bundled fictional scripts. Never reads patient records."""

import argparse
import hashlib
import json
import os
import platform
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from time import perf_counter

from app.services.ai_summary import draft_request
from app.services.preferences import DEFAULT_PREFS
from evals.score import ROOT, SECTIONS, load_visits

WEIGHTS_SHA = "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"
LOCAL_MODEL = "Qwen2.5-1.5B-Instruct-Q4_K_M"
LOCAL_OPTIONS = {"n_ctx": 2048, "n_threads": 6, "n_threads_batch": 6, "chat_format": "chatml"}
SEED = 41


def cases():
    scripts, _ = load_visits()
    medications = json.loads((ROOT / "medications.json").read_text(encoding="utf-8"))
    rows = scripts + medications
    if len({v["id"] for v in rows}) != len(rows):
        raise ValueError("Duplicate case")
    for v in medications:
        fields, blank = v["phrases"], set(v["blank"])
        if set(fields) | blank != SECTIONS or set(fields) & blank:
            raise ValueError("Invalid section rubric")
        if any(t not in v["text"] for group in fields.values() for t in group):
            raise ValueError("Missing medication reference")
    return rows


def fingerprint(value):
    data = json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(data.encode()).hexdigest()


def request(text, variant="app"):
    kwargs = draft_request(text, DEFAULT_PREFS)
    if variant == "example":
        kwargs["messages"][0]["content"] += (ROOT / "example.txt").read_text(encoding="utf-8")
    elif variant != "app":
        raise ValueError("Unknown prompt")
    return kwargs


def run(generate, metadata, variant="app"):
    scripts = cases()
    output = {
        "format": 1,
        "started_utc": datetime.now(UTC).isoformat(),
        "cases_sha256": fingerprint(scripts),
        "request_sha256": fingerprint(request("", variant)),
        "python": platform.python_version(),
        **metadata,
        "predictions": [],
    }
    for visit in scripts:
        start = perf_counter()
        response = generate(request(visit["text"], variant))
        elapsed = round((perf_counter() - start) * 1000)
        choice = response["choices"][0]
        usage = response["usage"]
        output["predictions"].append(
            {
                "id": visit["id"],
                "elapsed_ms": elapsed,
                "input_tokens": usage["prompt_tokens"],
                "output_tokens": usage["completion_tokens"],
                "model": response["model"],
                "finish_reason": choice["finish_reason"],
                "content": choice["message"]["content"],
            }
        )
        print(visit["id"], choice["finish_reason"], elapsed, "ms", flush=True)
    return output


def local(path, variant):
    import llama_cpp

    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != WEIGHTS_SHA:
            raise ValueError("Expected pinned Qwen GGUF. See evals/README.md.")
    with closing(llama_cpp.Llama(model_path=str(path), verbose=False, **LOCAL_OPTIONS)) as llm:

        def generate(kwargs):
            kwargs["model"] = LOCAL_MODEL
            return llm.create_chat_completion(**kwargs, seed=SEED, max_tokens=768)

        return run(
            generate,
            {
                "provider": "llama-cpp-python",
                "variant": variant,
                "version": llama_cpp.__version__,
                "weights_sha256": WEIGHTS_SHA,
                "options": {**LOCAL_OPTIONS, "seed": SEED, "max_tokens": 768},
            },
            variant,
        )


def live():
    import openai

    if not os.environ.get("OPENAI_API_KEY", "").strip():
        raise SystemExit("OPENAI_API_KEY required for --live")
    with openai.OpenAI(timeout=90, max_retries=1) as client:

        def generate(kwargs):
            return client.chat.completions.create(**kwargs).model_dump()

        return run(generate, {"provider": "openai", "version": openai.__version__})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--gguf", type=Path, help="Pinned local Qwen weights")
    mode.add_argument("--live", action="store_true", help="Billable requests to Scribsy's provider")
    parser.add_argument("--example", action="store_true", help="Test the local example prompt")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists() or not args.output.parent.is_dir():
        parser.error("Choose a new file in an existing directory.")
    if args.live and args.example:
        parser.error("--example applies to local runs only")
    result = local(args.gguf, "example" if args.example else "app") if args.gguf else live()
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(result, file, indent=2, ensure_ascii=False)
        file.write("\n")
