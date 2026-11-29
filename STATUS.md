# AutoMon — project status

Updated: 2026-11-28 (America/Los_Angeles).

**Workflow delivery is implemented and tested; deployed privately with hosted storage and access-boundary checks verified. Billing is parked by user request until final development.**

Working brand: Flow. [GitHub](https://github.com/rankint360/automon). [Owner-private Site](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/).

## Implemented

| Area | Behavior / boundary |
| --- | --- |
| Authentication | Sites-managed ChatGPT identity; authenticated account APIs; loopback simulation excluded from production |
| Database | D1 binding DB; append-only migrations, account isolation and atomic revision-checked workspace saves |
| Execution | Four core/trigger operations and 11 external adapter types; bounded sequential execution, persisted steps and idempotency |
| Credentials | AES-GCM encrypted account-bound vault; metadata-only listing, revocation and serialized OAuth refresh |
| OAuth | Google Sheets/Gmail/Drive, GitHub and Slack flows; operator client credentials still required |
| Scheduling | Whole-hour intervals, pause/resume, due-slot leases, deduplicated fires, missed-interval coalescing and heartbeat |
| UI | Credential creation/revocation, node account selection, schedules, webhook triggers, queued run delivery history/cancellation/retry controls and deferred billing screen |
| Durable delivery | D1 jobs/attempts, immutable snapshots, leased workers, step checkpoints, read retries/backoff, cooperative cancellation and uncertain-write review |
| Inbound webhooks | Encrypted endpoint keys, HMAC/timestamp validation, exact-body replay protection and atomic event enqueue; private Site ingress preserved |
| Website | 46 routes: 22 core, 15 tool details and 9 workflow details; shared catalog/renderers and reused assets |

## Verification

- **84 tests pass:** the previous 62 backend/service/adapter checks plus 22 queue/webhook/recovery/cancellation tests.
- Coverage includes account isolation, stale saves, persistence, encryption/tampering, secret omission, OAuth ownership/expiry/reuse, refresh locking, restricted HTTP origins, generic provider errors, scheduler leasing/coalescing and a scheduled core workflow run.
- Build, catalog/route checks, frontend and generated Worker syntax checks passed.
- Local browser: saved/reloaded a disposable fake credential, revoked it, created a paused schedule, enabled then paused it, and observed no console errors. No real provider action was performed.
- Connections, schedules and billing checked at 390px without horizontal overflow. See qa/services-responsive.json and qa/schedules-desktop.jpg.
- Provider action contracts use mocks. Real OAuth authorization and external execution require service accounts/client credentials and remain unverified.
- Previous production rollout verified the initial 8 D1 tables and stripped forged identity headers. Signed-in hosted save/run browser verification still requires account login.

## Remaining work and limits

Billing is deliberately deferred: no payment provider selected and no checkout, subscription or entitlement enforcement activated. Contact email delivery, public provider ingress/adapters, branching, teams, retention/deletion/backup controls, final company policies/brand/domain and commercial release checks remain pending.

The hourly dispatcher is best effort, handles at most five due jobs per tick and is restricted to the owner-private Site. Disable PRIVATE_SCHEDULER_ENABLED before expanding the audience. A public/shared deployment needs separate verified service authentication. Pausing does not cancel an action already in flight.

Runs: 25 steps, 64 KB input/output per step, 256 KB aggregate logs; provider requests time out after 10 seconds and reject redirects. No automatic retry of external writes. Postgres uses an approved PostgREST HTTPS gateway, not raw database TCP. Gmail creates drafts, without sending email. Drive handles small text only. HTTP Request requires an operator origin allowlist.

[Architecture/API](docs/BACKEND.md), [connector setup](docs/CONNECTORS.md), [scheduler operations](docs/SCHEDULER.md), [Record Register](RECORD_REGISTER.md).

Local databases, vault keys, environment secrets, reference archives and temporary packages are excluded from GitHub. Earlier browser-local blueprints require explicit import.

## Hosted connector/scheduler rollout

Published source `62968c4c97a91c4db1e087a2595526b3ff7fde14` successfully on 2026-11-28 20:26 PST with environment revision 1. Native D1 inspection confirmed all 13 tables. Service-only POST tick returned 200; GET status read the same persisted heartbeat `cd6e12a6-662c-42f6-895b-51b6598507cb`, completed 0, failed 0. Account /api/state still returned 401 to service-only access.

Hourly dispatcher `Automation_61a1d609e2348191b47e2cd634b60395` is saved and enabled in America/Los_Angeles; first scheduled run 2026-11-28 21:00:43 PST. An unattended run has not yet been observed. This task uses the Sites plugin schedule, checks owner-private audience each time, and never enables paused workflow schedules. See qa/services-verification.json. Provider credentials and live consent/execution remain pending; billing remains parked.

## Workflow delivery update — 2026-11-28

Local browser checks verified webhook create/enable/pause persistence and a real queued three-step workflow producing approved Ada only with stage ready. No console errors. Webhook and execution mobile layouts fit 390px. See qa/delivery-responsive.json and qa/queued-execution.jpg. Cancellation/retry/failure recovery are covered by automated API tests with mocked provider effects.

The existing hourly Sites dispatcher is reused, with no duplicate automation. Worker waitUntil accelerates accepted jobs; persisted recovery/retries may wait for its next hourly pulse. Retries have three safe-step attempts and 30/60-second eligible backoff; uncertain writes stop in needs_review. Cancellation cannot undo an in-flight provider action. Public internet webhook delivery remains blocked by the owner-private Site gate until approved ingress is configured. Billing remains parked.

[Queue/webhook API, semantics and operator guide](docs/WORKFLOW_DELIVERY.md). New migration adds queue_jobs, queue_attempts, webhook_endpoints and webhook_events. Hosted migration and service-boundary verification are recorded below.

## Hosted workflow delivery rollout

Published source `b47afbdf5dbd6edc4ad04f1512749c505adc8cba` successfully on 2026-11-28 at 21:39 PST with environment revision 1 and unchanged owner-private audience. Native database inspection confirmed all **17 tables**. Live scheduler tick/readback matched with completed 0 and failed 0; service-only account and webhook-management APIs returned 401. Missing receiver returned 404 and the new Webhooks page returned 200. See qa/delivery-verification.json.

The existing hourly Sites dispatcher remains enabled and now also drains persisted queue/retry work. No duplicate schedule was created. A live hosted signed-in enqueue/cancel journey and real third-party signed delivery were not performed; complete local/API tests are recorded above. No account identity was forged to bypass production access.
