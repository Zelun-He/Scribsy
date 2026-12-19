"""PostgreSQL pilot. Separate transactions for claim, inference and guarded completion."""

from datetime import timedelta
from uuid import uuid4

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    func,
    select,
)
from sqlalchemy.orm import deferred

from app.db.database import Base, SessionLocal
from app.db.models import Patient, User
from app.services.evidence import links_for

LEASE = timedelta(seconds=120)
MAX_ATTEMPTS = 4


class Job(Base):
    __tablename__ = "processing_jobs"
    __table_args__ = (
        UniqueConstraint("tenant_id", "owner_id", "request_key"),
        CheckConstraint("state IN ('queued','running','failed','ready','saved')"),
        CheckConstraint("stage IN ('transcribe','draft')"),
        CheckConstraint("(state = 'running') = (lease_until IS NOT NULL)"),
        Index("ix_processing_due", "state", "available_at"),
        Index("ix_processing_expiry", "expires_at"),
    )
    id = Column(String(36), primary_key=True, default=lambda: str(uuid4()))
    owner_id = Column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    tenant_id = Column(String, nullable=False)
    patient_id = Column(ForeignKey("patients.id", ondelete="CASCADE"), nullable=False)
    note_type = Column(String(80), nullable=False)
    visit_id = Column(Integer)
    note_id = Column(ForeignKey("notes.id", ondelete="SET NULL"), unique=True)
    request_key = Column(String(36), nullable=False)
    fingerprint = Column(String(64), nullable=False)
    state = Column(String, nullable=False, default="queued")
    stage = Column(String, nullable=False, default="transcribe")
    attempts = Column(Integer, nullable=False, default=0)
    version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    available_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    expires_at = Column(DateTime(timezone=True), nullable=False)
    lease_until = Column(DateTime(timezone=True))
    error_code = Column(String)
    audio = deferred(Column(LargeBinary))
    preferences = deferred(Column(JSON))
    transcript = deferred(Column(Text))
    summary = deferred(Column(JSON))
    source_evidence = deferred(Column(JSON))


def authorized_jobs():
    return (
        select(Job)
        .join(Patient, Job.patient_id == Patient.id)
        .join(User, Job.owner_id == User.id)
        .where(
            Patient.user_id == Job.owner_id,
            Patient.tenant_id == Job.tenant_id,
            User.tenant_id == Job.tenant_id,
            User.is_active == 1,
            User.role != "read_only",
            Job.expires_at > func.clock_timestamp(),
        )
    )


def claim():
    with SessionLocal.begin() as db:
        now = db.scalar(select(func.clock_timestamp()))
        # A dead worker leaves an expiring lease. A late worker cannot reuse its version.
        db.query(Job).filter(Job.expires_at <= now).delete(synchronize_session=False)
        for row in db.scalars(
            select(Job)
            .where(Job.state == "running", Job.lease_until <= now)
            .with_for_update(skip_locked=True)
        ):
            fail(row, now, "worker_interrupted")
        job = db.scalar(
            authorized_jobs()
            .where(Job.state == "queued", Job.available_at <= now)
            .order_by(Job.available_at, Job.id)
            .limit(1)
            .with_for_update(of=Job, skip_locked=True)
        )
        if job is None:
            return None
        job.state = "running"
        job.lease_until = now + LEASE
        job.attempts += 1
        job.version += 1
        job.error_code = None
        return job.id, job.version, job.audio, job.transcript, job.preferences


def fail(job, now, code, permanent=False):
    job.lease_until = None
    job.version += 1
    job.error_code = code
    if permanent or job.attempts >= MAX_ATTEMPTS:
        job.state = "failed"
        if permanent:
            job.audio = None
    else:
        job.state = "queued"
        job.available_at = now + timedelta(seconds=2**job.attempts)


def update_claim(job_id, version, action, value=None):
    """Only the current live lease can advance work. No model calls in this transaction."""
    with SessionLocal.begin() as db:
        job = db.scalar(
            authorized_jobs()
            .where(
                Job.id == job_id,
                Job.version == version,
                Job.state == "running",
                Job.lease_until > func.clock_timestamp(),
            )
            .with_for_update(of=Job)
        )
        if job is None:
            return False
        now = db.scalar(select(func.clock_timestamp()))
        if job.lease_until <= now or job.expires_at <= now:
            return False
        if action == "renew":
            job.lease_until = now + LEASE
        elif action == "error":
            fail(job, now, value, permanent=value in ("no_speech", "draft_unavailable"))
        elif action == "complete":
            job.version += 1
            if job.stage == "transcribe":
                job.transcript = str(value)
                job.source_evidence = {"segments": getattr(value, "segments", []), "links": []}
                job.audio = None
                job.stage = "draft"
                job.attempts = 0
                job.state = "queued"
                job.available_at = now
            else:
                fields = dict(value)
                references = fields.pop("_references", [])
                segments = (job.source_evidence or {}).get("segments", [])
                job.source_evidence = {
                    "segments": segments,
                    "links": links_for(job.transcript, fields, references, segments),
                }
                job.summary = fields
                job.state = "ready"
            job.lease_until = None
        else:
            raise ValueError("Unknown job action")
        return True
