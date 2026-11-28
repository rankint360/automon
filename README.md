# AutoMon

A focused automation-platform website and local blueprint workspace, using the downloaded n8n design reference. **Flow** is the configurable working brand.

**20 core launch routes + 12 generated integration details + 8 generated workflow details.**

- [Current status and production blockers](STATUS.md)
- [Record Register and page inventory](RECORD_REGISTER.md)
- [Owner-private hosted preview](https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/)

## Run locally

Requires Python 3.12+ for building/serving. Node.js is used only for the optional JavaScript syntax check. No package installation is required.

```sh
python build.py
python check.py
node --check src/app.js
python -m http.server 4180 --bind 127.0.0.1 --directory dist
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

## What works

Public pages, catalog search/filter/sort, local onboarding, blueprint editing/configuration/reordering, save/reload, duplication, recoverable archiving, JSON import/export, structural validation/history, connection planning labels and workspace backup export. The enquiry form downloads a draft instead of sending it.

## Production boundary

This is a **website and workspace UI preview**, not a running commercial automation service. Records are stored in browser localStorage. Account screens do not authenticate users. No third-party credentials are collected; no external workflow actions, payments or email submissions occur.

Production account storage, execution, connector authorization, billing, delivery services and reviewed company policies remain required. See [STATUS.md](STATUS.md) for completion conditions. Exported blueprints use `flow-blueprint-v1`, not the n8n workflow format.

The original downloaded archive, crawler database, runtime logs and credentials are not part of this repository. Downloaded fonts and icons retain their source attribution in [asset-provenance.json](asset-provenance.json); this repository does not assign them a new license.

## Change tracking

For every update, append an entry to [RECORD_REGISTER.md](RECORD_REGISTER.md) and refresh [STATUS.md](STATUS.md), including verification and limitations. Do not describe an implemented screen as an operational backend service.
