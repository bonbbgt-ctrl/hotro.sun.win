

-- Idempotency: a client request/event can be committed only once.
CREATE TABLE IF NOT EXISTS chat_ai_requests (
 request_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'processing',
 reply TEXT, route TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS chat_event_keys (
 event_id TEXT PRIMARY KEY, session_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
);
