"""Opt-in protocol lab. Use only a disposable local database named scribsy_job_test."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row

DSN = os.getenv("SCRIBSY_JOB_TEST_DSN")
pytestmark = pytest.mark.skipif(not DSN, reason="no local job test database configured")
SCHEMA = Path(__file__).resolve().parents[1] / "docs" / "architecture" / "queue.sql"


@pytest.fixture
def connect():
    info = conninfo_to_dict(DSN)
    if info.get("dbname") != "scribsy_job_test" or info.get("host") not in ("127.0.0.1", "::1"):
        pytest.fail("Use a disposable loopback database named scribsy_job_test")
    schema = "lab_" + uuid.uuid4().hex
    name = sql.Identifier(schema)

    def session():
        return psycopg.connect(
            DSN,
            hostaddr=info["host"],
            autocommit=True,
            row_factory=dict_row,
            options=f"-csearch_path={schema} -cstatement_timeout=5000",
        )

    with session() as db:
        db.execute(sql.SQL("CREATE SCHEMA {}").format(name))
        try:
            db.execute(SCHEMA.read_text(encoding="utf-8"))
            yield session
        finally:
            db.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(name))


def submit(db, key, owner=1, fingerprint="synthetic"):
    row = db.execute(
        """
        INSERT INTO jobs (owner_id, request_key, input_fingerprint) VALUES (%s, %s, %s)
        ON CONFLICT (owner_id, request_key) DO NOTHING RETURNING id
        """,
        (owner, key, fingerprint),
    ).fetchone()
    if row:
        return row["id"]
    existing = db.execute(
        """
        SELECT id, input_fingerprint FROM jobs WHERE owner_id = %s AND request_key = %s
        """,
        (owner, key),
    ).fetchone()
    if existing["input_fingerprint"] != fingerprint:
        raise ValueError("conflicting input")
    return existing["id"]


def claim(db):
    return db.execute("SELECT * FROM claim_job()").fetchone()


def finish(db, job, text):
    function = "checkpoint" if job["stage"] == "transcribe" else "publish_result"
    return db.execute(
        sql.SQL("SELECT * FROM {}(%s,%s,%s)").format(sql.Identifier(function)),
        (job["id"], job["generation"], text),
    ).fetchone()


def expire(db, job_id):
    # Advance the deadline directly instead of sleeping for a minute.
    db.execute("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = %s", (job_id,))


def test_key_scope_and_input_conflict(connect):
    with connect() as db:
        first = submit(db, "one")
        assert submit(db, "one") == first
        assert submit(db, "one", owner=2) != first
        with pytest.raises(ValueError, match="conflicting"):
            submit(db, "one", fingerprint="changed")


def test_skip_locked_and_rollback(connect):
    with connect() as a, connect() as b:
        first, second = submit(a, "first"), submit(a, "second")
        with a.transaction(force_rollback=True):
            assert claim(a)["id"] == first
            assert claim(b)["id"] == second
        assert claim(b)["id"] == first


def test_restart_after_transcript_and_late_delivery(connect):
    with connect() as worker:
        job_id = submit(worker, "restart")
        audio = claim(worker)
        assert finish(worker, audio, "right ankle")
        stale = claim(worker)
    with connect() as replacement:
        assert claim(replacement) is None
        expire(replacement, job_id)
        assert finish(replacement, stale, "too late") is None
        replacement.execute("SELECT * FROM recover_expired()")
        current = claim(replacement)
        assert (current["stage"], current["transcript"], current["attempts"]) == (
            "draft",
            "right ankle",
            2,
        )
        assert finish(replacement, stale, "stale") is None
        assert finish(replacement, current, "new draft")
        assert finish(replacement, current, "duplicate") is None
        assert submit(replacement, "restart") == job_id
        assert replacement.execute("SELECT draft FROM results").fetchall() == [
            {"draft": "new draft"}
        ]


def test_exhausted_draft_retains_transcript(connect):
    with connect() as db:
        job_id = submit(db, "exhaust")
        assert finish(db, claim(db), "saved transcript")
        for attempt in range(1, 5):
            assert claim(db)["attempts"] == attempt
            expire(db, job_id)
            db.execute("SELECT * FROM recover_expired()")
        assert claim(db) is None
        assert db.execute("SELECT state, transcript FROM jobs").fetchone() == {
            "state": "failed",
            "transcript": "saved transcript",
        }


def test_100_paired_submissions_and_four_workers(connect):
    def accept(i):
        with connect() as db:
            return submit(db, f"request-{i}")

    def drain(_):
        with connect() as db:
            while (job := claim(db)) is not None:
                assert finish(db, job, f"synthetic {job['stage']} {job['id']}")

    with ThreadPoolExecutor(max_workers=8) as pool:
        ids = list(pool.map(accept, [i // 2 for i in range(200)]))
    assert len(set(ids)) == 100
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(drain, range(4)))
    with connect() as db:
        assert db.execute("""
            SELECT count(*) AS ready FROM jobs JOIN results ON jobs.id = results.job_id
            WHERE state = 'ready' AND generation = 2
        """).fetchone() == {"ready": 100}


def test_interrupted_publish_rolls_back_both_writes(connect):
    with connect() as db, connect() as observer:
        submit(db, "rollback")
        assert finish(db, claim(db), "left wrist")
        job = claim(db)
        with db.transaction(force_rollback=True):
            assert finish(db, job, "partial")
        assert observer.execute("SELECT state FROM jobs").fetchone() == {"state": "running"}
        assert observer.execute("SELECT * FROM results").fetchone() is None
        assert finish(db, job, "complete")
