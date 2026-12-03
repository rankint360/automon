# Deploy Taskento independently

This is a prepared deployment target, not a completed domain cutover. It runs in your own Cloudflare account using Workers, Static Assets, D1, Cron Triggers and Access. No ChatGPT account, Sites dispatch, Sites source repository, Sites scheduler or Sites runtime secret is needed by this target. Other VPS/container hosts would need an additional database/ingress adapter; this release does not claim arbitrary-host portability. Billing stays parked.

## Deployment inputs

You need control of taskento.com and its Cloudflare DNS zone, a Cloudflare account with Workers/D1/Access, and an Access login method (email one-time PIN or your chosen identity provider). No account, DNS, domain purchase, cloud resource or paid plan has been created here. Choose the plan and operators yourself. Start with an owner email allowlist; opening customer enrollment is a later access-policy decision.

Prerequisites: Node 24.14+, npm and Python 3.12+. From the repository root:

```sh
npm ci
cp wrangler.example.jsonc wrangler.jsonc
npx wrangler login
npx wrangler d1 create taskento-production
```

On PowerShell use `Copy-Item wrangler.example.jsonc wrangler.jsonc`. Set the returned database UUID in wrangler.jsonc. That local file is ignored. Never paste API tokens, vault keys, database exports or login tokens into Git. Keep package-lock.json committed; dependencies are pinned.

## Independent authentication

Create **one** self-hosted Cloudflare Access application with the same Application Audience (AUD) across these protected taskento.com paths:

- `/auth/login` (the login entry; Access performs the identity-provider redirect before the Worker).
- `/app` and `/app/*` (authenticated UI).
- `/api` and `/api/*` (authenticated APIs).
- `/onboarding` and `/onboarding/*` (account setup).

The landing pages, integrations, workflows, docs, pricing and login/signup pages can stay public. Protect the listed paths with an explicit owner email allowlist initially; do not use a Bypass policy for them. Configure API unauthenticated responses as HTTP 401 where supported, so expired fetch sessions do not return an HTML login page. All protected entries must share the same AUD. Test that Access injects Cf-Access-Jwt-Assertion on API calls. If your UI exposes one hostname/path per entry, add those entries to the same application rather than making unrelated applications with different audiences.

Set ACCESS_ISSUER to `https://YOUR-TEAM.cloudflareaccess.com` and ACCESS_AUD to that application's actual AUD in wrangler.jsonc. The Worker uses jose to verify RS256 signatures against the issuer's rotating JWKS, issuer, audience, expiry, nbf, issued-at and human app-token claims. It strips caller-supplied Sites identity headers before internally forwarding verified identity. Account IDs are SHA-256 of issuer + subject, prefixed access_; emails are not account keys. Missing configuration, invalid tokens and direct alternate-host requests fail closed. workers.dev and version preview URLs are disabled. The HTTP shared scheduler route always returns 404.

`/auth/login` returns to a same-origin destination after Access authentication. `/auth/logout` redirects to the host's `/cdn-cgi/access/logout`; configure the Access session duration and revocation policy. Recovery and MFA belong to your selected identity provider. There is no Taskento password database or ChatGPT login dependency in the standalone frontend. Access is a managed hosting identity gateway, not a completed consumer-account/signup product. Real login/logout/recovery must be verified in your account before release.

Official reference: [Access JWT validation](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).

## Database, secrets and provider callbacks

```sh
npx wrangler d1 migrations apply DB --remote --config wrangler.jsonc
npx wrangler secret put VAULT_KEY_V1 --config wrangler.jsonc
```

Generate VAULT_KEY_V1 as a cryptographically random 32-byte base64 value, save it in your password/secrets manager, and provide it through the interactive command. Preserve every key version needed by encrypted rows. Existing connector configuration is described in CONNECTORS.md; configure only providers you actually use, their client secrets using Wrangler secrets, their allowed origins and redirect URLs on https://taskento.com. Keep SUPPORT_ADMIN_IDS empty until you identify your own verified access_ user ID and deliberately assign an operator. Do not use the old Sites IDs, email address or local_builder. No payment provider, checkout, subscription or billing secret is required.

Use a new database. Existing Sites users have different subject IDs; copying old owner IDs does not migrate their accounts. For launch, export the old owned workspace via its authenticated account export and explicitly import it into the newly authenticated workspace. Credential values and execution/support history are not in that export. Recreate provider credentials, reconnect nodes and re-enable triggers only after validation. Preserve the old private Site for rollback. A full historical database migration with verified ID remapping and key transfer is not implemented. Never copy the local QA database or simulator session cookies to production.

## Build, preflight and publish

```sh
npm test
npm run build:standalone
python check.py
npm run check:hosting
npx wrangler deploy --dry-run --config wrangler.jsonc --outdir .local/deploy-dry-run
npm run deploy:hosting
```

The standalone build generates 48 pages into standalone/public, replaces the legacy login copy/routes, adds taskento.com canonical metadata and excludes .openai manifests, server bundles, local state and simulator code. Existing Sites dist output remains available separately. wrangler.jsonc points directly at worker/standalone.mjs; it never deploys the Sites embedded Worker. The preflight intentionally fails with placeholder database/Access values. Secrets, account permissions and live policies are verified operationally, not inferred by this local check.

The configured Custom Domain attaches taskento.com in your own account and provisions its TLS certificate. First ensure the zone is active, the registrar nameservers are correct and any conflicting DNS records are reviewed. The config does not attach www.taskento.com: configure an explicit HTTPS www-to-apex redirect separately if wanted. Inspect existing MX/TXT records before any nameserver change. Do not point the domain to ChatGPT Sites.

Official references: [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) and [Static Assets binding](https://developers.cloudflare.com/workers/static-assets/binding/).

## Schedules, recovery and webhook rollout

Cron runs every minute but SCHEDULER_ENABLED defaults false. After signed-in workflows, credentials and database are verified, set it true and redeploy. The native scheduled handler dispatches at most five due schedules, drains durable jobs/retries and performs bounded retention cleanup; existing schedules remain whole-hour intervals. No browser, public scheduler token or Sites task is required. PRIVATE_SCHEDULER_ENABLED stays false in config: only the trusted native handler enables the internal dispatcher. HTTP ingress remains blocked regardless of this flag. Observe actual idle-browser executions and the operations heartbeat before relying on unattended service; capacity is bounded and not a throughput/SLA guarantee.

PUBLIC_WEBHOOKS_ENABLED defaults false. For first live webhook testing, configure a more-specific Access Bypass application only for `/api/hooks/*` (never all `/api/*`), then explicitly enable the flag. Existing HMAC signature, timestamp, unique-event and payload protections still apply in the receiver. Keep actual provider-specific signature adapters/setup within the documented connector limits. Validate bad signatures, replay/deduplication, retry and cancellation against disposable workflows before accepting customer traffic. Signed webhook secrets must never be replaced by an Access service bearer.

Backups: record a D1 Time Travel bookmark before migrations/cutover and export a protected database backup to storage outside this public repository. Store vault-key versions separately. Perform a restore rehearsal in an isolated database before claiming recovery works. See [D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/). Restoration can overwrite data; record the target, stop writes/triggers and verify row counts/account ownership before resuming.

## Go-live acceptance and rollback

Verify TLS and canonical host, anonymous rejection and forged headers, actual Access login/logout/recovery, two-account isolation, workflow save/reload/import/export/run, connections, schedule heartbeat/idle-browser run, queue retries/cancellation, support permissions, retention and restore. Verify public pages at desktop/mobile widths, all asset MIME types and no Sites sign-in links. Billing stays parked. Company identity, support contact/staffing and final policies remain required before a commercial release.

Keep SCHEDULER_ENABLED and PUBLIC_WEBHOOKS_ENABLED false until their live checks pass. Roll back code with Cloudflare deployment versions; avoid blindly reverting schema migrations. If cutover fails, stop new triggers/writes, restore the previous deployment/DNS under operator control and preserve failed-run records. The existing private Site has not been changed or removed by this preparation.
