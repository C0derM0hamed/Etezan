# Gate 2 — Independent Backend Review

Scope: `server/auth.ts`, `index.ts`, `tasks.ts`, `time.ts`, `domain.ts`, `ai.ts`, `ai-intent.ts`, `ai-provider.ts`, `mail.ts` (as a dispatch target), `migrations/0001–0003`. Static review only: no code was edited, and no secrets or production systems were touched.

**Not verified at runtime:** `node_modules` is missing and the npm registry could not be reached, so `tsc` and `vitest` were not run. `server/ai.ts` changed while this review was in progress: the confirm handler now builds new headers instead of copying them. The findings below match the newer code.

**Verdict: NOT READY.** There are 3 release blockers (B1–B3). Fix them before shipping.

---

## Release blockers

### B1 — Anyone can lock the owner out of login
`server/auth.ts:24-28,41`. `rate(c,'login',8)` adds a **global** counter (`'all'`, limit 8×8 = 64 per 15‑minute window) that every IP shares.
- Repro: from any IPs, send 65 `POST /api/auth/login` requests with wrong credentials inside one 15‑minute window. After that, the owner's correct password returns 429 until the window rolls over. Repeating this every 15 minutes keeps the owner locked out for good. `/setup` (64 per window) can be locked out the same way, which blocks recovery.
- Fix: remove the global bucket from login and setup, or count only failures with a per‑IP backoff. If a global guard is still wanted, make it a large circuit breaker (for example 1000 per window) that slows requests down instead of rejecting them outright.

### B2 — Confirming an AI proposal is not safe to retry; a 5xx strands it
`server/ai.ts` confirm handler (around lines 250–270). It sends `Idempotency-Key: row.id`, but **no route reads that header**: `/api/tasks`, `/api/reminders`, `/api/domain/habits` and `/api/domain/goals` all generate their own `randomUUID()`. The `idempotency_keys` table (`migrations/0001_core.sql`) is never used. On a 5xx the proposal stays in `applying` indefinitely:
- it cannot be confirmed again (the claim requires `pending`)
- it is never cleaned up (the cleanup `DELETE` only removes `pending`, `failed` and `undone`)
- the user cannot tell whether the record was written.
- Repro: make the dispatched route throw after its insert, for example a D1 error on the follow‑up read in `domain.ts:448`. The response is 503 "uncertain", and the proposal cannot be confirmed or undone.
- Fix (simplest): pass the proposal id as the target record id, as an internal‑only field or header that the router honours only for internal dispatch, and insert with `INSERT … ON CONFLICT(id) DO NOTHING`. Then on an uncertain result, check whether that id exists and settle the proposal as `applied` or `failed`. Alternatively, implement `idempotency_keys` in the four target POST routes.

### B3 — Recurring task occurrences cannot be told apart; PATCH can change the wrong one
`server/tasks.ts:150,180,187`. The `LEFT JOIN … ON (o.date=? OR o.newDate=?)` can return **two rows for the same task** on one day. The PATCH handler then picks one with `find(p=>p.id===id)`, which is effectively arbitrary.
- Repro: create a daily task T starting on D. Send `PATCH /api/tasks/T {date:D, newDate:D+1}`. `GET /api/tasks?date=D+1` now lists T twice: D's moved occurrence and D+1's own. Then `PATCH /api/tasks/T {date:D+1,status:'complete'}` may write to occurrence D instead of D+1. The client has no field it can use to choose.
- Fix: return `occurrenceDate` as the occurrence key, require it in the PATCH body (`occurrenceDate: date`), and match on `(id, occurrenceDate)`. Add a test for "move onto a day the series already covers".

---

## High priority (fix before or right after release)

| # | Where | Problem / repro | Fix |
|---|---|---|---|
| H1 | `tasks.ts:158` `check()` | Overlap checking only looks at `t.date`. A daily or weekly series can overlap a fixed task on any later day. Repro: a fixed 09:00 task on D+2, then a daily 09:00 task starting on D. Both are accepted. | Check the next N occurrences (for example 60 days), or check against all recurring and dated tasks whose weekday or date can match. |
| H2 | `domain.ts:302-314` | `timeEntryId` linking checks for `t.habitId IS NULL OR =id` but never claims the entry. One untagged time entry can be credited to any number of habits and periods. | In the same batch, set `time_entries.habitId=?` where it is null or already this habit, and reject the request if no row changed. |
| H3 | `time.ts:217-221` | Editing a stopped entry deletes all of its segments and inserts one span from `start` to `end`. This turns paused gaps into tracked time. It also parses `taskId`, `goalId` and `habitId` and then silently ignores them. | Reject spans when the entry has more than one segment, or keep segment edits separate. Either persist the link fields or remove them from the PATCH schema. |
| H4 | `ai.ts` memory confirm batch | When memory is disabled or full, the INSERT is a no‑op and the proposal becomes `failed`. The `audit()` statement still runs after the UPDATE (`changes()=1`) and logs `confirm_propose_memory_update`, so the audit log records a success that did not happen. | Log `reject_` / `confirm_` based on the final state, for example `INSERT … SELECT CASE state …`. |
| H5 | `ai.ts` `GET /memory` + `PATCH /memory` | Turning memory off only stops new writes. Existing entries are still listed, and the `summary` hint query is skipped only at plan time. Users may expect "disable" to hide or stop using stored memory. | Document this behaviour, or add a purge option when disabling. |

## Lower priority / hardening

- `auth.ts:68` — a password change increments `version`, which also invalidates the session that made the change, so the user is logged out right away. Either issue a new session in the same response or tell the UI to expect it.
- `tasks.ts:191` — `DELETE` returns `{ok:true}` for an unknown id, and does not handle child tasks (`parentId`) of the archived parent.
- `tasks.ts:171-172` — the check and the insert are separate steps, so two concurrent creates can both pass the overlap check. The risk is low with a single owner.
- `domain.ts:444,461` — generic resources keep any client JSON fields (mass assignment) up to the 64 KB body limit. Add a per‑resource field allowlist, as already done for Quran.
- `domain.ts:121,461` — a generic PATCH on a Quran record keeps the old `dueDate` when `date` or `intervals` change. Recompute `dueDate` unless it was set explicitly.
- `domain.ts:266` — a habit PATCH writes the future‑effective config into the base record immediately, so `GET /habits/:id` shows settings that have not taken effect yet. History and entries use versions correctly.
- `domain.ts:299` vs `:194` — an entry PUT rejects `restDays` on **weekly** habits, but history ignores `restDays` for weekly habits. Make the two consistent.
- `index.ts:115` — `recipient` cannot be cleared, because `z.email()` rejects `''`.

## Checked and found sound
- **Auth:** PBKDF2 (100k) with a constant‑time compare, and the password is verified even when the email is wrong. Sessions use a `__Host-` HttpOnly, SameSite=Strict cookie and store only the SHA‑256 of the token. Sessions expire after 30 days, or 7 days idle, and are tied to the account version. Setup and recovery tokens are single use and atomic, because the batch re‑checks validity.
- **CSRF:** every non‑GET request must have a matching Origin, the `X-Etzan-Request: 1` header and a JSON content type. The AI router checks this again.
- **SQL:** every dynamic column list comes from `.strict()` zod keys. Export only includes table names that match `^[a-z][a-z0-9_]*$` and leaves out the auth tables.
- **Time:** one active timer is enforced by a unique partial index, and a global segment‑overlap trigger rejects overlapping time. Day windows use Temporal `midnight()` in the owner's time zone, so they are correct across DST changes. Pause, resume and stop are guarded by state in the batch.
- **AI privacy:** only closed‑set values (intent, locale, a boolean hint) are sent to Gemini. Messages that match private topics never leave the server. Provider output is checked against a strict schema, and actions are accepted only as a single matching function call with no arguments. The daily quota is reserved atomically.
- **AI authorization:** every query is scoped by `owner_id`. Confirm and undo require `{approved:true}`, use a claim‑based state machine and audit each step. Memory undo is protected by `updated_at`, so an edited entry is not deleted.

## Exit criteria for Gate 2
1. Fix B1–B3 and add a regression test for each: global lockout, confirm retry after a 5xx, and a duplicate occurrence followed by a PATCH.
2. `npm ci && npx tsc --noEmit && npx vitest run` passes. This could not be run in this review.
3. Fix H1–H4 or file them as tracked issues with owners.
