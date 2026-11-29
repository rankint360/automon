# AutoMon — project status

Updated: 2026-11-28 (America/Los_Angeles).

**Backend foundation deployed privately, with database provisioning and API access boundary verified. Commercial launch is not complete.**

Working brand: Flow. [GitHub](https://github.com/rankint360/automon). [Existing owner-private Site](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/).

## Implemented

| Area | Behavior | Evidence / boundary |
| --- | --- | --- |
| Authentication | Sites-managed ChatGPT sign-in/sign-out; APIs require trusted platform identity | Anonymous and cross-account access tests pass; production depends on Sites dispatch |
| Database | D1 binding DB; migration-owned account, workspace, blueprint, planning, validation and execution tables | Local SQL persistence and isolation tested; all 8 tables verified on hosted D1 |
| Saving | Atomic account-scoped snapshot writes with revision compare-and-swap | Stale saves return 409 without replacing rows |
| Execution | Real manual execution of Manual Input, Filter Items and Set Fields | API and local HTTP tests produce expected output |
| History | Persisted run input/output, status, step results and errors | Failure, ownership and idempotency tests pass |
| Protection | Same-origin writes, bounded JSON, record limits, unsafe-key rejection and rate limits | Included in backend tests |
| UI | Account hydration, database saves, managed sign-in links, Run dialog and execution results | Build/syntax checked; hosted sign-in gate and provider login screen verified; signed-in save/run browser test requires account login |

44 routes: 20 core, 15 tool details (12 planned external connectors plus 3 executable core tools), and 9 workflow details. The new filter-active-records template is runnable without external credentials.

## Verification

- `node --test --test-isolation=none tests/backend.test.mjs`: **15 passing tests**.
- Tests cover authentication rejection, origins, user isolation, stale writes, SQL persistence after reopening, transformations, saved runs/steps, idempotency, explicit unsupported-connector failures, invalid configuration, limits, reserved keys, archives, null input and rate limiting.
- Local HTTP smoke test authenticated with the explicit development simulation, rejected a forged identity header, saved/read a workflow and executed 3 steps. Output: approved Ada only, with stage ready.
- Local identity simulation is loopback-only and excluded from the production Worker.
- Previous browser evidence covers the initial 40-route frontend, 1,222 internal link references, 15 reused asset hashes and 8 mobile routes. This evidence is historical, not current backend browser coverage.
- Browser automation initially timed out, then recovered. The hosted gate and Continue with ChatGPT link reached the provider login screen. No logged-in hosted save/run browser test was completed because account login is required.

[Architecture/API](docs/BACKEND.md), [tests](tests/backend.test.mjs), [Record Register](RECORD_REGISTER.md).

## Remaining work

| Area | Remaining |
| --- | --- |
| Hosted account journey | Complete a signed-in hosted save/run browser test; deployment, 8 D1 tables, binding availability and anonymous API rejection are verified |
| External connectors | OAuth/API authorization, encrypted credential vault, token refresh and executors; current external steps fail explicitly |
| Orchestration | Schedules, webhooks, durable queues, branching, automatic retries, cancellation and monitoring |
| Teams | Membership, invitations and roles; current records belong to individual accounts |
| Billing/contact | Checkout, subscriptions, entitlements and email delivery; contact still downloads a draft |
| Data operations | Final retention/deletion/backup policies and associated user controls |
| Commercial release | Final brand, company policies, pricing, domain/audience and release checks |

## Limits

Manual runs: 25 steps, 64 KB input, 64 KB step output, 256 KB aggregate data and 10 new runs/account/minute. No code evaluation, arbitrary SQL or network execution. Idempotent retries return the existing result. Interrupted runs are marked failed when read after two minutes; there is no automatic recovery queue.

Workspace writes: 512 KB, 100 workflows, 200 structural validations, 100 connection planning labels and 60 writes/account/minute. Planning labels contain no credentials.

The bulk crawler remains stopped. Reference archives and local runtime data are excluded from GitHub. Earlier browser-local blueprints are not silently uploaded: import an export explicitly.

Append a Record Register entry and update this status for every change. Do not equate a screen with a completed external service.

## Hosted rollout evidence

Published on 2026-11-28 at 07:56 PST from source commit `42cc90a3af861aa424f3c396d82ef11eda0ffa2d`. Deployment succeeded without changing the owner-private audience. Native database inspection confirmed connections, execution_steps, executions, rate_limits, users, validations, workflows and workspaces.

A live service-access probe returned 200 from /api/me with storage d1 and user null, even when forwarded identity headers were supplied. The platform stripped those headers. /api/state returned 401 without a visitor identity. Service access does not impersonate a signed-in user.

See qa/backend-verification.json. GitHub delivery includes source, migrations, generated Worker/frontend, tests and updated records; runtime databases and credentials are excluded.
