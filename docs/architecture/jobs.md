# Processing jobs

[Overview](README.md) · [Experimental SQL](queue.sql) · [PostgreSQL tests](../../tests/test_job_protocol.py)

## Proposed API

These routes are a design contract for authenticated users. The current application still uses [the synchronous upload route](../../app/api/endpoints/transcribe.py).

| Request | Response and invariant |
| --- | --- |
| `POST /processing-jobs` | Multipart audio, patient ID, optional visit reference and an `Idempotency-Key` header. Return `202` and a `Location` header after the audio and job are durable. |
| `GET /processing-jobs/{id}` | Return state, stage, stage attempt count, version, transcript availability, last safe error code and saved note ID if any. |
| `GET /processing-jobs?active=true` | List the caller's unfinished and unreviewed jobs for dashboard recovery. Return metadata only. |
| `GET /processing-jobs/{id}/result` | Return the transcript as soon as it exists, plus editable SOAP fields when available. Return `409` before a transcript exists. |
| `POST /processing-jobs/{id}/retry` | Require a failed, retryable job and matching version. Resume the failed stage with a new retry budget. Stale requests get `409`. |
| `POST /processing-jobs/{id}/save` | Accept clinician edits and a matching result version. Insert one draft note, link its audio reference and mark the job reviewed in one transaction. Replays return the same note ID. |

Example acceptance body

```json
{
  "id": "8042aabc-60f3-4803-afae-f113bf8bd7b6",
  "state": "queued",
  "stage": "transcribe",
  "attempts": 0,
  "version": 1,
  "transcript_available": false,
  "error_code": null,
  "note_id": null
}
```

Derive provider and tenant from the session. Confirm patient ownership before receiving work and again before saving. Deny writes from the demo. Return `401` without a session and `404` outside the owner scope. Reject empty or invalid audio, enforce the file limit during streaming and return `413` on overflow. Use `429` with a retry delay when admission is full.

A key identifies one submission for one owner. Compare a fingerprint of audio bytes and normalized request fields on replay. Return the existing job for an identical submission and `409` for conflicting input. Use an opaque upload key per attempt. If storage fails, return `503` and never enqueue. If the database commit is uncertain, look up the key before deleting anything. Reconcile unreferenced uploads after a grace period.

## Database design

| Relation | Production fields and invariants |
| --- | --- |
| `audio_objects` | UUID, tenant, owner, opaque object key, byte count, content type, checksum, creation and expiry times, deletion state. Track pending uploads for cleanup. |
| `processing_jobs` | UUID, tenant, owner, patient, optional visit reference, audio ID, options snapshot, key, fingerprint, stage, state, attempts, generation, version, lease deadline, next eligible time, error code and timestamps. Unique on tenant, owner and key. |
| `processing_results` | One row per job. Transcript checkpoint, nullable SOAP fields and generation metadata. Keep the checkpoint when drafting fails. |
| Existing [notes](../../app/db/models.py) | Add a nullable unique source job ID and audio reference. Use the current signing checks. Worker credentials should only allow staged results. |

Use owner-scoped foreign keys where possible. Index due queued jobs, expired leases and owner dashboard queries. Increment the public version on visible changes. Increment the internal generation on every claim to invalidate old workers. Workers commit claims before invoking external services.

```mermaid
stateDiagram-v2
    [*] --> Queued
    Queued --> Running: Claim
    Running --> Queued: Next stage or retry
    Running --> Failed: Stop retries
    Failed --> Queued: Manual retry
    Running --> Ready: Publish draft
    Ready --> Saved: Clinician saves
```

A worker renews its lease only while it still owns the current generation. Reject writes after expiry or reassignment. Retry temporary errors with backoff and jitter. Stop after one attempt and three retries per stage. Treat no speech, invalid input and expired audio as explicit outcomes. A draft failure leaves a manual review path using the saved transcript. Changing the source text during review must invalidate older drafts. A saved or signed note must never receive an automatic overwrite.

## What the SQL experiment proves

The [prototype](queue.sql) uses integer IDs, a 60-second lease, an inline transcript and placeholder text results. Each claim uses [PostgreSQL row locking](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE) to skip work already locked by another transaction. A checkpoint both saves text and schedules the next stage. Publishing the staged result and completing the job are atomic.

Six tests ran on a disposable PostgreSQL 16.2 instance.

- Different owners can reuse a key. Conflicting input for the same owner is rejected.
- A second claimant skips a locked row. Rolling back the first claim releases it.
- A replacement connection recovers an expired drafting lease. Late and duplicate completions cannot publish.
- Four expired drafting attempts stop retries and preserve the transcript.
- Eight submitting threads send 100 keys twice. Four worker threads drain them to exactly 100 staged results.
- A rolled-back publication leaves neither a visible result nor a false ready state. A subsequent publish succeeds.

The tests simulate expiry by advancing a deadline. They do not run a deployed worker, create clinical notes, call AI providers, or test authentication, scheduling delays, heartbeats and storage lifecycle.

## Run the experiment locally

Use the [backend test environment](../../README.md#run-the-checks) and a disposable local PostgreSQL server. The example assumes a local role named `lab` with permission to create a database. Configure local authentication outside the repository.

```bash
createdb -h 127.0.0.1 -U lab scribsy_job_test
export SCRIBSY_JOB_TEST_DSN=postgresql://lab@127.0.0.1:5432/scribsy_job_test
python -m pytest -q tests/test_job_protocol.py
```

The suite skips these six tests when the variable is absent. It accepts a numeric loopback host and the exact database name above. Each test creates and removes its own randomly named schema. Keep the application database separate.
