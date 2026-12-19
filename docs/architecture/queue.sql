-- Disposable PostgreSQL protocol experiment. Never run as a migration.
-- The test supplies a fresh schema, fictional owner IDs and placeholder output.
CREATE TABLE jobs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id integer NOT NULL,
    request_key text NOT NULL,
    input_fingerprint text NOT NULL,
    state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','ready','failed')),
    stage text NOT NULL DEFAULT 'transcribe' CHECK (stage IN ('transcribe','draft')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 4),
    generation bigint NOT NULL DEFAULT 0,
    lease_until timestamptz,
    transcript text,
    UNIQUE (owner_id, request_key),
    CHECK ((state = 'running') = (lease_until IS NOT NULL)),
    CHECK ((stage = 'draft') = (transcript IS NOT NULL)),
    CHECK (state <> 'ready' OR stage = 'draft')
);

CREATE INDEX queued ON jobs (id) WHERE state = 'queued';
CREATE INDEX running ON jobs (lease_until) WHERE state = 'running';

-- This stands in for a staged result. Workers cannot edit a clinician's note.
CREATE TABLE results (
    job_id bigint PRIMARY KEY REFERENCES jobs(id),
    draft text NOT NULL
);

-- One short transaction per claim. Never hold a row lock during model inference.
CREATE FUNCTION claim_job() RETURNS SETOF jobs LANGUAGE sql AS $$
    WITH candidate AS (
        SELECT id FROM jobs WHERE state = 'queued' AND attempts < 4
        ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE jobs AS j SET state = 'running', attempts = attempts + 1,
        generation = generation + 1, lease_until = clock_timestamp() + interval '60 seconds'
    FROM candidate WHERE j.id = candidate.id RETURNING j.*
$$;

-- A sweeper handles abandoned attempts. The fourth failure ends automatic retries.
CREATE FUNCTION recover_expired() RETURNS SETOF bigint LANGUAGE sql AS $$
    UPDATE jobs SET state = CASE WHEN attempts >= 4 THEN 'failed' ELSE 'queued' END,
        lease_until = NULL
    WHERE state = 'running' AND lease_until <= clock_timestamp()
    RETURNING id
$$;

-- Persist the transcript and make drafting eligible together. Reset only the stage budget.
CREATE FUNCTION checkpoint(bigint, bigint, text) RETURNS SETOF bigint LANGUAGE sql AS $$
    UPDATE jobs SET transcript = $3, stage = 'draft', state = 'queued',
        attempts = 0, lease_until = NULL
    WHERE id = $1 AND generation = $2 AND state = 'running' AND stage = 'transcribe'
        AND lease_until > clock_timestamp() AND length(trim($3)) > 0
    RETURNING id
$$;

-- Completion and result insertion commit together, even if the caller loses the reply.
CREATE FUNCTION publish_result(bigint, bigint, text) RETURNS SETOF bigint LANGUAGE sql AS $$
    WITH won AS (
        UPDATE jobs SET state = 'ready', lease_until = NULL
        WHERE id = $1 AND generation = $2 AND state = 'running' AND stage = 'draft'
            AND lease_until > clock_timestamp() AND length(trim($3)) > 0
        RETURNING id
    )
    INSERT INTO results (job_id, draft) SELECT id, $3 FROM won RETURNING job_id
$$;
