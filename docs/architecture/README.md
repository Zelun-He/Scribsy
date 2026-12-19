# From upload to a recoverable draft

[Measurements](capacity.md) · [Job contract and failure tests](jobs.md) · [Architecture decisions](decisions.md)

**Design question.** Can a clinician upload once, close the tab and come back to a reviewable transcript even if drafting fails?

Today the browser waits for inference. In a local experiment, increasing the number of simultaneous calls from one to four raised p95 completion time from **1.37 s to 5.28 s** on short synthetic recordings. Throughput stayed below one clip per second. A queue would let the API acknowledge durable work sooner. Processing more audio per second would still require additional inference capacity.

## What runs today

This traces an authenticated visit with audio. The [public demos](../../README.md) use fictional data and bypass this path.

```mermaid
sequenceDiagram
    participant UI as Note editor
    participant API as FastAPI
    participant W as Whisper
    participant AI as OpenAI
    participant DB as Database
    UI->>API: POST /transcribe?summarize=true
    API->>W: Transcribe temporary file
    W-->>API: Transcript
    API->>AI: Draft from text
    AI-->>API: SOAP fields or error
    API-->>UI: Transcript and draft status
    UI->>API: POST /notes/ with audio and edits
    API->>DB: Insert note
    DB-->>API: Note ID
    API-->>UI: Saved note
```

1. [The editor](../../scribsy-frontend/src/app/notes/new/page.tsx) can request transcription before the user saves. The [API client](../../scribsy-frontend/src/lib/api.ts) sends multipart audio. [FastAPI](../../app/api/endpoints/transcribe.py) reads up to the configured limit plus one byte, then writes a temporary file.
2. [Whisper](../../app/services/transcription.py) runs in a background thread. A process-local lock covers model loading and decoding. The [startup script](../../start_railway_simple.sh) defaults to one web worker. Other API work can proceed while transcription requests wait on the lock.
3. The endpoint optionally uploads the file to S3 **after** transcription. Its local fallback removes the temporary file on exit. If [SOAP generation](../../app/services/ai_summary.py) fails, the response still includes the transcript and `summary_error`.
4. Saving with the file attached sends the bytes again to [the notes endpoint](../../app/api/endpoints/notes.py), which writes a local copy. A supplied transcript normally disables repeat transcription. Saving directly with an unprocessed file can trigger inference here instead. Typed notes use a separate JSON path.

## Proposed first release

```mermaid
flowchart LR
    UI[Editor] --> API[FastAPI]
    API -->|Upload once| Store[(Audio)]
    API -->|Jobs| DB[(PostgreSQL)]
    Store -->|Read| Worker[Worker]
    DB <-->|Claim and save| Worker
    Worker --> W[Whisper]
    Worker --> AI[OpenAI]
```

The database owns progress. The worker saves a transcript before it requests a draft. The dashboard can resume from a job ID, and only a clinician can turn a staged result into a saved note. The first worker can handle both stages. [The AWS option](decisions.md) separates them when measured queue delays justify it.

| User need | Proposed acceptance test | Evidence today |
| --- | --- | --- |
| Leave after uploading | Acknowledge in under 500 ms at p95 from the final byte to a durable job. Close the tab and reopen from a different session. | HTTP target pending |
| See progress | Show a committed state change within two seconds in an active dashboard | UI target pending |
| Survive a burst | Submit 100 simultaneous requests and replay each key. Verify one job and at most one note per key. | Database experiment covers 100 unique jobs with eight submitting threads |
| Recover work | Recover every deliberately interrupted eligible job in the test set. Keep the transcript on draft failure. | Simulated lease expiry and rollback passed |
| Bound retries | Permit three automatic retries after the initial attempt per stage. Reject late results. | PostgreSQL tests passed |

**Implementation boundary.** The [SQL experiment](queue.sql) runs only in a disposable database. No application migration, API route, worker deployment or AWS resource is enabled here. The next slice is a feature-flagged upload, job status endpoint and one worker with durable storage. Keep the existing routes available until the new path passes end-to-end tests.
