# Taskento

A focused automation-platform website with authenticated database workspaces and a bounded workflow runner, using the downloaded n8n design reference. **Taskento** is the selected public brand.

**24 core launch routes + 15 generated tool details + 9 generated workflow details.**

- [Current status and production blockers](STATUS.md)
- [Record Register and page inventory](RECORD_REGISTER.md)
- [Independent hosting and taskento.com deployment](docs/SELF_HOSTING.md)
- [Owner-private hosted preview](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/)

## Run locally

Requires Python 3.12+ and Node.js 24.14+ for built-in SQLite. No package installation is required.

```sh
python build.py
python check.py
node --check src/app.js
node --test --test-isolation=none tests/backend.test.mjs tests/services.test.mjs tests/delivery.test.mjs tests/launch.test.mjs
node scripts/dev.mjs
```

Open `http://127.0.0.1:4180/`. Windows users can also run `Preview.ps1`.

The extracted `dist/assets/` files are committed, so rebuilding does not require the large reference archive or a new website crawl. Keep those files when cleaning generated output.

## Edit the platform

| Path | Purpose |
| --- | --- |
| `content/catalog.json` | Working brand, integration records and authored workflow blueprints |
| `src/app.js` | Shared page renderers, navigation and local workspace interactions |
| `src/styles.css` | Responsive design and downloaded font declarations |
| `src/index.html` | HTML shell |
| `build.py` | Static route generation and asset extraction/reuse |
| `check.py` | Catalog, route, internal-link and asset-integrity checks |
| `dist/` | Deployable static build, including the extracted assets |
| `asset-provenance.json` | Downloaded asset sources and hashes |
| `route-manifest.json` | All generated route paths |
| `qa/` | Recorded browser checks and screenshots |

Add catalog records and rebuild to generate detail routes from the reusable renderers. Update browser evidence after changing route coverage. Do not create a separate source page for each integration or workflow.

## Backend foundation

Managed ChatGPT authentication, account-scoped SQL storage, revision-checked atomic saves, and real manual execution for Manual Input, Filter Items and Set Fields. Run history includes input, output, step results and explicit failures. The new Filter active records template runs without external credentials.

Read [docs/BACKEND.md](docs/BACKEND.md) for API, trust boundary, migrations, limits and tests. The existing private preview uses Sites-managed D1/identity; local development uses separate SQLite and explicit identity simulation. The independent deployment target uses your Cloudflare account, D1, Access-verified identities and native Cron Triggers; it is prepared separately and has not been provisioned or cut over.

Encrypted credential storage, 11 connector adapters, OAuth/refresh and interval scheduling are implemented. See [connector setup](docs/CONNECTORS.md) and [scheduler operations](docs/SCHEDULER.md). Live provider authorization remains unverified. Billing is parked by user request; durable queueing, retries, cancellation and signed inbound webhook receivers are now implemented. See [workflow delivery](docs/WORKFLOW_DELIVERY.md) for recovery semantics and private-ingress limits. Shared teams and email delivery remain pending. This is not a commercially complete platform. Earlier local blueprints are not silently uploaded; import an export explicitly.

The reference archive and runtime data are excluded from GitHub. Downloaded fonts/icons retain source attribution in asset-provenance.json.

## Change tracking

For every update, append an entry to [RECORD_REGISTER.md](RECORD_REGISTER.md) and refresh [STATUS.md](STATUS.md), including verification and limitations. Do not describe an implemented screen as an operational backend service.

## Own hosting

Run `npm ci`, `npm test` and `npm run build:standalone` to build the independent target. Follow [SELF_HOSTING.md](docs/SELF_HOSTING.md) to configure your account, taskento.com, authentication, database, secrets, migration/rollback and live acceptance checks. `npm run check:hosting` deliberately rejects unfilled placeholders; `npm run deploy:hosting` is an explicit operator action. No billing configuration is activated.

## Launch controls

Conditional steps, workspace backup/restore, paginated run export, retention, workspace deletion/restart, account operations and persisted support conversations are implemented. See [launch scope and configuration](docs/LAUNCH.md). The public brand is Taskento, billing is parked and the Site remains owner-private. The recorded flow matrix distinguishes browser checks, isolated API tests and live-provider/hosted-login checks still pending.
