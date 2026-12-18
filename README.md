# Scribsy

A modular FastAPI backend for audio transcription and AI-powered SOAP note generation.

---

## Features
- Transcribe uploaded audio with faster-whisper.
- Generate an optional SOAP draft from a transcript or typed notes. Check the draft against its source before signing.
- Modular, extensible codebase with clear separation of concerns.
- Input validation and error handling for file uploads.

---

## Requirements
- **Python 3.10+** (recommended)
- **ffmpeg** (must be installed and available in your system PATH)
- OpenAI API key (for SOAP note summarization)

---

## Installation

1. **Clone the repository and navigate to the project folder:**
   ```bash
   git clone https://github.com/Zelun-He/Scribsy.git
   cd Scribsy
   ```

2. **Create and activate a virtual environment:**
   ```bash
   python -m venv venv
   # On Windows:
   .\venv\Scripts\activate
   # On Mac/Linux:
   source venv/bin/activate
   ```

3. **Install Python dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Install ffmpeg:**
   - **Windows:**
     - [Download from ffmpeg.org](https://ffmpeg.org/download.html) or use Chocolatey: `choco install ffmpeg -y`
   - **Mac:**
     - `brew install ffmpeg`
   - **Linux:**
     - `sudo apt install ffmpeg`
   - Ensure `ffmpeg` is in your system PATH: `ffmpeg -version`

5. **Set up your OpenAI API key:**
   - Create a `.env` file in the project root:
     ```env
     OPENAI_API_KEY=sk-your-openai-key-here
     ```

---

## Running the Server

```bash
uvicorn app.main:app --reload
```

Visit [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) for the interactive API documentation (Swagger UI).

---

## API Endpoints

### `POST /transcribe`
- **Description:** Sign in and upload an audio file for transcription. Request a SOAP draft with `summarize=true`.
- **Parameters:**
  - `file`: (form-data, required) Audio file to transcribe.
  - `summarize`: (query, optional, default: false) If true, returns a SOAP note summary.
- **Responses:**
  - `200 OK` returns a transcript. If a requested summary fails, the response includes `summary_error` and a null `summary`.
  - `400 Bad Request`: If a non-audio file is uploaded
  - `500 Internal Server Error`: On processing errors

#### Example request

Set `ACCESS_TOKEN` to your account's access token and use a fictional recording.

```bash
curl -X POST "http://127.0.0.1:8000/transcribe?summarize=true" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -F "file=@fictional-visit.mp3"
```

#### Example response excerpt

The fictional speaker describes an injury. The transcript contains no exam, assessment or plan, so the example leaves those fields empty.

```json
{
  "transcript": "I rolled my right ankle playing basketball Saturday. It’s swollen and hurts to walk on.",
  "summary": {
    "subjective": "Reports rolling the right ankle playing basketball on Saturday, with swelling and pain when walking.",
    "objective": "",
    "assessment": "",
    "plan": ""
  }
}
```

---

## SOAP Note Structure
The summary is returned as a JSON object with the following fields (see `NoteSummary` in `app/services/ai_summary.py`):
- `subjective`: Patient's reported symptoms and history
- `objective`: Clinician's observations and measurements
- `assessment`: Diagnosis or clinical impression
- `plan`: Treatment plan and next steps

You can extend this structure in `NoteSummary` as needed for your use case.

---

## Project Structure
```
app/
  main.py                  # FastAPI app entry point
  api/endpoints/
    transcribe.py          # /transcribe endpoint for audio file transcription
  db/
    database.py            # Database connection and session setup
    models.py              # SQLAlchemy Note model
    schemas.py             # Pydantic schemas for Note
  crud/
    notes.py               # CRUD operations for notes
  services/
    transcription.py       # Whisper transcription service
    ai_summary.py          # OpenAI-powered SOAP note summarization
requirements.txt           # Python dependencies
README.md                  # Project overview
```

---

## License
MIT (or your chosen license)

## Public dashboard demo

The demo runs in Next.js API routes on the frontend deployment. It does not require Railway, a database, or an AI API key. Visitors can click **View demo dashboard** on the landing or sign-in page, or use:

- Username: `testuser`
- Password: `123456`

The session grants access only to public fictional fixtures: three patients, six notes, and a sample schedule. Demo requests never reach the real-account backend. Visitors can browse records and export PDF, text, and sample XML; writes, uploads, settings, AI requests, and admin access are rejected. The separate sample visit supports editing and PDF export.

Set `DEMO_ENABLED=false` on the frontend to disable its demo. The optional FastAPI demo provisioning has its own `DEMO_ENABLED` switch and never overwrites an existing real account. Real accounts still require a running FastAPI backend configured through `BACKEND_URL`.

Demo traffic uses `/api/demo`; ordinary-account requests retain the existing `/api` backend rewrite, including audio uploads. An unavailable backend returns a clear sign-in error instead of Railway's raw “Application not found” response. Run `npm run test:api` in `scribsy-frontend` to verify demo isolation and proxy behavior.
