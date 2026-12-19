# What gets lost between a visit and its transcript?

[SOAP draft results](soap-results.md) · [Rescore the results](#reproduce-the-results) · [Read the scripts](visits.json) · [Inspect all 40 transcripts](transcripts.json)

Scribsy's [transcription service](../app/services/transcription.py) processed the same 20 recordings with two Whisper models. Base made five fewer word edits across 506 reference words. It recovered seven target phrases that Tiny missed and lost one phrase that Tiny got right.

| Model | Voice | Word edits | Word error rate | Phrases matched |
| --- | --- | ---: | ---: | ---: |
| tiny | both | 32/506 | 6.3% | 48/60 |
| tiny | slt | 14/253 | 5.5% | 25/30 |
| tiny | rms | 18/253 | 7.1% | 23/30 |
| base | both | 27/506 | 5.3% | 54/60 |
| base | slt | 10/253 | 4.0% | 28/30 |
| base | rms | 17/253 | 6.7% | 26/30 |

## Three errors worth inspecting

| Clip | Script | Tiny | Base |
| --- | --- | --- | --- |
| hearing-rms | no dizziness | no designous | no dizziness |
| cough-rms | dry cough | dry cough | dry cuff |
| hearing-slt | right ear | ride | ride |

Both models lost the location in the last example. A phrase can also pass while the sentence changes meaning. In `back-rms`, Base preserved “no weakness” but changed “either leg” to “the upper leg.”

**Decision.** Keep Tiny as the [default](../app/config.py). Before changing the model, compare more speakers and noisy conversations, then measure peak memory and response time under the deployment limits. This run covers short, clean, single-speaker English scripts. It cannot establish clinical reliability, real-world error rates, or SOAP draft quality.

## How the comparison works

- **Inputs.** Ten fictional scripts each have three target phrases chosen before inference. FFmpeg's Flite filter reads each script with two voices, `slt` and `rms`. These are paired readings of the same material. No patient records or recorded visits were used.
- **Inference.** [The runner](transcribe.py) generates 16 kHz mono WAV files once and passes each file to both models. It uses the same CPU int8 inference, single thread and beam size of one as the app. The saved JSON includes model revisions, software versions, audio hashes and both sets of predictions.
- **Word error rate.** [The scorer](score.py) computes the minimum number of insertions, deletions and substitutions per clip, then divides total edits by total reference words. It lowercases English text, separates runs of letters and digits, ignores punctuation and maps digits from 0 through 10 to words.
- **Phrase matches.** Count each target once per clip if it appears as consecutive whole words after normalization. A paraphrase can miss. A contradiction elsewhere can pass. Inspect the transcripts alongside the counts.
- **Checks.** A second local inference run produced identical WAV hashes and transcripts. An independent JiWER 4.0.0 calculation agreed on both edit totals. The [tests](../tests/test_evaluation.py) check the published numbers and reject incomplete pairs or changed scripts.

## Reproduce the results

From the repository root, rescore the recorded predictions using only Python 3.11 or later. This prints the table and lists missed phrases by clip.

```bash
python -m evals.score --misses
```

For fresh inference, use the [backend virtual environment](../README.md#account-workspace) and an FFmpeg build with the `flite` filter. The first run downloads the two pinned model revisions from Hugging Face. The script uses temporary audio files and requires a new output filename. It works without an OpenAI key, database or running API server. A startup configuration warning about missing keys is expected.

```bash
ffmpeg -hide_banner -filters | grep flite
python -m evals.transcribe fresh-run.json
python -m evals.score fresh-run.json --misses
```

Different runtime or voice builds can affect the audio and predictions. Compare the hashes and versions in the JSON before attributing a change to a model.

## SOAP evaluation

[Read the paired results](soap-results.md) · [Inspect the app prompt outputs](qwen-drafts.json) · [Inspect the experiment](qwen-example.json)

From the repository root with the backend dependencies installed, replay both runs offline. No model, API key or running server is required. The app may warn about missing credentials on import.

```bash
python -m evals.draft_score --details
python -m evals.draft_score evals/qwen-example.json --details
python -m pytest -q tests/test_evaluation.py tests/test_draft_score.py
```

The [runner](draft_run.py) reuses the [app request builder and parser](../app/services/ai_summary.py) with the default preferences. It sends only each fictional script and system instructions to the model. The [scorer](draft_score.py) verifies the case order and fingerprints of the scripts, rubrics and request settings. A changed prompt makes its saved scores stale. Regenerate and inspect the predictions before updating regression expectations. Transport errors stop a run. Incomplete or unparsable drafts earn zero credit, including for required empty fields.

- Each target counts once in its designated section. A second occurrence elsewhere earns no extra credit. An unmatched target may be a paraphrase.
- Ordinary targets use the transcription benchmark’s normalized whole-word matcher. A denial requires a listed cue such as “no” or “denies” immediately before the symptom. A dose requires the medication, numeric amount and unit together. These checks do not evaluate frequency, contradictions, full negation scope or clinical correctness.
- The [same matcher used for saved notes](../app/services/evidence.py) checks the literal draft sentence and source passage. The paired target check also requires the target in both passages in the expected section. A correct match still needs review for meaning.
- The [regression tests](../tests/test_draft_score.py) cover altered inputs, missing cases, decimal doses, unit substitutions, misplaced negations, duplicate JSON keys and quotes that refer to a different fact.

### Run local inference

Use a separate Python 3.12 environment with the backend dependencies. The local engine is optional. The weights download is about 1.1 GB. The runner verifies their SHA-256 before loading. Keep the weights outside the repository.

```bash
python -m pip install --only-binary=:all: --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.38
MODEL="$(python -c 'from huggingface_hub import hf_hub_download; print(hf_hub_download("Qwen/Qwen2.5-1.5B-Instruct-GGUF", "qwen2.5-1.5b-instruct-q4_k_m.gguf", revision="91cad51170dc346986eccefdc2dd33a9da36ead9"))')"
python -m evals.draft_run --gguf "$MODEL" app-run.json
python -m evals.draft_run --gguf "$MODEL" --example example-run.json
python -m evals.draft_score app-run.json --details
python -m evals.draft_score example-run.json --details
```

### Run the configured provider

Only run this with a configured `OPENAI_API_KEY` and a budget for **14 billable requests plus possible retries**. The runner refuses existing output files. The hosted run uses the unchanged application prompt.

```bash
python -m evals.draft_run --live hosted-run.json
python -m evals.draft_score hosted-run.json --details
```

Pass `--usd-per-million INPUT OUTPUT` to the scorer with the applicable input and output token rates to estimate uncached generation cost. The estimate excludes discounts, failed attempts and retries. The earlier `python -m evals.soap --live` command remains available for the original ten scripts.
