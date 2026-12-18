# What gets lost between a visit and its transcript?

[Rescore the results](#reproduce-the-results) · [Read the scripts](visits.json) · [Inspect all 40 transcripts](transcripts.json)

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

## Optional SOAP evaluation

No live SOAP results are included. [This separate runner](soap.py) sends the ten original scripts directly to [Scribsy's drafting service](../app/services/ai_summary.py) with [default preferences](../app/services/preferences.py). Using the original text isolates drafting from transcription errors.

With `OPENAI_API_KEY` configured, the following command makes **billable provider calls** for the ten fictional scripts. The service may retry a failed request.

```bash
python -m evals.soap --live
```

The report shows each draft, counts how many of 30 phrases appear in their expected SOAP section and checks whether 18 sections with no supporting text stay empty. A failed request stops the run. Read every flagged draft against the script, since these checks only measure wording, placement and empty fields.
