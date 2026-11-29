# Workflow scheduling operations

The account screen /app/schedules/ saves whole-hour intervals (60–10080 minutes). New UI schedules default paused; explicitly enable after reviewing input and external side effects. The API currently defaults enabled when the enabled field is omitted, so automation clients should always send an explicit boolean.

GET/POST /api/schedules lists/creates owned schedules. PATCH /api/schedules/:id requires revision and enabled for optimistic pause/resume. A paused workflow schedule remains stored. Pause does not cancel an already running request.

## Owner-private dispatcher

POST /api/internal/scheduler/tick dispatches up to five due schedules; GET /api/internal/scheduler/status reads lastTick. These endpoints intentionally have no visitor identity and rely on the owner-private Sites access gate plus PRIVATE_SCHEDULER_ENABLED=true. They return counts and heartbeat only. They are unsafe on a shared/public audience.

**Before changing audience, disable PRIVATE_SCHEDULER_ENABLED, publish, then replace this shared writer with independently verified service authentication.** Do not expose the Worker on another ingress that bypasses Sites dispatch.

Each tick uses atomic 180-second leases, unique schedule/slot fire records and stable execution idempotency keys. Missed intervals coalesce into one execution, then next_run advances into the future. Work stops selecting additional jobs after 20 seconds. Missing/archived workflows disable their schedule; pending execution can retry. External writes have no automatic retry. Due schedules now enqueue immutable workflow snapshots. The same tick drains persisted queue jobs and eligible retries (see WORKFLOW_DELIVERY.md); completed counts here mean accepted scheduled deliveries, not terminal execution success. Pausing a schedule does not cancel a job already enqueued. Timing remains best effort, without a precision cron guarantee.

## Unattended cloud task

The requested hourly dispatcher is linked to the Site only after a service-only tick and matching stored heartbeat are verified. Its task must:

1. Read the current Site with native Sites get_site. Confirm owner role, custom access, exactly one owner and no other users/groups/external visitors. Abort on any audience mismatch.
2. Obtain the service bypass bearer from that response in memory; never print it or write it to files/source/task text.
3. POST {} to the returned current live Site origin plus /api/internal/scheduler/tick with OAI-Sites-Authorization: Bearer <in-memory token> and Content-Type application/json. No visitor identity headers.
4. GET /api/internal/scheduler/status using the same service header and confirm lastTick.id equals the POST tickId. Report failures and counts without user data.
5. Do not create credentials, enable paused schedules, change workflow definitions/audience, or republish.

Use the exact published origin, never send the bearer to another destination or redirect. Hourly execution is best effort; due jobs can wait until the next task. The scheduler task does not select or configure a billing provider. See STATUS.md for activation evidence.
