CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT,
    title TEXT NOT NULL,
    client_name TEXT NOT NULL DEFAULT '',
    client_email TEXT NOT NULL DEFAULT '',
    data_json TEXT NOT NULL,
    score INTEGER NOT NULL,
    ready INTEGER NOT NULL,
    version INTEGER NOT NULL,
    approved_version INTEGER,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portals (
    token TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    client_name TEXT,
    comment TEXT,
    responded_at TEXT,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS reminders (token TEXT PRIMARY KEY);
CREATE INDEX IF NOT EXISTS project_owners ON projects(owner_id);
CREATE INDEX IF NOT EXISTS review_deadlines ON portals(status, expires_at);
CREATE INDEX IF NOT EXISTS project_versions ON portals(project_id, version);
CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    size INTEGER NOT NULL,
    removed INTEGER NOT NULL DEFAULT 0
);
