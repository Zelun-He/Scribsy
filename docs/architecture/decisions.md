# Architecture decision records

[Overview](README.md) · [Capacity evidence](capacity.md) · [Job contract](jobs.md)

## ADR 001 · Checkpoint before drafting

**Proposed.** Persist the transcript and queue the drafting stage in one short transaction. Save the result separately from the clinician's note.

The existing [response](../../app/api/endpoints/transcribe.py) can return usable text even when generation fails. A background worker should preserve that behavior across restarts. A single opaque task that retries everything would repeat transcription and could overwrite edits. Separate stages require tracking ownership, expiry and a review version. A crash after a provider call but before a commit may still repeat a billable request. One committed result does not imply one inference call.

## ADR 002 · Start with PostgreSQL for job ownership

**Tested in isolation.** Use a jobs table and one worker process for the first release. The [database experiment](queue.sql) exercises claims, generation checks and rollback. A process-local background task would lose its queue on restart. PostgreSQL makes the transcript checkpoint and the next claimable stage part of the same commit.

Poll with an indexed query and a bounded delay. Monitor the age of the oldest eligible job, abandoned leases, database load and processing time by stage. Add worker capacity if decoding is saturated. Consider a separate broker when polling affects interactive queries or independently scaled workers need separate delivery policies.

## ADR 003 · Store audio once and plan for AWS delivery

**Proposed.** Reuse the [S3 integration](../../app/services/s3_service.py) behind a storage interface. Require verified shared storage before accepting jobs in a multi-host deployment. Local disk is suitable only for single-host development. Never put patient names, source filenames, audio or transcripts in queue messages or monitoring labels.

```mermaid
flowchart LR
    API[FastAPI] -->|Audio| S3[(Private S3)]
    API -->|Job and event| PG[(PostgreSQL)]
    PG --> Relay[Outbox relay]
    Relay --> SQS[SQS]
    SQS --> ECS[Fargate workers]
    ECS -->|Checkpoint| PG
    ECS -->|Read audio| S3
    SQS --> DLQ[Dead-letter queue]
```

If a broker becomes necessary, commit a pending event with the job or stage change. A relay sends its job ID and expected stage version to SQS, then records delivery. Consumers claim the matching database version, extend visibility while active and acknowledge only after commit. Reconcile stranded work and inspect exhausted deliveries before replay. Duplicate messages must leave completed stages unchanged.

Use short-lived worker credentials, limit object access by role and verify deletion against storage. The [current retention helper](../../app/services/audio_retention.py) clears a database key after a local file operation. That does not establish that a remote object was removed. Test remote deletion, lifecycle expiry and interrupted uploads with fictional files before enabling shared storage. Keep content out of CloudWatch metrics. Provision any future resources in Terraform after measuring memory, demand and budget.

References include the AWS guides to [transactional outboxes](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html), [duplicate delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html) and [dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html).

## Rollout and rollback

Keep the current synchronous routes available. First enable a single worker and dashboard polling for synthetic accounts only. Test a lost acceptance response, interrupted upload, worker termination at each checkpoint, ownership changes, provider outages and concurrent review. Compare acceptance and recovery against the [targets](README.md). On rollback, stop new async submissions, let existing jobs drain and keep result retrieval available. Never silently replay a queued recording through the old route.
