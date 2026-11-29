# Durable workflow delivery

Billing remains parked. This implementation uses persisted D1 queue jobs, not an in-memory queue or Cloudflare Queues binding. No external infrastructure account is required for local tests.

## Queue contract

POST /api/workflows/:id/enqueue with an Idempotency-Key and {input} stores an immutable workflow snapshot, execution and queue job transactionally, returning 202 plus id. The UI uses this route. Duplicate owner/key/input returns the same execution; conflicting reuse returns 409. Only active, owned, nonempty workflows can enqueue. Changes or archives after enqueue do not alter the accepted snapshot. Credential references are resolved at execution time, so revocation still takes effect.

Worker waitUntil accelerates accepted jobs; it is not the durability mechanism. Jobs remain in D1 after process loss. The existing owner-private hourly Sites dispatcher also drains queued jobs, expired leases and eligible retries. Local development pulses every 15 seconds. These are bounded best-effort workers: no claim of exact timing or continuously running infrastructure. Recovery/retry may wait until the next hourly pulse if no request accelerates it.

There are at most 100 pending jobs per account. Worker claims use an atomic 180-second lease and unique fencing token. Each delivery selects at most five jobs and stops selecting more after 20 seconds; each job yields between steps after its own 20-second budget. Requests to providers retain their ten-second timeout. Existing per-run data/step limits apply.

Every successful step atomically commits its result and next-step checkpoint. Later deliveries resume at that checkpoint. Token guards prevent stale workers from publishing results. Attempt records distinguish running, yielded, interrupted, retry_wait and terminal outcomes. Terminal job and execution state commit atomically. This provides recovery and duplicate suppression; it does not provide exactly-once external side effects.

The older POST /api/workflows/:id/run synchronous route remains for compatibility. It does not use the queue; new callers should use enqueue. Legacy stale-run inspection never overwrites queue-owned execution state.

## Retry and cancellation rules

- Safe reads and core data operations retry transient network failures, provider HTTP 429/5xx and refresh contention. Each step gets three attempts, with eligible times 30 then 60 seconds after failure; dispatcher cadence can make actual delays longer.
- Configuration errors and permanent provider errors fail immediately. Manual retry of a failed queued execution resumes its immutable snapshot at the failed step, preserving completed steps. This does not load edited workflow parameters.
- External writes are never automatically retried. Network/5xx uncertainty, oversized post-write results or an expired lease during a write produce needs_review. The retry endpoint refuses that state. Reconcile the provider outcome before intentionally creating a new execution, which can repeat earlier effects.
- POST /api/runs/:id/cancel cancels queued/retry_wait work immediately, or records a cooperative cancellation request for running work. Checks before and after steps prevent later steps. An already started request may finish, and completed effects cannot be rolled back. Cancelling is not a provider transaction rollback or an instantaneous HTTP abort.
- POST /api/runs/:id/retry accepts only an owned failed queue job; cancelled/succeeded/needs_review jobs cannot be resumed by this endpoint.

GET /api/runs/:id/queue returns owned delivery state and latest 50 attempts. POST /api/queue/process processes only the signed-in owner's due work. All management writes require the existing same-origin header protections and rate limits.

## Inbound webhook contract

GET/POST /api/webhooks manages owned endpoints. Creation requires a workflow and label, returns a random signing key once and starts paused. The secret is AES-GCM encrypted using the existing versioned vault key with owner/endpoint/provider binding. Listing returns metadata only. PATCH /api/webhooks/:id requires enabled and revision. Pause revokes delivery access; create a replacement endpoint when a key needs replacement. There are at most 50 endpoints per account.

POST /api/hooks/:id receives a UTF-8 JSON object of at most 64 KB. It requires:

| Header | Meaning |
| --- | --- |
| X-Flow-Timestamp | Unix seconds, within five minutes of server time |
| X-Flow-Event-Id | Stable unique delivery ID: 1–100 ASCII letters, digits, underscore or hyphen |
| X-Flow-Signature | sha256= plus lowercase hexadecimal HMAC-SHA256 digest |

Sign the exact UTF-8 bytes of timestamp + "." + event ID + "." + raw JSON body, using the textual signing key as the HMAC key. Signature verification uses WebCrypto. Do not normalize or reserialize JSON between signing and sending. Never put the key in a URL.

The endpoint requires its own signature, not visitor identity or CSRF headers. Endpoint ownership selects the workflow account; caller-supplied identity cannot choose another owner. Events and accepted execution/queue records commit together. Redeliver with the same event ID and identical body bytes (with a fresh timestamp/signature when needed) to obtain the same execution ID. Changed content with an existing ID returns 409. Accepted/repeated events return 202; this confirms durable acceptance, not completion. An authenticated owner is limited to 60 new deliveries/minute across endpoints. Disabled/missing endpoints return 404.

This is a generic signed receiver. Providers with a different native signature format need a verified adapter/relay; none were configured in this task.

## Hosting boundary

The existing Site remains owner-private. Internet providers cannot directly reach a private receiver without approved ingress. Do not distribute the Sites service bearer to external providers or change the audience to bypass the gate. A controlled service-access probe can test the receiver while retaining privacy. Before public/shared ingress is introduced, replace/disable the private shared scheduler writer as described in SCHEDULER.md. Application webhook signature checks remain mandatory regardless of audience.

## Verification

tests/delivery.test.mjs covers persisted recovery, concurrent claims, checkpoints, retry exhaustion/manual resumption, cancellation before/during a write, stale-worker fencing, crash-after-effect review, signature/expiry/body limits, exact-byte replay conflicts and concurrent webhook deduplication. Provider failures/effects are mocked. See STATUS.md for hosted evidence and remaining live-account limits.

## Launch-control extension

Optional node.when guards evaluate the preceding payload and save skipped checkpoints without calling external providers. A deleted workspace receipt blocks new jobs and silent account recreation. Terminal-history retention may remove execution deduplication records after the selected period; keep event IDs unique across that boundary. See LAUNCH.md for exact data and support contracts.
