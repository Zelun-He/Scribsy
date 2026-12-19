"""Run the actual routes and worker against disposable PostgreSQL. No external inference."""

import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.orm import sessionmaker

from app import job_worker
from app.api.endpoints.auth import create_access_token
from app.api.endpoints.processing_jobs import router
from app.db.database import Base, get_db
from app.db.models import Note, Patient, User
from app.services import processing_jobs as jobs
from app.services.ai_summary import NoteSummary
from app.services.transcription import Transcript

DSN = os.getenv("SCRIBSY_JOB_TEST_DSN")
pytestmark = pytest.mark.skipif(not DSN, reason="requires disposable local PostgreSQL")
ROOT = "/processing-jobs"


@pytest.fixture
def pilot(monkeypatch):
    info = conninfo_to_dict(DSN)
    if info.get("dbname") != "scribsy_job_test" or info.get("host") not in ("127.0.0.1", "::1"):
        pytest.fail("Use a local scribsy_job_test database")
    schema = "pilot_" + uuid4().hex
    engine = create_engine(
        "postgresql+psycopg://",
        connect_args={**info, "hostaddr": info["host"], "options": f"-csearch_path={schema}"},
    )
    with engine.begin() as conn:
        conn.execute(text(f"CREATE SCHEMA {schema}"))
    try:
        Base.metadata.create_all(engine)
        sessions = sessionmaker(engine)
        monkeypatch.setattr(jobs, "SessionLocal", sessions)
        monkeypatch.setattr(job_worker.settings, "openai_api_key", "")

        def database():
            with sessions() as db:
                yield db

        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_db] = database
        with sessions.begin() as db:
            for i in (1, 2):
                db.add(
                    User(
                        id=i,
                        username=f"user{i}",
                        hashed_password="unused",
                        email=f"{i}@example.com",
                        tenant_id=f"tenant{i}",
                    )
                )
                db.flush()
                db.add(
                    Patient(
                        id=i,
                        user_id=i,
                        first_name="Fictional",
                        last_name="Patient",
                        date_of_birth=date(2000, 1, 1),
                        tenant_id=f"tenant{i}",
                    )
                )
        with TestClient(app) as client:
            yield client, sessions
    finally:
        with engine.begin() as conn:
            conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        engine.dispose()


def auth(n=1):
    return {"Authorization": "Bearer " + create_access_token({"sub": f"user{n}"})}


def upload(client, key, body=b"synthetic", patient=1):
    return client.post(
        ROOT,
        headers={**auth(), "Idempotency-Key": key},
        data={"patient_id": patient, "note_type": "consultation"},
        files={"file": ("clip.wav", body, "audio/wav")},
    )


def test_upload_scope_and_replay(pilot):
    client, _ = pilot
    key = str(uuid4())
    assert client.get(ROOT).status_code == 401
    assert upload(client, key, patient=2).status_code == 404
    assert upload(client, key, b"").status_code == 400
    with ThreadPoolExecutor(max_workers=4) as pool:
        replies = list(pool.map(lambda _: upload(client, key), range(4)))
    assert all(r.status_code == 202 for r in replies)
    url = replies[0].headers["Location"]
    assert all(r.headers["Location"] == url for r in replies)
    assert upload(client, key, b"different").status_code == 409
    data = client.get(ROOT, headers=auth()).json()
    assert len(data) == 1 and "audio" not in data[0] and "transcript" not in data[0]
    assert client.get(ROOT, headers=auth(2)).json() == []
    assert client.get(url, headers=auth(2)).status_code == 404
    assert client.get(url + "/result", headers=auth(2)).status_code == 404
    assert client.get(url + "/result", headers=auth()).status_code == 409
    for path in ("/retry", "/save"):
        assert client.post(url + path, headers=auth(2), json={"version": 1}).status_code == 404


def test_one_transcription_after_restart_and_single_note(pilot, monkeypatch):
    client, sessions = pilot
    url = upload(client, str(uuid4())).headers["Location"]
    calls = []

    async def transcribe(path):
        calls.append(path.read_bytes())
        return Transcript("right ankle", [[0, 11, 500, 1450]])

    monkeypatch.setattr(job_worker.transcription_service, "transcribe", transcribe)
    assert asyncio.run(job_worker.run_once())
    with sessions() as db:
        assert db.scalar(select(jobs.Job)).audio is None
    assert asyncio.run(job_worker.run_once())
    partial = client.get(url + "/result", headers=auth()).json()
    assert partial["transcript"] == "right ankle" and partial["error_code"] == "draft_unavailable"
    version = {"version": partial["version"]}
    assert client.post(url + "/retry", headers=auth(), json=version).status_code == 200
    assert client.post(url + "/retry", headers=auth(), json=version).status_code == 409

    async def draft(source, preferences):
        assert source == "right ankle"
        draft = NoteSummary(subjective=source, objective="", assessment="", plan="")
        draft._references = [{"section": "subjective", "text": source, "quote": source}]
        return draft

    monkeypatch.setattr(job_worker, "summarize_note", draft)
    monkeypatch.setattr(job_worker.settings, "openai_api_key", "test-stub")
    assert asyncio.run(job_worker.run_once())
    result = client.get(url + "/result", headers=auth()).json()
    assert result["evidence"]["links"][0]["transcript_start_ms"] == 500
    assert result["summary"]["subjective"] == "right ankle" and calls == [b"synthetic"]
    assert client.post(url + "/save", headers=auth(), json=version).status_code == 409

    def save(_):
        return client.post(
            url + "/save", headers=auth(), json={"version": result["version"]}
        ).json()["note_id"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert len(set(pool.map(save, range(4)))) == 1
    assert client.get(ROOT, headers=auth()).json() == []
    with sessions() as db:
        note = db.scalars(select(Note)).one()
        assert note.provenance[0].transcript_end_ms == 1450
        assert (note.provider_id, note.patient_id, note.status, note.transcript) == (
            1,
            1,
            "pending_review",
            "right ankle",
        )


def test_recovery_and_expiry(pilot):
    client, sessions = pilot
    url = upload(client, str(uuid4())).headers["Location"]
    job_id, version, *_ = jobs.claim()
    assert jobs.update_claim(job_id, version, "renew")
    with sessions.begin() as db:
        db.get(jobs.Job, job_id).lease_until = func.now() - timedelta(seconds=1)
    assert jobs.claim() is None
    assert not jobs.update_claim(job_id, version, "complete", "stale")
    with sessions.begin() as db:
        job = db.get(jobs.Job, job_id)
        assert job.error_code == "worker_interrupted"
        job.available_at = func.now()
    _, new_version, *_ = jobs.claim()
    assert not jobs.update_claim(job_id, version, "complete", "stale")
    assert jobs.update_claim(job_id, new_version, "complete", "transcript")
    with sessions.begin() as db:
        db.get(jobs.Job, job_id).expires_at = func.now() - timedelta(seconds=1)
    assert client.get(url, headers=auth()).status_code == 404
    assert jobs.claim() is None
    with sessions() as db:
        assert db.get(jobs.Job, job_id) is None


def test_no_speech_quota_and_dismissal(pilot, monkeypatch):
    client, sessions = pilot

    async def silent(_):
        return "No speech detected in audio file."

    monkeypatch.setattr(job_worker.transcription_service, "transcribe", silent)
    url = upload(client, str(uuid4())).headers["Location"]
    assert asyncio.run(job_worker.run_once())
    data = client.get(url, headers=auth()).json()
    assert data["state"] == "failed" and data["error_code"] == "no_speech"
    version = {"version": data["version"]}
    assert client.post(url + "/retry", headers=auth(), json=version).status_code == 409
    assert client.post(url + "/save", headers=auth(), json=version).status_code == 409
    with sessions() as db:
        assert db.get(jobs.Job, data["id"]).audio is None
    assert client.delete(url, params=version, headers=auth(2)).status_code == 404
    assert client.delete(url, params=version, headers=auth()).status_code == 204
    keys = [str(uuid4()) for _ in range(10)]
    for key in keys:
        assert upload(client, key).status_code == 202
    assert upload(client, str(uuid4())).status_code == 429
    assert upload(client, keys[0]).status_code == 202


def test_transcript_only_save_and_retry_limit(pilot):
    client, sessions = pilot
    url = upload(client, str(uuid4())).headers["Location"]
    job_id, version, *_ = jobs.claim()
    assert jobs.update_claim(job_id, version, "complete", "preserved text")
    for _ in range(4):
        _, version, *_ = jobs.claim()
        assert jobs.update_claim(job_id, version, "error", "draft_failed")
        with sessions.begin() as db:
            db.get(jobs.Job, job_id).available_at = func.now()
    assert jobs.claim() is None
    data = client.get(url, headers=auth()).json()
    assert data["state"] == "failed" and data["attempts"] == 4
    saved = client.post(url + "/save", headers=auth(), json={"version": data["version"]}).json()
    with sessions() as db:
        note = db.get(Note, saved["note_id"])
        assert note.content == note.transcript == "preserved text"
        assert note.soap_plan is None
