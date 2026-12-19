"""Bind proposed source links to literal spans. This does not check entailment."""

import hmac
import json
import re
import secrets

from app.config import settings

KEYS = ("subjective", "objective", "assessment", "plan")
MAX_LINKS = 80
# Development without a configured secret may only round-trip within one process.
_SIGNING_KEY = (
    settings.secret_key.encode()
    if settings.secret_key and settings.secret_key != "supersecretkey"
    else secrets.token_bytes(32)
)


def source_for(note):
    return (note.transcript or "").strip() or (note.content or "").split(
        "=== GENERATED SOAP NOTE ===", 1
    )[0].strip()


def whole(text, excerpt):
    """Return the unique literal position, refusing clipped sentences and repeated words."""
    if not excerpt or len(excerpt) > 1200 or "\n" in excerpt or "\r" in excerpt:
        return None
    pos = text.find(excerpt)
    if pos < 0 or text.find(excerpt, pos + 1) >= 0:
        return None
    prefix = text[:pos].split("\n")[-1].rstrip()
    if (
        prefix
        and prefix[-1] not in ".!?"
        and not re.fullmatch(
            r"(?:[-*•]|(?:\[?\d{1,2}:\d\d(?::\d\d)?\]?\s+)?"
            r"(?:patient|clinician|doctor|provider|speaker \d+):)",
            prefix.strip(),
            re.IGNORECASE,
        )
    ):
        return None
    tail = text[pos + len(excerpt) :]
    if tail and not tail[0].isspace():
        return None
    if excerpt[-1] not in ".!?" and tail.split("\n")[0].strip():
        return None
    return pos


def links_for(source, fields, candidates, segments=()):
    # Only accept literal, unique quotations and complete claims. A missing optional
    # references field must never prevent reading the four ordinary SOAP strings.
    entries = candidates[:MAX_LINKS] if isinstance(candidates, list) else []
    links = []
    for row in entries:
        if not isinstance(row, dict):
            continue
        key = row.get("section")
        if key not in KEYS or not all(isinstance(row.get(k), str) for k in ("text", "quote")):
            continue
        claim, quote = row["text"].strip(), row["quote"].strip()
        if whole(fields.get(key) or "", claim) is None:
            continue
        pos = whole(source, quote)
        if pos is None:
            continue
        link = {"section": key, "text": claim, "source_quote": quote}
        # Character offsets are Python indices into the original joined transcript.
        hits = [s for s in segments if s[0] < pos + len(quote) and s[1] > pos]
        if hits and hits[0][0] <= pos and hits[-1][1] >= pos + len(quote):
            link.update(transcript_start_ms=hits[0][2], transcript_end_ms=hits[-1][3])
        if link not in links:
            links.append(link)
    return links


def sign(user_id, source, data):
    payload = json.dumps(
        ["visit-sources-v1", user_id, source.strip(), data], sort_keys=True, separators=(",", ":")
    ).encode()
    return hmac.digest(_SIGNING_KEY, payload, "sha256").hex()


def packet(user_id, source, summary, segments=(), audio_hash=None):
    data = {
        "segments": segments,
        "audio_hash": audio_hash,
        "links": links_for(source.strip(), summary.model_dump(), summary.references, segments)
        if summary
        else [],
    }
    return {**data, "signature": sign(user_id, source, data)}


def unpack(user_id, source, packet):
    if not isinstance(packet, dict):
        return {}
    data = dict(packet)
    signature = data.pop("signature", None)
    if not isinstance(signature, str) or not re.fullmatch("[0-9a-f]{64}", signature):
        return {}
    if not hmac.compare_digest(signature, sign(user_id, source, data)):
        return {}
    return data


def attach(note, data, *, audio_hash=None):
    from app.db.models import NoteProvenance

    source = source_for(note)
    fields = {key: getattr(note, f"soap_{key}") for key in KEYS}
    timed = bool(data.get("segments")) and (not audio_hash or data.get("audio_hash") == audio_hash)
    note.source_segments = data.get("segments") if timed else None
    # Run literal checks again on the actual saved text. Never trust submitted times.
    candidates = [{**link, "quote": link["source_quote"]} for link in data.get("links", [])]
    links = links_for(source, fields, candidates, note.source_segments or ())
    note.provenance = [NoteProvenance(sentence_index=i, **link) for i, link in enumerate(links)]


def invalidate(note, changes):
    """Clear only affected sections unless the actual source changed."""
    new_source = (changes.get("transcript", note.transcript) or "").strip() or (
        changes.get("content", note.content) or ""
    ).split("=== GENERATED SOAP NOTE ===", 1)[0].strip()
    if new_source != source_for(note):
        note.provenance.clear()
        note.source_segments = None
        return
    affected = {
        key
        for key in KEYS
        if f"soap_{key}" in changes and changes[f"soap_{key}"] != getattr(note, f"soap_{key}")
    }
    if affected:
        note.provenance = [item for item in note.provenance if item.section not in affected]
