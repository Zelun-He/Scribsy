"""Opt-in authenticated, audio-only visit jobs for the synthetic pilot."""

import hashlib
import json
from datetime import timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.endpoints.auth import get_current_user
from app.api.endpoints.notes import compose_note_content
from app.config import settings
from app.crud.notes import generate_visit_id
from app.db.database import get_db
from app.db.models import Note, Patient, User
from app.services.evidence import attach
from app.services.preferences import load_user_preferences
from app.services.processing_jobs import Job, authorized_jobs


def owner(response: Response, user: Annotated[User, Depends(get_current_user)]):
    response.headers["Cache-Control"] = "private, no-store"
    if user.is_demo or user.role == "read_only":
        raise HTTPException(403, "Read-only account")
    return user


Owner = Annotated[User, Depends(owner)]
Database = Annotated[Session, Depends(get_db)]

router = APIRouter(prefix="/processing-jobs", tags=["Background visits"])


def metadata(job):
    return {
        "id": job.id,
        "patient_id": job.patient_id,
        "note_type": job.note_type,
        "state": job.state,
        "stage": job.stage,
        "version": job.version,
        "attempts": job.attempts,
        "error_code": job.error_code,
        "created_at": job.created_at,
        "expires_at": job.expires_at,
        "transcript_available": job.stage == "draft" and job.state != "saved",
        "note_id": job.note_id,
    }


def find(db, user, job_id, lock=False):
    query = authorized_jobs().where(
        Job.id == str(job_id), Job.owner_id == user.id, Job.tenant_id == user.tenant_id
    )
    job = db.scalar(query.with_for_update(of=Job) if lock else query)
    if job is None:
        raise HTTPException(404, "Visit job not found")
    return job


@router.post("", status_code=202)
def submit(
    response: Response,
    file: Annotated[UploadFile, File()],
    patient_id: Annotated[int, Form(gt=0)],
    note_type: Annotated[str, Form(min_length=1, max_length=80)],
    idempotency_key: Annotated[UUID, Header()],
    user: Owner,
    db: Database,
    visit_id: Annotated[int | None, Form(gt=0, le=2147483647)] = None,
):
    if not note_type.strip() or not (file.content_type or "").startswith("audio/"):
        raise HTTPException(400, "Choose a note type and an audio file.")
    if not db.scalar(
        select(Patient.id).where(
            Patient.id == patient_id,
            Patient.user_id == user.id,
            Patient.tenant_id == user.tenant_id,
        )
    ):
        raise HTTPException(404, "Patient not found")
    limit = min(10, settings.max_audio_file_size) * 1024 * 1024
    audio = file.file.read(limit + 1)
    if len(audio) > limit:
        raise HTTPException(413, "Recording exceeds the background upload limit.")
    if not audio:
        raise HTTPException(400, "Recording is empty.")
    key = str(idempotency_key)
    fields = json.dumps([patient_id, note_type.strip(), visit_id]).encode()
    digest = hashlib.sha256(fields)
    digest.update(audio)
    fingerprint = digest.hexdigest()
    # Serialize only this owner's short admission transaction, including quota and replay.
    db.scalar(select(User.id).where(User.id == user.id).with_for_update())
    scope = (Job.owner_id == user.id, Job.tenant_id == user.tenant_id)
    job = db.scalar(select(Job).where(*scope, Job.request_key == key))
    now = db.scalar(select(func.clock_timestamp()))
    if job:
        if job.fingerprint != fingerprint or job.expires_at <= now:
            raise HTTPException(409, "Upload key is expired or belongs to a different recording.")
    else:
        count = db.scalar(
            select(func.count())
            .select_from(Job)
            .where(*scope, Job.state != "saved", Job.expires_at > now)
        )
        if count >= 10:
            raise HTTPException(429, "Review or dismiss a queued visit before uploading another.")
        job = Job(
            owner_id=user.id,
            tenant_id=user.tenant_id,
            patient_id=patient_id,
            visit_id=visit_id,
            note_type=note_type.strip(),
            request_key=key,
            fingerprint=fingerprint,
            audio=audio,
            preferences=load_user_preferences(user.id),
            expires_at=now + timedelta(hours=24),
        )
        db.add(job)
        db.flush()
    result = metadata(job)
    response.headers["Location"] = f"/processing-jobs/{job.id}"
    db.commit()
    return result


@router.get("")
def active(user: Owner, db: Database):
    rows = db.scalars(
        authorized_jobs()
        .where(Job.owner_id == user.id, Job.tenant_id == user.tenant_id, Job.state != "saved")
        .order_by(Job.created_at.desc())
    )
    return [metadata(job) for job in rows]


@router.get("/{job_id}")
def status(job_id: UUID, user: Owner, db: Database):
    return metadata(find(db, user, job_id))


@router.get("/{job_id}/result")
def result(job_id: UUID, user: Owner, db: Database):
    job = find(db, user, job_id, lock=True)
    if not job.transcript:
        raise HTTPException(409, "Transcript unavailable")
    return {
        **metadata(job),
        "transcript": job.transcript,
        "summary": job.summary,
        "evidence": {"links": (job.source_evidence or {}).get("links", [])},
    }


class Revision(BaseModel):
    version: int


@router.post("/{job_id}/retry")
def retry(job_id: UUID, request: Revision, user: Owner, db: Database):
    job = find(db, user, job_id, lock=True)
    if job.version != request.version or job.state != "failed" or job.error_code == "no_speech":
        raise HTTPException(409, "Reload the visit to check retry availability.")
    job.version += 1
    job.state, job.attempts, job.error_code = "queued", 0, None
    job.available_at = db.scalar(select(func.clock_timestamp()))
    data = metadata(job)
    db.commit()
    return data


@router.post("/{job_id}/save")
def save(job_id: UUID, request: Revision, user: Owner, db: Database):
    job = find(db, user, job_id, lock=True)
    if job.state == "saved":
        if not job.note_id:
            raise HTTPException(410, "Note deleted")
        return {"note_id": job.note_id}
    if job.version != request.version or job.state not in ("failed", "ready") or not job.transcript:
        raise HTTPException(409, "Reload the visit before saving.")
    fields = {f"soap_{k}": v for k, v in (job.summary or {}).items()}
    note = Note(
        patient_id=job.patient_id,
        provider_id=user.id,
        tenant_id=user.tenant_id,
        visit_id=job.visit_id or generate_visit_id(db, job.patient_id),
        note_type=job.note_type,
        status="pending_review",
        creation_method="voice_transcription",
        transcript=job.transcript,
        content=compose_note_content(job.transcript, fields),
        **fields,
    )
    attach(note, job.source_evidence or {})
    db.add(note)
    db.flush()
    job.note_id = note_id = note.id
    job.version += 1
    job.state = "saved"
    job.transcript = job.summary = job.preferences = job.source_evidence = None
    db.commit()
    return {"note_id": note_id}


@router.delete("/{job_id}", status_code=204)
def dismiss(job_id: UUID, version: int, user: Owner, db: Database):
    job = find(db, user, job_id, lock=True)
    if job.version != version or job.state not in ("ready", "failed"):
        raise HTTPException(409, "Only completed or failed jobs can be dismissed.")
    db.delete(job)
    db.commit()
