# Connector setup and boundaries

Eleven adapter types implement 33 catalog actions. Contract tests use mock responses; real provider authorization/execution must be checked with your own service accounts. Billing is parked and unrelated to connector credentials.

## Credentials

Use app/connections to save a provider token, or authorize Google Sheets/Gmail/Drive, GitHub or Slack when OAuth is configured. A saved token is not proof of provider validation. Pick the saved account in each workflow node. Exports contain credentialId references, never secret payloads; those references belong to the signed-in owner.

Production secret VAULT_KEY_V1 is configured through Sites environment storage. AES-GCM uses a fresh nonce and owner/id/provider authenticated data. Never replace a key in place: retain old VAULT_KEY_V<n> values, add a new version and set VAULT_KEY_VERSION for new writes. Existing rows retain their version. Keys and local .local/vault.key must never enter GitHub.

GET /api/credentials returns metadata only. POST creates a credential with provider, label and secret; DELETE /api/credentials/:id revokes it (see runtime for exact routes). Revocation clears ciphertext. Maximum 100 active credentials/account. Browser mutation protections also apply.

## Operator configuration

Configure secrets in Sites environment tools, then publish the revision. No .env file is bundled.

- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for google-sheets, gmail and google-drive.
- GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET for github.
- SLACK_CLIENT_ID and SLACK_CLIENT_SECRET for slack.
- Register each exact redirect: https://flow-platform-launch-jv.mah-malik-0485.chatgpt.site/api/oauth/PROVIDER/callback, replacing PROVIDER with its catalog id.
- HTTP_ALLOWED_ORIGINS: comma-separated exact HTTPS origins. Default empty rejects all custom HTTP destinations.
- POSTGREST_ALLOWED_ORIGINS: approved exact HTTPS origins for PostgREST gateways. Standard project.supabase.co origins are recognized.

OAuth state is random, hashed in storage, owner-bound, expires after ten minutes and is consumed once. Google uses PKCE. Google/Slack refresh is serialized and newly returned tokens are encrypted. Provider consent/setup and live refresh remain unverified without client keys.

## Supported actions

| Adapter | Actions / constraints |
| --- | --- |
| Google Sheets | Read, append and update values |
| Slack | Send message, list conversations, read history |
| OpenAI | Responses API; model required, store false; normalized text/usage/model |
| Gmail | Read message, create draft, add label; no email-send operation |
| Notion | Read/create page and update properties |
| Airtable | Read/create/update records |
| GitHub | Read/create issue and list pull requests |
| Telegram | Send message, send HTTPS document URL and non-long-poll updates |
| Postgres | Select/insert/update via PostgREST HTTPS gateway; updates require equality filters |
| HTTP Request | GET/POST to operator-approved HTTPS origins only; restricted headers |
| Google Drive | Find files, upload/download small text; no binary storage |

The catalog includes example node parameters. Safe $path mappings read own properties from previous output; no code is evaluated. Token secret uses access_token; PostgREST also needs base_url. Fixed provider adapters reject unexpected origins. Arbitrary SQL and private/local URLs are rejected. Redirects are rejected, requests time out after ten seconds, responses cap at 64 KB, and external writes are not automatically retried. Provider error bodies/URLs are omitted. Known token strings are redacted from stored outputs.

Signed inbound receiver and durable execution are implemented; see WORKFLOW_DELIVERY.md. The private Site gate still requires approved ingress for internet providers. Do not describe a scheduled poll as a webhook. No third-party accounts or real credentials were created for testing.

