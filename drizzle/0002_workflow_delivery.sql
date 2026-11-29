CREATE TABLE queue_jobs (owner_id TEXT NOT NULL, id TEXT NOT NULL, workflow_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', next_step INTEGER NOT NULL DEFAULT 0, output_json TEXT NOT NULL, total_bytes INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3, deliveries INTEGER NOT NULL DEFAULT 0, available_at INTEGER NOT NULL, lease_token TEXT, lease_until INTEGER NOT NULL DEFAULT 0, active_step INTEGER, active_safe INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0, last_error TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(owner_id,id), FOREIGN KEY(owner_id,id) REFERENCES executions(owner_id,id));
--> statement-breakpoint
CREATE INDEX queue_due ON queue_jobs(status,available_at,lease_until);
--> statement-breakpoint
CREATE TABLE queue_attempts (owner_id TEXT NOT NULL, job_id TEXT NOT NULL, id TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL, step_index INTEGER NOT NULL, error TEXT, PRIMARY KEY(owner_id,job_id,id), FOREIGN KEY(owner_id,job_id) REFERENCES queue_jobs(owner_id,id));
--> statement-breakpoint
CREATE TABLE webhook_endpoints (id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL REFERENCES users(id), workflow_id TEXT NOT NULL, label TEXT NOT NULL, ciphertext TEXT NOT NULL, iv TEXT NOT NULL, key_version TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX webhook_owner ON webhook_endpoints(owner_id);
--> statement-breakpoint
CREATE TABLE webhook_events (endpoint_id TEXT NOT NULL REFERENCES webhook_endpoints(id), event_id TEXT NOT NULL, payload_hash TEXT NOT NULL, owner_id TEXT NOT NULL, execution_id TEXT NOT NULL, received_at TEXT NOT NULL, PRIMARY KEY(endpoint_id,event_id), FOREIGN KEY(owner_id,execution_id) REFERENCES executions(owner_id,id));
