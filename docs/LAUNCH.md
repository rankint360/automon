# Individual-account launch scope

The selected public name is Taskento. Billing is parked. This document distinguishes implemented software from setup and live verification needed before opening the platform to customers. The existing private Site and the prepared independent Cloudflare target have separate identity, database and scheduler configuration; see SELF_HOSTING.md before cutover.

## Implemented application paths

Authentication/onboarding, profile saving, template and blank-workflow editing, structural validation, duplicate/archive/restore, blueprint import/export, encrypted credentials, OAuth/refresh adapters, schedule and signed webhook controls, durable execution, safe retries, cancellation, conditions, run history, support conversations, operations and data controls are implemented.

Conditions are optional node.when objects with path/operator/value. Operators: equals, not_equals, exists, not_exists, greater_than and less_than. They read the preceding step output. Missing paths fail comparisons; exists distinguishes an existing null value from absence. Numeric comparisons require actual numbers. False conditions commit a skipped checkpoint and preserve input. Pair conditions to build conditional routes; this is a bounded sequential model, without cycles, joins, arbitrary code or a general graph engine. JSON exports retain conditions.

## Data controls

- GET /api/account returns state, retention_days and revision. PATCH requires retentionDays (7–365) and revision. Default terminal-run retention is 30 days.
- GET /api/account/export returns flow-workspace-v2 with editable workspace records and connection/trigger metadata. It excludes credential secrets, signing keys, execution payloads and support messages. Keep the downloaded file private.
- POST /api/account/import accepts {expectedRevision,backup}; supports v2 and earlier flow-workspace-v1 backups. Restore replaces editable records, clears credential references and pauses all triggers in the same guarded transaction. Pending/running work prevents restore; cancel or finish it first. Stored credential secrets remain encrypted and must be rebound explicitly. This is not a full infrastructure/database disaster-recovery backup.
- GET /api/account/history-export returns ten owned executions with input/output/steps per page and a nextCursor. Pass that value as before on the next page. Exports are not an immutable database snapshot; export while workflows are idle for a stable archive. Support conversations have their own authenticated API.
- POST /api/account/cleanup removes up to 50 expired terminal executions for the caller. The private hourly pulse also performs bounded cleanup for up to five accounts, rotating by last_cleanup. Active and needs_review runs are preserved. Removing old executions also removes their queue attempts, steps, schedule-fire and webhook deduplication records. Deduplication therefore lasts through retained history, not forever.
- DELETE /api/account requires exact confirmation DELETE MY DATA. Running jobs must finish/cancel and settle first. The transaction removes owned workspace data, credentials, triggers, history, support and audit records. It does not delete the ChatGPT identity account or global operator keys. A minimal owner ID/state/timestamp receipt prevents silent recreation. Ordinary API calls return 410 afterwards. POST /api/account/reopen with START NEW creates an explicitly empty workspace on the next account request.

## Operations and support

GET /api/operations returns only the caller's execution/queue counts, recent failures, data-control activity and shared non-personal dispatcher heartbeat. A missing/older-than-two-hours heartbeat needs attention. It is not an uptime guarantee. Activity records cover retention, restore and cleanup, with a 90-day limit; they are not a complete security audit trail.

GET/POST /api/support lists/creates owned conversations. Creation requires an Idempotency-Key, subject (200 characters) and message (4000). Matching repeats return the existing ID; changed content returns 409. GET /api/support/:id reads an authorized conversation. POST /api/support/:id/messages requires message and revision. PATCH /api/support/:id requires open/closed status and revision. There are at most 50 conversations/account and 50 messages/conversation. Content is rendered as escaped text.

Operators use /api/support?inbox=1. Configure SUPPORT_ADMIN_IDS as a comma-separated allowlist of actual trusted oai-authenticated-user-id values from signed-in Site sessions. These IDs are Site-specific; do not substitute an account email, Sites sharing ID or caller role header. The operator inbox remains unavailable to ordinary users when this setting is empty. Never grant operator access from browser-submitted profile data. Local QA explicitly configures its simulated builder as an operator; that setting is excluded from the Worker. Support requests are persisted, without email delivery or a response-time promise. Staffing and the production operator allowlist are deployment tasks.

## Verification boundaries

All 101 API/unit/adapter tests pass. Seventeen launch-control tests add conditions, exports/restores, retention, full owned deletion, concurrent deletion/creation protection, support permissions/revisions/idempotency and operations isolation. The remaining suites test identity/storage, connectors/OAuth, scheduling, signatures, queues, recovery, retry and cancellation. Provider calls are mocked.

Browser QA uses an isolated ignored .local/launch-qa.sqlite3 database with explicit local identity simulation. Recorded flows are in qa/launch-flow-matrix.json. Browser evidence is not proof of a hosted identity-provider login or live third-party consent/action. Production migration and service-only checks are recorded in STATUS.md after publication.

## Decisions and configuration still needed

| Requirement | Current boundary |
| --- | --- |
| Public name and branding | Taskento identity and shared assets applied |
| Company identity/contact and final policies | Not supplied; current pages describe preview behavior, not final commercial policies |
| Customer audience/domain | Existing owner-private Site preserved; no public release performed |
| Live OAuth/connector credentials | Operator/provider setup and real consent/action verification required |
| Public webhook reachability | Private gate preserved; approved ingress/provider signature adapters required |
| Support staffing/operator identity | Configure trusted SUPPORT_ADMIN_IDS; no email transport selected |
| Unattended operation | Existing hourly Sites task reused; observe real unattended executions and configure operational ownership |
| Platform database recovery | User exports implemented; managed backup/restore policy and recovery drill still required |
| Billing | Parked, with no provider/checkout/subscription/entitlement activation |

Shared teams, invitations and collaborative roles are outside this individual-account launch scope. Do not advertise them as available. Do not call the platform publicly launch-ready until the applicable rows above are resolved.
