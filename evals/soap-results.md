# What a tie on 42 SOAP checks concealed

**Keep the current prompt.** On the same 14 fictional visits, a local model placed 32 of 42 target details correctly with either prompt. The revised prompt recovered seven details and lost seven others. Six losses involved negation. Two denials disappeared entirely.

[Original outputs](qwen-drafts.json) · [Experimental outputs](qwen-example.json) · [Prompt addition](example.txt) · [Reproduce the comparison](README.md#soap-evaluation)

## Paired results

Both runs used **Qwen2.5 1.5B Instruct Q4_K_M** locally on CPU. The baseline uses Scribsy’s default request text. The experiment adds section rules, directions to copy source sentences and one fictional example. The production GPT-4o model has not been evaluated here.

| Check | App prompt | With example |
| --- | ---: | ---: |
| Parsed four-section drafts | 14/14 | 14/14 |
| Target in expected section | 32/42 | 32/42 |
| Target only in another section | 8/42 | 8/42 |
| Target unmatched anywhere | 2/42 | 2/42 |
| Negation in expected section | 9/12 | 3/12 |
| Negation anywhere | 12/12 | 10/12 |
| Medication, dose and unit together | 5/5 | 5/5 |
| Required empty fields left empty | 21/27 | 4/27 |
| Drafts with a usable source link | 0/14 | 4/14 |
| Distinct accepted links / proposals | No proposals | 8/11 |
| Targets shared by a linked claim and quote in the right section | 0/42 | 7/42 |

## Where seven gains and seven losses canceled out

| SOAP section | App prompt | With example | Change in correctly placed details |
| --- | ---: | ---: | ---: |
| Subjective | 26/28 | 19/28 | −7 |
| Objective | 3/5 | 4/5 | +1 |
| Assessment | 2/2 | 2/2 | 0 |
| Plan | 1/7 | 7/7 | +6 |

The example recovered six follow-up details in Plan and put the ankle finding in Objective. All seven losses came from Subjective. Five details appeared elsewhere, including “left foot.” The hearing draft omitted “no dizziness” and the back draft omitted “no weakness.”

## Reading the drafts against their sources

| Case | What the model did | Why the check matters |
| --- | --- | --- |
| Ankle | The experiment added advice to rest and elevate the ankle. The script ends with an exam finding. | The source matcher rejected the invented quotation. The sentence still appeared in the draft. |
| Back | The experiment added a recommendation for rest and pain relief and dropped the denial of weakness. | The unsupported plan and the missing detail are separate review findings. |
| Skin | The baseline suggested adjusting treatment at follow-up. The script only mentioned scheduling a visit. | All three phrase checks passed. A new assertion can still slip through. |
| Tablet | The experiment put the same blood pressure follow-up in Assessment and Plan, with an exact quote for both. | An exact quotation can accompany a misplaced statement. |
| Two drugs | The experiment repeated JSON keys inside one reference. The parser kept only the last set of values. | The replay flags duplicate keys and counts only the proposals the app actually received after parsing. |

These are examples from comparing the generated text to the scripts, without clinician adjudication. Six of the experiment’s 23 unexpectedly filled sections contained only placeholders such as “None” or “N/A.” The other 17 include restatements and misplaced content. Counting all 23 as hallucinations would overstate the evidence.

## Timing and scope

| Local measurement | App prompt | With example |
| --- | ---: | ---: |
| Median generation time | 3.66 s | 3.34 s |
| p95 generation time | 7.36 s | 15.21 s |
| Input tokens across 14 visits | 3,900 | 7,764 |
| Output tokens across 14 visits | 872 | 1,079 |

One sequential generation per case in each run, six CPU threads, seed 41, temperature 0.3, 768 output-token cap. Timing excludes loading weights and includes the first request. With 14 observations nearest-rank p95 is the slowest request. Runtime and prompt caching can vary. Local generation incurred no hosted API charges. Compute cost and production latency remain unmeasured.

The inputs are the [ten original scripts](visits.json) plus [four medication histories](medications.json). The runner uses original text so transcription errors cannot affect these results. The experiment was designed after seeing baseline errors. This is a small exploratory comparison on the same examples, with no held-out evaluation or statistical significance claim.

**Next test.** Evaluate the configured model on a separate set of synthetic visits. Review unsupported claims and missing denials independently of the link count before considering a prompt change.
