CREATE TABLE users (id TEXT PRIMARY KEY NOT NULL, email TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE workspaces (owner_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id), profile_json TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, write_token TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE workflows (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL, data_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE TABLE validations (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, data_json TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE TABLE connections (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, data_json TEXT NOT NULL, PRIMARY KEY(owner_id,id));
--> statement-breakpoint
CREATE TABLE executions (owner_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, workflow_id TEXT NOT NULL, workflow_name TEXT NOT NULL, request_key TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, input_json TEXT NOT NULL, output_json TEXT, error TEXT, PRIMARY KEY(owner_id,id), UNIQUE(owner_id,request_key));
--> statement-breakpoint
CREATE INDEX executions_owner_started ON executions(owner_id,started_at);
--> statement-breakpoint
CREATE TABLE execution_steps (owner_id TEXT NOT NULL, execution_id TEXT NOT NULL, step_index INTEGER NOT NULL, node_id TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL, input_json TEXT NOT NULL, output_json TEXT, error TEXT, duration_ms INTEGER NOT NULL, PRIMARY KEY(owner_id,execution_id,step_index), FOREIGN KEY(owner_id,execution_id) REFERENCES executions(owner_id,id) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE rate_limits (owner_id TEXT NOT NULL, bucket TEXT NOT NULL, used INTEGER NOT NULL, PRIMARY KEY(owner_id,bucket));
