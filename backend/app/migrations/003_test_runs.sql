CREATE TABLE IF NOT EXISTS test_runs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
    command TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'passed',
    summary TEXT NOT NULL DEFAULT '',
    output_excerpt TEXT NOT NULL DEFAULT '',
    duration_seconds REAL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_test_runs_project_created ON test_runs (project_id, created_at);
CREATE INDEX IF NOT EXISTS ix_test_runs_session ON test_runs (session_id);
