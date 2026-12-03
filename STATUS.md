# Taskento — project status

Updated: 2026-12-02 (America/Los_Angeles).

**Individual-account launch controls are implemented and tested. Deployed privately with hosted storage, access boundaries and a signed-in core workflow verified. Billing is parked; the public brand is Taskento.**

[GitHub](https://github.com/rankint360/automon) · [Owner-private Site](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/) · [Record Register](RECORD_REGISTER.md)

## Implemented

| Area | Behavior / boundary |

| --- | --- |

| Identity/storage | Managed ChatGPT sign-in/out, owner-scoped D1 records and revision-checked atomic workspace saves |

| Workflows | Editor, templates, duplicate/archive/restore, structural validation and JSON import/export |

| Conditions | Optional validated per-step conditions; false branches persist skipped checkpoints without provider calls |

| Connectors | Eleven adapter types, encrypted credential vault, OAuth/refresh and revocation; real provider setup still needed |

| Execution | Durable D1 jobs, immutable snapshots, fenced step checkpoints, safe read retries/backoff, cancellation and uncertain-write review |

| Triggers | Whole-hour schedules and signed/deduplicated webhook receivers; owner-private ingress retained |

| Data controls | Secret-free workspace backup/restore, paginated payload history export, 7–365 day terminal retention and explicit deletion/restart |

| Restore safety | Replaces editable records, pauses triggers and clears credential references atomically; pending/running work prevents restore |

| Operations | Account execution/queue totals, recent failures, dispatcher heartbeat and limited data-control audit activity |

| Support/contact | Persisted conversations, replies, open/close and configured operator inbox; no email notifications |

| Website | 48 reusable routes: 24 core + 15 tool details + 9 workflow details |

## Verification

- **101 tests pass:** previous 84 checks plus 17 launch-control tests. Identity/storage, provider contracts, OAuth, schedules, signatures, queues, recovery, retries, cancellation, conditions, data controls and support permissions are covered.

- Provider calls are mocked. No real third-party account writes or deletion of a real user's workspace occurred.

- Browser QA used isolated ignored .local/launch-qa.sqlite3 with explicit local identity simulation. Sign-in/onboarding, templates, conditions, validation, queued output, duplicate/archive/restore, blueprint import/export, credentials/revoke, schedules, webhooks, support/contact, backup/restore, profile/retention and sign-out passed.

- All **48 routes** were browser-checked: main content present, no observed broken images or horizontal overflow. **1,392 internal links** and 15 reused asset hashes passed checks. Current evidence: qa/route-checks.json.

- Operations, Support, Settings and Contact fit a 390px viewport. Browser console error list was empty. See qa/launch-responsive.json and qa/launch-operations.jpg.

- Deletion/restart, concurrency, provider failures, cancellation and retries use isolated API tests; they were not exercised against a real hosted user's data.

- Build, generated Worker and frontend syntax checks passed. Hosted migration/service-boundary verification passed, with 21 tables confirmed.

[Flow verification matrix](qa/launch-flow-matrix.json) · [Launch/API/operator guide](docs/LAUNCH.md) · [Workflow delivery](docs/WORKFLOW_DELIVERY.md)

## Public launch decisions and configuration

The public name must be chosen first; Flow is a configurable working label. Company identity/contact and final policies were not supplied. The Site remains owner-private, with no public release or domain/audience change.

Live provider credentials/OAuth consent, approved public webhook ingress/provider adapters, production support operator IDs/staffing, and a managed database backup/recovery policy and drill remain deployment tasks. A hosted signed-in save/reload/queued-run/operations journey passed using the existing browser session. Fresh identity-provider login/recovery, remaining hosted journeys and live external deliveries are not fully verified. The existing hourly Sites dispatcher is reused; a fresh unattended run must be observed operationally. Shared teams/invitations are outside this individual-account launch scope. Do not advertise the platform as commercially launch-ready until applicable setup is complete.

Billing is deliberately parked: no provider selected and no checkout, subscriptions or entitlements activated.

## Important behavior and limits

Runs have 25 steps, 64 KB input/output per step and a 256 KB aggregate budget. The queue has 100 pending jobs/account, 180-second leases and three attempts per retry-safe step. Eligible backoff is 30/60 seconds, but hourly best-effort recovery can delay execution. External writes do not auto-retry; uncertain outcomes stop for review. Cancellation cannot undo started provider effects.

Default terminal-run retention is 30 days (configurable 7–365). Active and needs_review runs are preserved. Cleanup rotates through five accounts/tick and up to 50 runs/account. Retained webhook deduplication records expire with related history. Activity records cover data-control actions for 90 days. Workspace deletion retains a minimal receipt and does not delete the ChatGPT identity account. Workspace export is not an infrastructure disaster-recovery backup.

Support is limited to 50 conversations/account and 50 messages/conversation; operator access uses configured trusted Site identities. Email is not sent. Public/shared ingress requires replacing or disabling PRIVATE_SCHEDULER_ENABLED before any audience expansion. Never distribute the platform service bearer to providers.

Local databases, vault keys, credentials, reference archives and temporary packages are excluded from GitHub. Preserve old vault-key versions. Append the Record Register and update this status for each change.

## Hosted launch-control rollout

Published source 0668f17a66d5a9b85631578c32e30a600320d8e5 successfully on 2026-11-28 at 22:21 PST, environment revision 1, preserving the owner-private audience and existing hourly dispatcher. All 21 D1 tables were confirmed. The live tick heartbeat matched, new account/support/operations APIs rejected service-only requests with 401, and the published app.js SHA-256 matched the tested build.

An existing signed-in hosted session created a clearly named core-only QA workflow, saved/reloaded it, and completed a persisted three-step queued execution. Output contained approved Ada only and stage ready. Operations showed the succeeded run and current heartbeat. The QA workflow was archived afterwards; no real user records were deleted. See qa/launch-verification.json and qa/hosted-launch-run.jpg.

## Taskento branding — 2026-12-02

Applied the selected Taskento identity through the shared shell and all 48 generated routes: website, authentication, workspace, editor, catalog/detail templates, favicon, Apple/app icons, manifest and social metadata. Shared violet/ink/ivory/lavender tokens, control radii, typography, keyboard focus and reduced motion are applied. See docs/BRANDING.md. Billing remains parked. Existing exports, webhook headers, database identifiers and private audience are preserved.

Validation: Python build/check passed (48 routes, 15 integrations, 9 templates, 15 reused asset hashes); frontend syntax and Worker build passed; all 101 backend/services/delivery/launch tests passed. Local browser checked public/authenticated branding with simulated identity; sampled desktop catalog/workspace/editor/billing pages and 390px home/catalog/settings/billing/editor layouts have no document overflow. This does not re-verify live providers or hosted login recovery. Domain registration/DNS remain pending.



## Independent hosting preparation — 2026-12-02

Prepared an independent Cloudflare-account deployment for taskento.com: standalone Worker entry, Access JWT verification with caller identity-header stripping, owned D1 binding/migrations, Worker Static Assets, native per-minute cron for durable queues/schedules/cleanup, domain/TLS configuration template, configuration preflight and cutover/backup/rollback runbook. No Sites dispatch, ChatGPT login or Sites scheduler is required by this target. Billing remains parked.

Checks: 109 automated tests passed, including 8 independent ingress/JWT/storage/CSRF/cron/account-isolation tests; standalone build and 48-route identity/canonical/exclusion checks passed. Existing catalog and reused-asset checks passed. Native esbuild bundling is blocked by the Windows sandbox's ancestor-directory access; a sandbox-safe module bundle passes, while the standard Wrangler dry-run remains unverified locally. GitHub CI is configured to run the standard Linux dry-run without deploying.

Not deployed to own hosting: taskento.com ownership/DNS, Cloudflare account/D1, Access application/policies/login method, runtime vault/provider secrets and live acceptance remain operator setup. Existing Sites deployment/audience is unchanged. Schedules and external webhooks default disabled. Old Sites account IDs/history/credentials are not automatically migrated. Access is an owner-allowlisted managed gateway, not a completed consumer signup service. Full historical migration, live provider flows, hosted recovery and disaster-recovery rehearsal remain unverified. See docs/SELF_HOSTING.md.


Independent-hosting CI verification completed successfully: GitHub run https://github.com/rankint360/automon/actions/runs/47027904615 on source 24295a56956dc69c993017e462a8cba5c7a4ee7a passed npm ci, all 109 tests, standalone build, 48-route checks, catalog checks, frontend syntax and the standard Wrangler dry-run on Linux. This resolves the packaging verification gap from the local Windows sandbox. No own-account deployment or DNS cutover occurred.
