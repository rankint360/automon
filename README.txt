FLOW — LAUNCH WEBSITE AND WORKSPACE PREVIEW

Run Preview.ps1, then open http://127.0.0.1:4180/
Rebuild with: python build.py

The build creates 40 routes from shared screen templates and catalog records.
Edit content/catalog.json to change the working brand name, integrations and
workflow blueprints. The twelve integration detail pages and eight workflow
detail pages are generated; there is no bulk download or integration-pair crawl.

Downloaded n8n fonts and twelve connector icons were extracted from the existing
archive without further network downloads. asset-provenance.json records their
source URLs and hashes. Keep dist/assets to rebuild without the reference archive.
Workflow blueprints and page copy in this focused site are newly authored.

WHAT WORKS
- Responsive public marketing pages, integration and workflow catalogs
- Search, category filters and sorting
- Data-driven integration and workflow detail pages
- Local workspace onboarding and settings
- Blueprint creation, editing, configuration and step ordering
- Saving, duplication, recoverable archiving and restoration
- JSON import/export and local validation with result history
- Connection planning labels and workspace backup export
- Contact enquiry draft downloads

PRODUCTION LIMITS
This is a website and workspace UI preview, not a deployed automation engine.
Work is stored in this browser's localStorage. Account screens do not authenticate
users or collect passwords. No third-party accounts are authorized and no
credentials are stored. Blueprint validation makes no external calls.
No email is sent and no payment is accepted. Production execution, secure account
services, connector authorization, team sharing, email and billing must be wired
to real services before commercial launch. Legal pages describe the preview and
must be replaced with reviewed company policies for production.

JSON exports use the flow-blueprint-v1 format. They are design records, not n8n
workflow exports. The public catalogs describe planned connectors and editable
blueprints, rather than claiming that external actions are already available.
