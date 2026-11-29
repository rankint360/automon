# AutoMon — Record Register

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
