# Background visits pilot

A signed-in user can upload once, close the tab after acceptance, and review the result from the dashboard. This opt-in path uses PostgreSQL and a separate Python worker. The existing synchronous flow is still the default. Use a disposable environment and fictional recordings only.

![Background visits in dark mode showing a fictional transcript after SOAP drafting was unavailable](background-visit.png)

## Try the workflow

Start from the [account setup](../../README.md#account-workspace) with a new local PostgreSQL database instead of SQLite. The API and worker need the same database and backend environment. Set these variables in both terminals with the backend virtual environment active. Replace the example connection URL with your own local credentials.

```bash
export DATABASE_URL=postgresql://lab@127.0.0.1:5432/scribsy_pilot
export PROCESSING_JOBS_ENABLED=true
export DEMO_ENABLED=false
export USE_S3=false
```

1. From the repository root run `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`. Startup creates the additional table when the flag is enabled.
2. In the second terminal run `python -m app.job_worker`. Whisper downloads the configured model on first use. Leave `OPENAI_API_KEY` unset to exercise transcript-only recovery. A configured key permits billable drafting calls.
3. From `scribsy-frontend/` run `NEXT_PUBLIC_PROCESSING_JOBS=true BACKEND_URL=http://127.0.0.1:8000 npm run dev -- --hostname 127.0.0.1` after installing dependencies. Set the public flag before compiling if using a production build.
4. Register a local account, add a fictional patient, open a new note and attach audio. Select the existing patient and note type. Leave manual notes empty. Choose **Process in background** and wait until the dashboard opens.
5. Close and reopen the dashboard. Choose **Review visit**, then **Save for review**. This opens the existing editor with an unsigned note. If drafting failed, save the transcript or retry drafting after the provider is available.

## Design and limits

| Boundary | Pilot behavior |
| --- | --- |
| [Upload](../../app/api/endpoints/processing_jobs.py) | One multipart upload with a UUID key. The same owner, key and input return the original job while retained. Conflicting input returns 409. The browser reuses its key for retries of the same selection in the same mounted editor. |
| Storage | One transaction writes the job and temporary audio bytes. Each recording is capped at the lower of 10 MiB and the server limit. Each owner can have ten unreviewed jobs. This avoids a storage and database dual write during the pilot. |
| [Worker](../../app/job_worker.py) | A worker claims a stage, releases the database lock and performs inference. It renews a two-minute lease every 40 seconds. Restarting a worker recovers expired claims with a new version. |
| [Recovery](../../app/services/processing_jobs.py) | A transcript checkpoint clears the audio field and queues drafting. Transient failures wait 2, 4 and 8 seconds before retries. No speech ends transcription. A missing provider key leaves the transcript available. |
| [Dashboard](../../scribsy-frontend/src/app/dashboard/ProcessingJobs.tsx) | The visible tab polls every 1.5 seconds while processing, every 30 seconds when idle and on return to the tab. The list omits transcript text. Results load on demand. |
| Save | The job row is locked while inserting one pending review note and storing its ID. Save retries return the same ID. Editing and signing happen in the note editor. Audio playback is unavailable on this path. |
| Expiry | Unsaved results expire 24 hours after submission. The running worker cleans up expired rows between jobs. Dismiss removes a finished or failed job. Expired or dismissed rows no longer reserve their keys. Database backups and logs have independent retention. |

The [target architecture](jobs.md) calls for dedicated object storage at larger scale. This pilot stores bounded audio directly in PostgreSQL. Before broader deployment, measure database growth, upload memory, provider timeouts, queue age and end-to-end latency. Add worker health monitoring, validate deletion and access controls, and test the production upload proxy limits. No AWS provisioning is required for this experiment.

## Verify

Run [the local PostgreSQL test setup](jobs.md#run-the-experiment-locally) and then `python -m pytest -q tests/test_processing_jobs.py`. The [integration tests](../../tests/test_processing_jobs.py) use a fresh schema, real route handlers and synthetic inference. They exercise ownership, duplicate requests, lease expiry, retry limits, transcript-only saving and dismissal. Without the disposable database variable these tests skip.

With the public flag enabled at build time, follow the [browser test setup](../../scribsy-frontend/README.md#verify-a-change) and run `node tests/browser/processing-jobs.cjs` from the frontend directory. This [browser suite](../../scribsy-frontend/tests/browser/processing-jobs.cjs) intercepts requests with fictional responses.

A separate local run used a real browser, FastAPI, PostgreSQL and Whisper Tiny. After one upload and a tab change, the recovered transcript produced one pending review note with the provider key unset. This verifies the recovery path. Live SOAP quality and production latency remain unmeasured.

To retire a pilot, stop accepting new uploads in the test environment and finish or dismiss pending jobs before disabling the worker and both flags. Turning off a flag does not remove stored rows.
