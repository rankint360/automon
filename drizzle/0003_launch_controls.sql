CREATE TABLE account_controls (owner_id TEXT PRIMARY KEY NOT NULL, state TEXT NOT NULL DEFAULT 'active', retention_days INTEGER NOT NULL DEFAULT 30, revision INTEGER NOT NULL DEFAULT 0, delete_token TEXT, last_cleanup INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE audit_events (owner_id TEXT NOT NULL, id TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE INDEX audit_owner_time ON audit_events(owner_id,created_at);
--> statement-breakpoint
CREATE TABLE support_requests (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, subject TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', revision INTEGER NOT NULL DEFAULT 0, request_key TEXT NOT NULL, fingerprint TEXT NOT NULL, write_token TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(owner_id,id), UNIQUE(owner_id,request_key));
--> statement-breakpoint
CREATE TABLE support_messages (owner_id TEXT NOT NULL, request_id TEXT NOT NULL, id TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner_id,request_id,id), FOREIGN KEY(owner_id,request_id) REFERENCES support_requests(owner_id,id) ON DELETE CASCADE);
