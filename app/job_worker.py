"""Run one independent worker with python -m app.job_worker."""

import asyncio
import logging
import tempfile
from pathlib import Path

from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.db.bootstrap import initialize_database
from app.db.database import engine
from app.services.ai_summary import summarize_note
from app.services.processing_jobs import LEASE, claim, update_claim
from app.services.transcription import transcription_service


async def infer(audio, transcript, preferences):
    if transcript is not None:
        if not settings.openai_api_key:
            return "error", "draft_unavailable"
        summary = await summarize_note(transcript, preferences=preferences)
        result = summary.model_dump()
        if not any(v.strip() for v in result.values()):
            return "error", "draft_failed"
        return "complete", {**result, "_references": summary.references}
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "recording"
        path.write_bytes(audio)
        text = await transcription_service.transcribe(path)
    if not text.strip() or text == "No speech detected in audio file.":
        return "error", "no_speech"
    return "complete", text


async def run_once():
    task = await asyncio.to_thread(claim)
    if task is None:
        return False
    job_id, version, audio, transcript, preferences = task
    work = asyncio.create_task(infer(audio, transcript, preferences))
    try:
        while not work.done():
            await asyncio.wait({work}, timeout=LEASE.total_seconds() / 3)
            if not work.done() and not await asyncio.to_thread(
                update_claim, job_id, version, "renew"
            ):
                return True
        try:
            action, result = work.result()
        except Exception:  # noqa: BLE001 - inference backends use different exceptions
            # Only fixed error codes cross the worker boundary.
            action, result = "error", "draft_failed" if transcript else "transcription_failed"
        await asyncio.to_thread(update_claim, job_id, version, action, result)
    finally:
        if not work.done():
            work.cancel()
            await asyncio.gather(work, return_exceptions=True)
    return True


async def main():
    if not settings.processing_jobs_enabled or engine.dialect.name != "postgresql":
        raise SystemExit("Enable PROCESSING_JOBS_ENABLED and configure PostgreSQL first.")
    initialize_database()
    while True:
        try:
            if not await run_once():
                await asyncio.sleep(1)
        except SQLAlchemyError:
            logging.getLogger(__name__).warning(
                "Processing database unavailable. Retrying in five seconds."
            )
            await asyncio.sleep(5)


if __name__ == "__main__":
    asyncio.run(main())
