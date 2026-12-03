# Taskento — Record Register

Created: 2026-11-28. Dates and recorded event times use America/Los_Angeles.

This register records scope, page coverage, implementation changes, verification and delivery. Append new entries for future changes; correct earlier entries explicitly rather than silently rewriting project history.

## Update register

| Record | Date | Change / decision | Files or evidence | Result / limitation |

| --- | --- | --- | --- | --- |

| REG-001 | 2026-11-28 | Replaced full-public-site mirroring with a focused launch-site scope; stopped bulk downloading and audits | [Scope](STATUS.md#scope-decisions) | The reference archive is preserved locally and excluded from this repository |

| REG-002 | 2026-11-28 | Built a standalone, dependency-free static site using the downloaded visual reference | [HTML shell](src/index.html), [styles](src/styles.css) | Working brand is Flow; not a claim of exact full-site equivalence |

| REG-003 | 2026-11-28 | Extracted 3 fonts and 12 connector icons from the downloaded archive | [Asset provenance](asset-provenance.json), `dist/assets/` | Original bytes verified by SHA-256; no new bulk asset download |

| REG-004 | 2026-11-28 | Added reusable integration and workflow renderers driven by catalog records | [Catalog](content/catalog.json), [renderers](src/app.js), [build](build.py) | 12 integration details and 8 workflow details generated from shared layouts |

| REG-005 | 2026-11-28 | Completed 20 core launch routes | [Core page register](#core-launch-page-register), [route manifest](route-manifest.json) | Website and local workspace screens implemented; backend services remain unconnected |

| REG-006 | 2026-11-28 | Implemented search, filters, blueprint editing/configuration/order, local saving, duplicate, archive/restore and JSON import/export | [Application](src/app.js), [interaction evidence](qa/interaction-checks.json) | Local browser persistence only; no external account authorization or execution |

| REG-007 | 2026-11-28 | Added structural validation, result history, planning labels, workspace backup export and enquiry draft download | [Application](src/app.js), [guide](README.txt) | Validation is not execution; contact drafts are not sent |

| REG-008 | 2026-11-28 | Fixed mobile workspace horizontal overflow | [Styles](src/styles.css), [8 responsive checks](qa/responsive-checks.json) | All representative documents fit the 390 px test viewport |

| REG-009 | 2026-11-28 | Added a save/discard prompt for unsaved editor changes and corrected blueprint operation mappings | [Application](src/app.js), [catalog](content/catalog.json) | Tested save-before-navigation; blueprints remain untested against external APIs |

| REG-010 | 2026-11-28 | Checked all generated routes, internal links, asset hashes and primary interactions | [Checker](check.py), [route checks](qa/route-checks.json), [interaction checks](qa/interaction-checks.json) | 40 routes, 1,222 internal link references and 15 asset hashes passed recorded checks |

| REG-011 | 2026-11-28 05:57 PST | Published the owner-private preview through Sites | [Preview](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/); source commit `dcacab052a3b037c542f02233c634e2568454e82` | Publication succeeded; production services are still pending |

| REG-012 | 2026-11-28 | Created Record Register, STATUS.md, repository README and ongoing update instructions | [STATUS.md](STATUS.md), [README.md](README.md), [AGENTS.md](AGENTS.md) | Records distinguish page completion from commercial-launch readiness |

| REG-013 | 2026-11-28 | Prepared and delivered the relevant source/build files to rankint360/automon | [GitHub repository](https://github.com/rankint360/automon) | Includes extracted assets and verification records; excludes the reference database, credentials and temporary runtime files |

## Core launch page register

These **20 core routes** satisfy the focused 20–30 launch-page scope. The generated catalog details below are additional URLs using shared page types.

| ID | Route | Purpose | Current state |

| --- | --- | --- | --- |

| PAGE-01 | `/` | Homepage | Built |

| PAGE-02 | `/product/` | Product overview | Built |

| PAGE-03 | `/pricing/` | Plans and launch information | Built; no checkout |

| PAGE-04 | `/integrations/` | Searchable integration directory | Built |

| PAGE-05 | `/workflows/` | Searchable workflow blueprint directory | Built |

| PAGE-06 | `/docs/` | Getting-started guide | Built |

| PAGE-07 | `/contact/` | Enquiry form | Built; downloads draft only |

| PAGE-08 | `/privacy/` | Preview data disclosure | Built; production policy pending |

| PAGE-09 | `/terms/` | Preview terms | Built; production terms pending |

| PAGE-10 | `/login/` | Workspace entry screen | Built; no authentication |

| PAGE-11 | `/signup/` | Local workspace profile screen | Built; no account service |

| PAGE-12 | `/reset-password/` | Account access explanation | Built; no password service |

| PAGE-13 | `/onboarding/` | Workspace naming | Built; browser-local |

| PAGE-14 | `/app/` | Workspace overview | Built; browser-local |

| PAGE-15 | `/app/workflows/` | Saved blueprint list | Built; browser-local |

| PAGE-16 | `/app/editor/new/` | Create/edit blueprint | Built; existing blueprints selected with `?id=` |

| PAGE-17 | `/app/connections/` | Connection planning | Built; no credentials collected |

| PAGE-18 | `/app/executions/` | Validation list/result | Built; result selected with `?id=`; no execution engine |

| PAGE-19 | `/app/settings/` | Profile, workspace and backup | Built; browser-local |

| PAGE-20 | `/app/billing/` | Preview usage and plan | Built; no billing service |

## Generated catalog page register

Integration template: `/integrations/{id}/`. Records: Google Sheets, Slack, OpenAI, Gmail, Notion, Airtable, GitHub, Telegram, Postgres, HTTP Request, Google Drive and Webhook.

Workflow template: `/workflows/{id}/`. Records:

| ID | Blueprint |

| --- | --- |

| `qualify-incoming-leads` | Qualify incoming leads with AI |

| `daily-team-digest` | Turn spreadsheet updates into a team digest |

| `email-triage` | Give every incoming email a next step |

| `github-issue-alerts` | Keep your team in the loop on GitHub issues |

| `organize-project-files` | Organize project files in one place |

| `database-report` | Make database updates easier to understand |

| `support-intake` | Bring support requests into your team workspace |

| `api-to-spreadsheet` | Bring an API response into a spreadsheet |

All generated routes are enumerated in [route-manifest.json](route-manifest.json). Catalog actions are examples of planned connections, not verified production capabilities.

## Future update entry format

Append the next `REG-###` entry with date, change, affected files/routes, verification evidence and remaining limitations. Update the page register and route manifest when scope changes, and keep [STATUS.md](STATUS.md) synchronized.

## Backend foundation update — 2026-11-28

| Record | Change | Evidence / result | Remaining boundary |

| --- | --- | --- | --- |

| REG-014 | Added migration-owned SQL tables and managed D1 binding | drizzle/0000_backend.sql, hosting manifest | Hosted verification pending |

| REG-015 | Added managed sign-in/out and server-side account authorization | Anonymous, origin and account-isolation tests passed | Trusted Sites dispatch required; local auth is explicit simulation |

| REG-016 | Replaced browser-local records with atomic revision-checked saves | Stale writes cannot replace rows; SQL reopen test passed | Personal accounts; no shared team roles |

| REG-017 | Added bounded real execution, persisted run/step history and idempotency | Manual Input, Filter Items and Set Fields produce expected output | No external connector runtime, schedules or queues |

| REG-018 | Added runnable template, three core tool pages, Run dialog and execution history UI | 44 routes: 20 core + 15 tool details + 9 workflow details | Browser connection timed out; current UI not browser-verified |

| REG-019 | Added 15 backend tests and local HTTP save/run/read test | All passed; filtered output approved Ada only; forged local identity rejected | Local evidence is not hosted rollout proof |

| REG-020 | Documented backend API, trust boundary, limits and updated build/preview commands | docs/BACKEND.md, STATUS.md and README | Hosted rollout and GitHub delivery follow verification |

The earlier page register/browser evidence describe the initial frontend delivery. Current behavior and boundaries are in STATUS.md and docs/BACKEND.md.

| Record | Date | Rollout / delivery update | Result / limitation |

| --- | --- | --- | --- |

| REG-021 | 2026-11-28 07:56 PST | Published backend source 42cc90a3af861aa424f3c396d82ef11eda0ffa2d to existing owner-private Site | Deployment succeeded; native inspection confirmed all 8 D1 tables |

| REG-022 | 2026-11-28 | Probed live identity boundary and managed sign-in | /api/me returned user null and storage d1 with forwarded identity stripped; /api/state rejected service-only access with 401; browser reached ChatGPT login |

| REG-023 | 2026-11-28 | Updated records, architecture, contributor instructions and delivered backend to GitHub | 15 backend tests and local HTTP execution passed; signed-in hosted save/run browser verification still requires account login |

## Connector and scheduling update — 2026-11-28

| Record | Change | Verification / boundary |

| --- | --- | --- |

| REG-024 | Parked billing per user direction; updated billing screen | No provider selected or payment flow activated |

| REG-025 | Added account-bound encrypted credential vault and append-only migration | AES-GCM/AAD, tampering, metadata omission, revoke/isolation tests pass; production key stored only in secret environment |

| REG-026 | Added 11 external adapter types / 33 actions and protected OAuth/refresh flows | Mocked provider contracts pass; live provider credentials/consent still needed |

| REG-027 | Added owned schedules, leasing, deduplicated fires and private dispatcher heartbeat | Persistence, pause/revision, coalescing and scheduled core execution tests pass; cloud activation follows deployed verification |

| REG-028 | Added connections/node account/schedules UI and reusable route | 45 routes; 62 tests pass; fake-token save/reload/revoke and schedule enable/pause browser checks pass; 390px layouts have no overflow |

Historical entries above describe earlier delivery states. Current capability and limitations are in STATUS.md. The app/schedules route is the 21st core route. Updated operator guidance: docs/CONNECTORS.md and docs/SCHEDULER.md.

| REG-029 | 2026-11-28 | Published connector/scheduler source 62968c4c97a91c4db1e087a2595526b3ff7fde14 with environment revision 1 | Deployment succeeded; all 13 D1 tables verified; live tick/readback matched; service-only account access rejected with 401 |

| REG-030 | 2026-11-28 | Enabled hourly Sites dispatcher Automation_61a1d609e2348191b47e2cd634b60395 | First scheduled run 21:00:43 PST; unattended run not yet observed; at most five due jobs/tick; owner-private audience enforced by task |

| REG-031 | 2026-11-28 | Delivered relevant source, generated assets, migration, tests and evidence to GitHub | 62 tests pass; no credentials/local database included; live provider authorization and billing remain pending |

## Workflow delivery update — 2026-11-28

| Record | Change | Verification / boundary |

| --- | --- | --- |

| REG-032 | Added append-only migration and D1 jobs/attempts, immutable snapshots, atomic leases/checkpoints and fencing | Restart, concurrent delivery, stale-worker and crash-after-effect recovery tests pass |

| REG-033 | Added bounded read retries/backoff, failed-step resumption and cooperative cancellation | Exhaustion/manual retry and cancel-before/during-provider tests pass; uncertain writes enter needs_review without replay |

| REG-034 | Added signed webhook endpoints and atomic event enqueue | Encrypted one-time keys, ownership/expiry/body limits, concurrent deduplication and exact-byte replay conflict tests pass; Site audience remains private |

| REG-035 | Added Webhooks route and queue-aware execution UI | 46 routes (22 core + 15 tools + 9 workflows); local webhook pause persists and queued three-step output verified; no console errors; 390px layouts fit |

| REG-036 | Updated architecture, setup, limits and contributor instructions; billing parked | All 84 tests pass; live third-party delivery/authorization remains unverified; hosted rollout and GitHub delivery follow |

Historical entries above describe their delivery dates. Current capabilities and limits are in STATUS.md and docs/WORKFLOW_DELIVERY.md.

| REG-037 | 2026-11-28 21:39 PST | Published workflow delivery source b47afbdf5dbd6edc4ad04f1512749c505adc8cba | Deployment succeeded; all 17 D1 tables verified; tick heartbeat matched; account/management access rejected service-only caller |

| REG-038 | 2026-11-28 | Delivered all relevant code, migrations, generated build, tests and updated records to GitHub | 84 tests pass, local queued UI output verified; owner-private audience preserved and existing hourly dispatcher reused; public provider ingress/live external verification remain pending |

## Individual-account launch controls — 2026-11-28

| Record | Change | Evidence / boundary |

| --- | --- | --- |

| REG-039 | Added validated conditional step guards with skipped checkpoints | Both comparison branches, numeric/null/missing values, unsafe paths, exports and skipped external writes tested |

| REG-040 | Added secret-free backup/restore, paginated run export, retention, deletion and explicit restart | Atomic restore pauses triggers/clears references; pending-work and concurrent deletion protections pass; no real user workspace deleted |

| REG-041 | Added account Operations and data-control audit activity | Owner-scoped aggregates/failures and stale heartbeat tests pass; audit covers data controls, not all security events |

| REG-042 | Added persisted support/contact conversations and configured-operator inbox | Owned/admin authorization, replies, status/revision and idempotency tests pass; email transport/staffing/production operator IDs remain setup tasks |

| REG-043 | Exercised core browser flows and all generated routes in isolated local QA | 101 tests pass; 48 routes, 1392 internal links and four new 390px layouts checked; no console errors; failure/deletion flows use isolated API tests |

| REG-044 | Kept billing parked and public branding pending per user response | Flow remains configurable working label; audience remains private; live provider/ingress/company/recovery setup recorded in docs/LAUNCH.md |

Current scope is 48 routes: 24 core + 15 generated tools + 9 workflow details. Operations and Support are new core routes. Historical entries above retain their original delivery state; STATUS.md is current.

| REG-045 | 2026-11-28 22:21 PST | Published launch-control source 0668f17a66d5a9b85631578c32e30a600320d8e5 | Deployment succeeded; all 21 D1 tables and service-only API rejection verified; published frontend hash matches tested build |

| REG-046 | 2026-11-28 | Verified signed-in hosted save/reload, queue, three-step core output and Operations | QA workflow archived afterwards; no external actions or real-user data deletion; fresh identity-provider recovery and remaining live-provider journeys still pending |

| REG-047 | 2026-11-28 | Delivered relevant source, generated build, migrations, tests and synchronized records to GitHub | 101 tests, 48 browser routes and 1392 links passed; no runtime database or credentials included; branding and billing remain pending/parked |

## REG-048 — 2026-12-02 — Taskento identity applied

Selected public brand Taskento applied to shared website/application renderers and 48 generated routes. Added original PNG logos, social artwork, favicons, Apple/app icons, manifest and design tokens. Added PNG/manifest MIME handling to local and deployed servers. Retained flow-blueprint-v1 and X-Flow headers for compatibility. Billing parked; Site audience unchanged.

Validation: build.py/check.py and node --check passed; 101/101 automated tests passed; local desktop/mobile browser samples confirmed Taskento rendering and no document overflow. Prior full-route link evidence remains historical for interactions; fresh branding samples are documented in STATUS.md. Live provider tests and domain setup are not claimed.



## REG-049 — 2026-12-02 — Prior branding delivery reference

The Taskento branding was delivered to GitHub (6b75454d1374685ee87a4a8102421d71677b916d) and the existing owner-private Site. This entry preserves the prior delivery reference while reconciling the local register.


## REG-050 — 2026-12-02 — Independent Taskento hosting preparation

Added worker/standalone.mjs, pinned jose/Wrangler dependencies, independent asset build, preflight, own-account D1/domain/cron template, GitHub verification workflow and docs/SELF_HOSTING.md. JWT signature/issuer/audience/time/human-identity checks and stripped caller identity headers replace Sites trust at the new ingress. Native cron replaces HTTP/Sites scheduling; HTTP scheduler ingress stays closed. Webhook enablement is explicit. Existing schema and wire formats are reused; billing stays parked.

Verification: 109/109 tests passed; standalone 48-route branding/canonical/login/file-exclusion checks passed; catalog/reused-asset integrity passed. Sandbox-safe module bundle passed. Standard local Wrangler dry-run blocked by native ancestor-directory permissions; Linux CI dry-run configured. Own hosting, Access/DNS/secrets, account migration, live provider/recovery and production cutover are not claimed. Existing private Site unchanged.


## REG-051 — 2026-12-02 — Independent deployment package verified and delivered

Pushed implementation to rankint360/automon main as 24295a56956dc69c993017e462a8cba5c7a4ee7a. GitHub Linux CI run 47027904615 completed successfully: clean dependency install, 109 tests, standalone 48-route build, catalog/assets and syntax checks, standard Wrangler dry-run. This resolves REG-050's Windows-only packaging limit. Run: https://github.com/rankint360/automon/actions/runs/47027904615. Deployment inputs and live acceptance remain pending per docs/SELF_HOSTING.md; billing parked and existing private Site unchanged.
