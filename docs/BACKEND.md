# Backend foundation

## Identity trust boundary

Production is a Cloudflare Worker behind Sites dispatch. Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, cookies and trusted identity injection. Normal top-level sign-in links are used. Recovery is handled by the identity provider; the application never collects passwords.

Every account query uses `oai-authenticated-user-id` as its owner key. Email and name are display fields. **Do not expose this Worker through another ingress that forwards caller-controlled identity headers.** Another host requires verified authentication, not trusting arbitrary HTTP headers.

Local development strips supplied identity headers and injects a fixed simulated identity only after loopback sign-in. That code is not bundled into production. Local simulation is not production authentication.

## Storage and concurrency

The D1 binding is DB. The schema-only migrations start with `drizzle/0000_backend.sql` and append `drizzle/0001_connectors_schedules.sql` and `drizzle/0002_workflow_delivery.sql`, indexed by `drizzle/meta/_journal.json`. Sites applies hosted migrations during publication. The local adapter applies migrations to a separate SQLite database. Request handling never creates/alters tables.

Tables: users, workspaces, workflows, validations, connections, executions, execution_steps and rate_limits. Records are keyed by authenticated owner. Execution history is separate from editable workspace snapshots.

A workspace save supplies an expected revision. A D1 transaction first compares/updates that revision and assigns a unique write token. Every dependent delete/insert is guarded by that token in the same batch. A stale request cannot replace rows and returns 409. The client serializes saves and pauses after conflicts; export unsaved work and reload.

Product records no longer use localStorage. Earlier local blueprints must be imported explicitly. Planning connections are labels only; secrets are stored separately in the encrypted credentials table.

## API

| Method/path | Behavior |
| --- | --- |
| GET /api/me | Platform identity, binding availability and executable operations |
| GET /api/state | Profile, blueprints, structural validations, planning labels and revision |
| PUT /api/state | Account snapshot: `{expectedRevision,state}` |
| POST /api/workflows/:id/run | Execute an owned non-archived workflow with `{input}`; requires Idempotency-Key |
| GET /api/runs | Latest 100 account execution summaries |
| GET /api/runs/:id | Owned execution, input/output and step results |

Mutations require matching Origin, X-Flow-Request: 1 and application/json. Cross-site writes are rejected. Identity status is the only anonymous API. Error responses omit SQL details. No permissive CORS policy is installed.

## Executable operations

- Manual Input / Receive input: forward the supplied JSON.
- Filter Items / Filter items: `{path:"items",field:"active",equals:true}` selects matching records into `{items:[...]}`.
- Set Fields / Set fields: `{fields:{approved:{"$path":"items"},stage:"ready"},keepInput:false}` builds an output object. Field lookup is bounded, checks own properties, and never evaluates code.

Eleven adapter types execute through the encrypted vault; see CONNECTORS.md. Unsupported nodes fail explicitly. No arbitrary code or SQL is executed; HTTP destinations require operator allowlisting.

## Run semantics and bounds

Runs are synchronous and bounded, triggered manually or by a due schedule. A running row is saved before processing; terminal state and steps commit in a batch. Repeating a key/input returns the same run. Reusing a key with different workflow/input returns 409. Interrupted rows become failed on later reads after two minutes. This describes the legacy synchronous API. New UI/scheduled/webhook runs use the durable queue, checkpoints, bounded retries and cooperative cancellation described in WORKFLOW_DELIVERY.md. Queue-owned runs are excluded from legacy stale-run finalization.

Limits: 25 steps, 64 KB input, 64 KB step output, 256 KB aggregate data, 10 new runs/account/minute and 60 workspace writes/account/minute. Snapshots are at most 512 KB, 100 workflows, 200 validations and 100 planning labels. Node configuration is capped at 16 KB; reserved object keys and credential-shaped configuration keys are rejected. These are application limits, not provider-quota claims.

## Development and tests

Requires Python 3.12+ and Node.js 24.14+ (built-in SQLite); no package installation.

```sh
python build.py
node scripts/dev.mjs
```

Open the printed loopback URL and use the explicit development sign-in simulation. Local records are in ignored `.local/development.sqlite3`, separate from hosted D1.

```sh
node --test --test-isolation=none tests/backend.test.mjs tests/services.test.mjs tests/delivery.test.mjs tests/launch.test.mjs
node --check src/app.js
node --check worker/runtime.mjs
python check.py
```

The build embeds static assets in dist/server/index.js. It excludes the identity simulator, runtime database and user data. Preserve Sites project identity and audience when publishing.

Credentials, OAuth and external adapters are described in CONNECTORS.md; schedule APIs and the private dispatcher in SCHEDULER.md. New tables: credentials, oauth_states, schedules, schedule_fires and scheduler_ticks. Billing is parked. Queue jobs/attempts, signed webhook endpoints/events, retries and cancellation are implemented in delivery.mjs and documented in WORKFLOW_DELIVERY.md. Shared teams, email delivery, commercial policies and managed database recovery policy remain future work. Track hosted verification in STATUS.md.

## Launch controls

Migration 0003_launch_controls.sql adds account_controls, audit_events, support_requests and support_messages. See LAUNCH.md for data export/restore, retention, deletion receipts, operations and support operator authorization. Optional node.when guards preserve skipped checkpoints. Scheduled ticks now also perform bounded history cleanup.
