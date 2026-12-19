# Transcription capacity

[Architecture overview](README.md) · [Raw timings](baseline.json) · [Runner](../../evals/capacity.py)

## Measured baseline

Twenty short recordings, 162.90 seconds of audio per pass. Each file matched the hash from the [synthetic speech benchmark](../../evals/README.md). One warm Whisper Tiny instance processed the same recordings in order, first sequentially and then in five batches of four.

| Batch size | Calls | Median | p95 | Elapsed | Clips/s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 20 | 1.17 s | 1.37 s | 23.87 s | 0.84 |
| 4 | 20 | 3.26 s | 5.28 s | 26.00 s | 0.77 |

A [second run](repeat.json) gave p95 values of 1.41 s and 5.15 s. The same four-at-once pattern increased waiting time in both runs.

The 19th fastest of 20 completions gives p95. Each call is timed from batch release through its result, including lock waits. Throughput divides calls by summed batch wall time. Summing overlapping call durations would overstate elapsed time.

This measures the [service](../../app/services/transcription.py) on one local x86-64 runtime using CPU int8, one model thread and beam size one. Model download, warm-up, HTTP, storage, database and drafting are outside the timer. The small sample and fixed order make this a contention check. Real visit latency, peak load and cloud sizing still require longer recordings on deployment hardware.

## Planning scenario

The following numbers are assumptions to test. They do not describe current traffic.

| Input or calculation | Result |
| --- | ---: |
| 20 clinicians × 12 audio visits per workday | 240 recordings/day |
| 15 minutes each × 240 | 60 audio hours/day |
| 64 kbit/s × 900 seconds ÷ 8 | 7.2 MB/recording |
| 240 × 7.2 MB, single upload | 1.728 GB/day |
| Preview and save both send the file for all visits | 3.456 GB/day of incoming audio |
| 30 active days × 1.728 GB, one retained copy | 51.84 GB |
| 25% of daily visits submitted in one peak hour | 60 jobs/hour |

Storage uses decimal units and excludes replicas, metadata, backups, partial uploads and transcripts. Thirty active days is an example inventory window. Product retention needs a separate decision. At the [default 50 MiB limit](../../app/config.py), 100 simultaneous full-size in-memory reads could hold about 4.88 GiB of payload alone. Stream uploads with bounded buffers and limit admission before inference.

**Worker sensitivity.** At 60 arrivals/hour and 70% target utilization, divide peak arrivals times mean worker seconds by 3,600 × 0.70, then round up. A hypothetical 120 seconds of worker occupancy per visit needs three slots. At 240 seconds it needs six. These are independent slots with adequate CPU and memory. Extra callers sharing one model lock still use one slot. Benchmark 15-minute audio and provider wait time before choosing a count.

## Reproduce

Run from the repository root. Reading either saved run needs only Python 3.11 or later. Fresh inference uses the [backend dependencies and FFmpeg with Flite](../../evals/README.md#reproduce-the-results) and downloads the pinned Tiny revision on first use.

```bash
python -m evals.capacity
python -m evals.capacity --read docs/architecture/repeat.json
python -m evals.capacity --run fresh-capacity.json
python -m evals.capacity --read fresh-capacity.json
```

Compare WAV matches, model revision and package versions before comparing times. Keep the published run for reference. For the next load test, record p50 and p95 separately for upload completion, durable acceptance, queue wait, transcription, drafting and total time to review. Track rejection counts, worker memory and retry counts alongside latency.
