# Working instructions

- Keep this repository focused on the launch website and reusable integration/workflow catalogs.
- For every change, append a dated entry to `RECORD_REGISTER.md` and update `STATUS.md` with the outcome, checks performed and remaining limitations.
- Maintain the distinction between browser-local preview behavior and production services. Do not claim authentication, billing, external authorization or execution is working until it is implemented and verified.
- Edit shared renderers and `content/catalog.json`; generate detail routes with `python build.py` rather than maintaining copied pages.
- Run checks appropriate to the change. Use `python check.py` for catalog/build changes and `node --check src/app.js` for JavaScript changes. Recheck affected browser interactions and responsive layouts when behavior or layout changes.
- Keep `dist/assets/` and `asset-provenance.json`; they allow a standalone rebuild without the reference archive.
- Do not commit credentials, environment secrets, browser-local user data, the reference archive, crawler databases, temporary archives or runtime logs.
- Preserve the Sites project identity in `.openai/hosting.json` when updating the existing private deployment. GitHub is the requested code-delivery repository; publication through Sites is a separate operation.
