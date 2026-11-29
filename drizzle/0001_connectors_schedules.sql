CREATE TABLE credentials (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, provider TEXT NOT NULL, label TEXT NOT NULL, ciphertext TEXT NOT NULL, iv TEXT NOT NULL, key_version TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, revoked INTEGER NOT NULL DEFAULT 0, refresh_lock TEXT, refresh_until INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE TABLE oauth_states (state_hash TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, provider TEXT NOT NULL, label TEXT NOT NULL, ciphertext TEXT NOT NULL, iv TEXT NOT NULL, key_version TEXT NOT NULL, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE schedules (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, workflow_id TEXT NOT NULL, interval_minutes INTEGER NOT NULL, input_json TEXT NOT NULL, next_run INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, lease_token TEXT, lease_until INTEGER NOT NULL DEFAULT 0, last_status TEXT, last_error TEXT, last_run_id TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE INDEX schedules_due ON schedules(enabled,next_run,lease_until);
--> statement-breakpoint
CREATE TABLE schedule_fires (owner_id TEXT NOT NULL, schedule_id TEXT NOT NULL, scheduled_at INTEGER NOT NULL, execution_id TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(owner_id,schedule_id,scheduled_at));
--> statement-breakpoint
CREATE TABLE scheduler_ticks (id TEXT PRIMARY KEY NOT NULL, started_at TEXT NOT NULL, completed INTEGER NOT NULL, failed INTEGER NOT NULL);
