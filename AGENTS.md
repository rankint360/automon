# Working instructions

- Maintain the launch website, reusable catalogs, authenticated account workspace and bounded workflow services.
- For every change, append a dated entry to `RECORD_REGISTER.md` and update `STATUS.md` with the outcome, checks performed and remaining limitations.
- Maintain the distinction between browser-local preview behavior and production services. Do not claim authentication, billing, external authorization or execution is working until it is implemented and verified.
- Edit shared renderers and `content/catalog.json`; generate detail routes with `python build.py` rather than maintaining copied pages.
- Run checks appropriate to the change. Use `python check.py` for catalog/build changes and `node --check src/app.js` for JavaScript changes. Recheck affected browser interactions and responsive layouts when behavior or layout changes.
- Keep `dist/assets/` and `asset-provenance.json`; they allow a standalone rebuild without the reference archive.
- Do not commit credentials, environment secrets, browser-local user data, the reference archive, crawler databases, temporary archives or runtime logs.
- Preserve the Sites project identity in `.openai/hosting.json` when updating the existing private deployment. GitHub is the requested code-delivery repository; publication through Sites is a separate operation.

- Sites production identity is trusted only behind Sites dispatch. Independent hosting must use worker/standalone.mjs with verified Cloudflare Access JWTs and stripped caller identity headers. Never expose worker/runtime.mjs directly or bundle the loopback identity simulator.
- Use append-only schema migrations after application. Never create/alter migration-owned schema during request handling.
- Backend changes require appropriate authorization, isolation, persistence and execution regression checks. Run `node --test --test-isolation=none tests/backend.test.mjs` for runtime/storage changes.
- Keep runtime `.local/` databases, session state and service credentials out of Git and generated assets.

- Before expanding the Sites audience, disable PRIVATE_SCHEDULER_ENABLED and replace the private shared writer with verified service authentication. Preserve existing vault key versions.
- Run both backend.test.mjs and services.test.mjs for vault, adapter or scheduling changes. Billing remains parked until the user resumes it.

- Run tests/delivery.test.mjs with the backend and service suites for queue/webhook/recovery changes. Preserve immutable queued snapshots, fenced checkpoints and review-required outcomes after uncertain external writes. Never claim exactly-once provider effects.
- Keep internet webhook reachability distinct from receiver implementation: preserve the owner-private Site gate and never share its service bearer with third-party providers.

- Run tests/launch.test.mjs for conditional execution, restore, account lifecycle, retention, support or operations changes. Treat deletion receipts as authorization gates; do not silently recreate deleted workspace data.
- The selected public name is Taskento. Use the shared Taskento assets and tokens; preserve existing wire formats and storage keys. Individual-account launch excludes shared teams; never claim live OAuth, customer ingress, staffed support, infrastructure backup recovery or commercial policies are finalized without evidence.

- Independent hosting uses wrangler.example.jsonc copied to ignored wrangler.jsonc, a new owned D1 database and native scheduled events. Run npm test, npm run build:standalone, and the hosting preflight before deployment. Keep public HTTP scheduler ingress closed. Do not publish to Sites for independent-hosting-only preparation. Do not infer domain ownership, account migration or live Access verification from local tests.
