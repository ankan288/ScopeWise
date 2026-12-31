CREATE TABLE IF NOT EXISTS ai_jobs (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    operation TEXT NOT NULL,
    idem_key TEXT NOT NULL,
    digest TEXT NOT NULL,
    payload TEXT NOT NULL,
    mode TEXT NOT NULL,
    status TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    lease_token TEXT NOT NULL DEFAULT '',
    lease_until DOUBLE PRECISION NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL,
    expires_at DOUBLE PRECISION NOT NULL,
    result TEXT,
    UNIQUE(owner_id, operation, idem_key)
);
CREATE INDEX IF NOT EXISTS ai_jobs_claim ON ai_jobs(status, created_at);
CREATE INDEX IF NOT EXISTS ai_jobs_expiry ON ai_jobs(expires_at);
CREATE TABLE IF NOT EXISTS idempotency_records (
    actor TEXT NOT NULL,
    operation TEXT NOT NULL,
    idem_key TEXT NOT NULL,
    digest TEXT NOT NULL,
    response_json TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    expires_at DOUBLE PRECISION NOT NULL,
    PRIMARY KEY(actor, operation, idem_key)
);
CREATE INDEX IF NOT EXISTS idempotency_expiry ON idempotency_records(expires_at);
CREATE INDEX IF NOT EXISTS idempotency_resource ON idempotency_records(resource_id);
CREATE TABLE IF NOT EXISTS provider_circuits (
    name TEXT PRIMARY KEY,
    failures INTEGER NOT NULL,
    open_until DOUBLE PRECISION NOT NULL,
    probe_until DOUBLE PRECISION NOT NULL,
    generation INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_events (
    bucket TEXT NOT NULL,
    created_at DOUBLE PRECISION NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_events_bucket ON rate_events(bucket, created_at);
