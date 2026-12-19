import json
from types import SimpleNamespace

from fastapi.testclient import TestClient
from test_dashboard_workflow import account, patient

from app.api.endpoints import transcribe
from app.config import settings
from app.main import app
from app.services import ai_summary, evidence
from app.services.transcription import Transcript

SOURCE = "I have no fever. Come back tomorrow."
SYMPTOM = {"section": "subjective", "text": "Denies fever.", "quote": "I have no fever."}
PLAN = {"section": "plan", "text": "Follow up tomorrow.", "quote": "Come back tomorrow."}
FIELDS = {"subjective": SYMPTOM["text"], "plan": PLAN["text"], "assessment": "", "objective": ""}


def mock_provider(monkeypatch):
    prompts = []

    class Client:
        def __init__(self, **kwargs):
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.complete))

        def complete(self, **kwargs):
            prompts.append(kwargs["messages"][-1]["content"])
            payload = {**FIELDS, "references": [SYMPTOM, PLAN, {"quote": "nonexistent"}, None]}
            return SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))]
            )

        def close(self):
            pass

    monkeypatch.setattr(settings, "openai_api_key", "test-key-not-sent")
    monkeypatch.setattr(ai_summary, "OpenAI", Client)
    return prompts


def test_reject_missing_clipped_repeated_and_untrusted_bounds():
    for row in [
        None,
        [],
        {"section": ["plan"]},
        {**SYMPTOM, "quote": "fever."},
        {**SYMPTOM, "text": "fever."},
        {**SYMPTOM, "quote": "I have a fever."},
    ]:
        assert not evidence.links_for(SOURCE, FIELDS, [row])
    assert not evidence.links_for(SOURCE + " " + SOURCE, FIELDS, [SYMPTOM])
    assert not evidence.links_for(
        SOURCE, {**FIELDS, "plan": "Follow up tomorrow. Follow up tomorrow."}, [PLAN]
    )
    links = evidence.links_for(
        "Patient: " + SOURCE, FIELDS, [{**SYMPTOM, "transcript_start_ms": 34}, SYMPTOM]
    )
    assert links == [
        {"text": "Denies fever.", "source_quote": "I have no fever.", "section": "subjective"}
    ]
    assert not evidence.unpack(2, SOURCE, evidence.packet(1, SOURCE, None))
    assert not evidence.unpack(1, SOURCE + "x", evidence.packet(1, SOURCE, None))


def test_typed_draft_isolation_edits_and_regeneration(monkeypatch):
    prompts = mock_provider(monkeypatch)
    with TestClient(app) as client:
        owner, user = account(client)
        other, _ = account(client)
        person = patient(client, owner)
        draft = client.post("/notes/summarize-text", headers=owner, json={"text": SOURCE}).json()
        bundle = draft.pop("evidence")
        assert draft == FIELDS and len(bundle["links"]) == 2
        payload = dict(
            content=SOURCE,
            patient_id=person["id"],
            provider_id=user["id"],
            note_type="Visit",
            status="pending_review",
            evidence=bundle,
            **{"soap_" + k: v for k, v in draft.items()},
        )
        created = client.post("/notes/create-json", headers=owner, json=payload)
        assert created.status_code == 200, created.text
        url = "/notes/" + str(created.json()["id"])

        def links():
            return client.get(url + "/provenance", headers=owner).json()

        assert client.get(url + "/provenance", headers=other).status_code == 404
        assert [row["source_quote"] for row in links()] == [SYMPTOM["quote"], PLAN["quote"]]
        assert links()[0]["transcript_start_ms"] is None
        assert client.put(url, headers=owner, json={"soap_plan": "Updated."}).is_success
        assert [row["section"] for row in links()] == ["subjective"]
        assert client.post(url + "/generate-soap", headers=owner).is_success
        assert len(links()) == 2 and prompts == [SOURCE, SOURCE]
        assert client.put(url, headers=owner, json={"content": "Different source."}).is_success
        assert links() == []
        bundle["links"][0]["transcript_start_ms"] = 9999
        saved = client.post("/notes/create-json", headers=owner, json=payload)
        url = "/notes/" + str(saved.json()["id"])
        assert links() == []


def test_audio_retry_and_mismatched_recording(monkeypatch):
    mock_provider(monkeypatch)

    async def transcript(path):
        return Transcript(
            SOURCE, [[0, 9, 0, 750], [10, 16, 750, 1300], [17, len(SOURCE), 1430, 2500]]
        )

    monkeypatch.setattr(transcribe.transcription_service, "transcribe", transcript)
    with TestClient(app) as client:
        owner, _ = account(client)
        person = patient(client, owner)
        audio = ("test.webm", b"audio", "audio/webm")
        first = client.post(
            "/transcribe?summarize=false", headers=owner, files={"file": audio}
        ).json()
        result = client.post(
            "/notes/summarize-text",
            headers=owner,
            json={"text": first["transcript"], "evidence": first["evidence"]},
        ).json()
        packet = result["evidence"]
        assert packet["links"][0]["transcript_start_ms"] == 0
        assert packet["links"][0]["transcript_end_ms"] == 1300
        for recording, expected in [(audio, 1430), (("test.webm", b"changed", "audio/webm"), None)]:
            saved = client.post(
                "/notes",
                headers=owner,
                files={"audio_file": recording},
                data={
                    "patient_id": person["id"],
                    "note_type": "Visit",
                    "status": "pending_review",
                    "content": SOURCE,
                    "transcript": SOURCE,
                    "auto_transcribe": "false",
                    "auto_summarize": "false",
                    "evidence": json.dumps(packet),
                    "soap_plan": PLAN["text"],
                },
            )
            assert saved.status_code == 200, saved.text
            rows = client.get(f"/notes/{saved.json()['id']}/provenance", headers=owner).json()
            assert len(rows) == 1 and rows[0]["transcript_start_ms"] == expected
