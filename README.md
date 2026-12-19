# Scribsy

Scribsy turns visit audio or typed notes into a draft a clinician can check against the source, edit, and finalize. The draft follows the SOAP format (Subjective, Objective, Assessment, Plan).

**[Try a sample visit](https://scribsy.vercel.app/sample-visit)** · [Preview the dashboard](https://scribsy.vercel.app/dashboard) · [System design](docs/architecture/README.md) · [SOAP results](evals/soap-results.md) · [Run locally](#run-locally)

## Review a visit without an account

At **00:34**, the patient says the outside of their ankle hurts. The draft mentions pain when walking but leaves out the location. Select **Add to Subjective**, check the highlighted change, then choose **Approve & export**. The PDF includes the revised note and the original transcript.

[![Dark mode sample showing the patient's words at 00:34 beside the added sentence in the Subjective section](docs/images/sample-review.png)](https://scribsy.vercel.app/sample-visit)

The [sample](scribsy-frontend/src/lib/sample-visit.ts) uses a prepared draft and hand-linked timestamps. Edits stay in the browser. The [demo dashboard](scribsy-frontend/src/lib/demo-data.ts) uses read-only fictional records. Neither demo runs live inference. **Use fictional data only** when exploring Scribsy.

## How it works

```mermaid
flowchart LR
    UI["Next.js · TypeScript"] -->|Sample visit| Sample["Browser editor and PDF"]
    UI -->|Demo dashboard| Demo["Next.js demo routes"]
    UI -->|Account requests| API["FastAPI"]
    API -->|Audio| ASR["faster-whisper"]
    API -->|Transcript or typed notes| AI["OpenAI · SOAP draft"]
    API -->|SQLAlchemy| DB[("PostgreSQL or SQLite")]
```

[Next.js on Vercel](scribsy-frontend/next.config.js) serves the public demo under `/api/demo` and forwards other API requests to [FastAPI on Railway](app/main.py). For an account visit, faster-whisper transcribes audio on the API server. Typed notes skip that step. When the user requests a draft, the API sends text to OpenAI and [validates four string fields with Pydantic](app/services/ai_summary.py). A valid response can still contain factual errors, so the clinician reviews the source before signing.

**What happens when four recordings arrive together?** In a [local benchmark](docs/architecture/capacity.md), p95 transcription time rose from 1.37 s to 5.28 s. The [background processing design](docs/architecture/README.md) explores how a clinician could leave and return while a worker processes the recording. An isolated [PostgreSQL prototype](docs/architecture/jobs.md) produced 100 staged results from 100 jobs submitted twice each. The [opt-in background pilot](docs/architecture/pilot.md) connects the dashboard to a separate worker. The request flow above remains the default.

## Check a generated sentence

Select an underlined SOAP sentence to highlight the original words in the transcript or typed visit notes. When the recording is available, **Play source audio** starts at the corresponding Whisper segment. **Back to sentence** or Escape returns to the draft.

The sample visit uses hand-picked examples. For generated drafts, the [source matcher](app/services/evidence.py) accepts a proposed link only when both passages match the text exactly and appear once. A match shows where the words occur. The reviewer still decides whether the passage supports the claim. Changing the source clears the links. Editing a section clears its own links.

## How well does transcription preserve visit details?

The [transcription benchmark](evals/README.md) runs the same 20 synthetic recordings through Scribsy's real inference code. Two voices read ten fictional visits. Each script has three phrases to check, including “right ear” and “no dizziness.”

| Whisper model | Word error rate | Exact phrase matches |
| --- | ---: | ---: |
| Tiny (default) | 6.3% | 48/60 |
| Base | 5.3% | 54/60 |

Base recovered “no dizziness” in one recording but changed “dry cough” to “dry cuff” in another. Both models heard “right ear” as “ride” in the same clip. [Inspect the transcripts](evals/transcripts.json) or run `python -m evals.score --misses` offline. These results cover synthetic speech only.

## Did a worked example improve SOAP drafts?

In a [paired evaluation](evals/soap-results.md), a local Qwen model placed 32 of 42 details correctly with each prompt. The revised prompt produced source links in four visits but reduced correctly placed negations from 9/12 to 3/12. It also invented advice in two plans. The experiment stayed out of production. GPT-4o performance remains unmeasured.

[Compare all 28 drafts](evals/README.md#soap-evaluation) · [Inspect the scorer](evals/draft_score.py)

## Engineering decisions

| Problem | Implementation and tradeoff |
| --- | --- |
| Two recordings arrive at once | [Whisper inference](app/services/transcription.py) runs in a background thread with a lock per process. The lock covers model loading and iteration over the audio segments. This limits concurrent CPU and memory use, but the second request waits in that worker. |
| Transcription succeeds and drafting fails | [The upload endpoint](app/api/endpoints/transcribe.py) returns the transcript with `summary: null` and `summary_error`. The user can edit the text or retry drafting without uploading the recording again. |
| A user keeps typing during a slow save | [The editor](scribsy-frontend/src/hooks/use-note-draft.ts) saves one snapshot at a time. If the text changes during a request, it sends the newer version next. This protects edits within one editor session. Separate tabs can still conflict. |
| A client tries to change a signed note | [The notes API](app/api/endpoints/notes.py) checks ownership, rejects incomplete SOAP sections on finalization, and timestamps the signed record. Later edits and regeneration requests return `409 Conflict`. |

[Workflow tests](tests/test_dashboard_workflow.py) exercise these account boundaries with two users. A second user gets `404` when requesting the first user's note or PDF. The owner can export a finalized note but cannot overwrite it.

## Run locally

### Sample and demo dashboard

Use Node.js 22 or 24 and npm. The demos work without an API key or database.

```bash
git clone https://github.com/Zelun-He/Scribsy.git
cd Scribsy/scribsy-frontend
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open the [sample visit](http://127.0.0.1:3000/sample-visit) or choose **View demo dashboard** on the [homepage](http://127.0.0.1:3000). See the [frontend guide](scribsy-frontend/README.md) for routing, draft recovery, and browser tests.

With FastAPI offline, the development server may log `ECONNREFUSED` for `/auth/me` when it checks for a signed-in user. Both demos still work.

### Account workspace

In a second terminal, start at the repository root with Python 3.11 or 3.12. These Bash commands create a local SQLite database and use a temporary signing key for development.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export DATABASE_URL=sqlite:///./scribsy-local.db
export DEMO_ENABLED=false
export USE_S3=false
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Check [API readiness](http://127.0.0.1:8000/readyz), then [register a local account](http://127.0.0.1:3000/register). Manual notes work without an OpenAI key. The startup warning about a missing key is expected in this mode.

- For AI drafts, set `OPENAI_API_KEY` in the backend environment before starting the server. The first transcription may download the model selected by `WHISPER_MODEL` (default `tiny`).
- For PostgreSQL, replace the SQLite URL with a PostgreSQL connection URL. [Startup](app/db/database.py) takes a transaction-level advisory lock before updating the schema so multiple workers cannot run the updates concurrently.
- The backend's `DEMO_ENABLED=false` skips seeding a demo account. The frontend has a separate setting for its own demo routes.

<details>
<summary>Example authenticated transcription request</summary>

Use a token from `POST /auth/token` in the [local API docs](http://127.0.0.1:8000/docs). Set `ACCESS_TOKEN` in your shell and use a fictional recording.

```bash
curl 'http://127.0.0.1:8000/transcribe?summarize=true' \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -F 'file=@fictional-visit.mp3;type=audio/mpeg'
```

Omit `summarize=true` for transcription alone. For typed text, use `POST /notes/summarize-text`.

</details>

## Run the checks

From the repository root with the Python environment active, run the API workflow and [PDF tests](tests/test_note_pdf.py), then the frontend tests.

```bash
python -m pip install pytest httpx pypdf
python -m pytest -q tests/test_dashboard_workflow.py tests/test_evidence.py tests/test_note_pdf.py tests/test_evaluation.py tests/test_draft_score.py
cd scribsy-frontend
npm run test:api
```

The backend tests use [temporary SQLite storage](tests/conftest.py). Workflow tests substitute test responses for inference. The [evaluation tests](tests/test_evaluation.py) rescore saved transcripts and check how the SOAP scorer handles missing or misplaced details.
