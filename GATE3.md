# Gate 3 — Pre-Deployment Review

**Scope:** `migrations/0001–0004`, `wrangler.jsonc`, `.dev.vars.example`, `.gitignore`, `scripts/owner.mjs`, `server/mail.ts`, `server/domain-integration.ts`, `server/index.ts` (cron and settings), plus a re-check of the Gate 2 blockers.
**Method:** static review, plus `npx vitest run` (3 files, **35/35 pass**) and `npx tsc --noEmit` (**fails, 3 errors**).
**Not done:** I did not edit any code, use any secrets, or touch production or any Cloudflare account. Nothing ran against real D1 or Resend.

## Verdict: **NOT READY TO PROVISION.** There are 4 blockers (P1–P4).

---

## Production blockers

### P1 — The typecheck fails
`tsc --noEmit` reports three errors:
- `server/domain.ts:251`
- `server/domain.ts:457`
- `server/mail.ts:18`

In each case `writeId()` returns `string`, but the call site expects a ``${string}-…`` UUID template type. The tests pass because vitest skips type checks, so the gate is red even though the tests are green.
**Fix:** give `writeId` the return type `` `${string}-${string}-${string}-${string}-${string}` ``, or widen the parameter types at the call sites. Then make `typecheck` and `lint` required steps before `wrangler deploy`.

### P2 — `wrangler.jsonc` is a local-only config
- `name: "etzan-local"`, `database_name: "etzan-local"`, and `database_id` is the placeholder `00000000-…-0001`.
- There is no production environment, no `routes` or custom domain, and no `observability`/logs setting. Errors from the scheduled handler would not be visible.
- `migrations_dir` is not set explicitly. The default `migrations/` is correct, but it should be stated.

**Fix:** add an `env.production` block (or a separate config file) with the real name, database and id, the route, and `observability: {enabled:true}`. Keep the local config as it is. `owner.mjs` already accepts a `CONFIG` argument.

### P3 — Reminders due in quiet hours are dropped instead of deferred
In `mail.ts` `dispatch`, a job that falls inside quiet hours is requeued with `next = quietEnd`. On the next claim it reaches `if(now-j.due>7200000) finish('expired')`. That check runs **before** the quiet-hours check, so any reminder due more than 2 hours before quiet hours end is never sent.
- **Repro:** with quiet hours 22:00–07:00, a reminder at 23:00 is requeued to 07:00. At 07:00 it is 8 hours late, so it is marked `expired`.
- The same 2-hour rule also marks the reminder `expired` when it is inserted into the outbox (`now-r.due>7200000`) after a cron outage.

Silent loss of reminders is the main thing this feature has to get right.
**Fix:** measure staleness from the deferred send time rather than from `due`, or skip the expiry check for jobs deferred by quiet hours (for example, store a `deferred` flag or compare against `next`). Add a test: reminder at 23:00, quiet hours 22–07, tick at 07:00 → sent.

### P4 — Reminder rows grow without limit, and the list shows the oldest rows
- `syncDomainReminders` inserts one `reminders` row per habit or Quran item **per day**, with ids like `domain:habit:<id>:<day>`. One-shot reminders end in `queued` and are never archived or deleted. `outbox` is never pruned either.
- `listReminders` runs `ORDER BY due LIMIT 500` in **ascending** order. After roughly 500 rows (about 2 months with 8 reminder-enabled habits), `GET /api/reminders` returns only old rows, and current or future reminders disappear from the UI.
- `/api/deliveries` (`LIMIT 100 ORDER BY due DESC`) is fine.

**Fix:**
- Filter the list to `status IN ('active','paused')`, or order by `due DESC`.
- Have the cron delete settled one-shot domain reminders and their outbox rows after N days. Because `outbox.reminderId` has an FK to `reminders`, delete from `outbox` first.

---

## High priority (fix before go-live if you can)

| # | Where | Problem | Fix |
|---|---|---|---|
| H1 | `scripts/owner.mjs` | The script reports success even when no token is created. The `INSERT … SELECT … WHERE email=? AND password_hash IS [NOT] NULL` inserts 0 rows if the email is wrong (or for `setup` when the owner already exists), but wrangler still exits 0 and the private file holds a link that does not work. Also, `DELETE FROM setup_tokens` always runs first, so a failed `recover` attempt also invalidates any valid link already issued. | Make the script fail loudly: run a follow-up `SELECT count(*) FROM setup_tokens WHERE hash=…` with `--json` and delete the output file if the count is 0. Put the `DELETE` in the same conditional (`WHERE EXISTS(owner match)`). |
| H2 | `ai.ts:272-282` (Gate 2 B2, only partly fixed) | Writes now reuse the proposal id (`writeId`), so a retry can no longer create a duplicate. However, an uncertain (5xx or throw) result still leaves the proposal in `applying` permanently. Nothing reconciles it, and the cleanup ignores `applying`. | When the result is uncertain, or in a cron sweep of `applying` rows older than 1 minute, look up `result id = proposal id` in the target table and set `applied` or `failed` to match. |
| H3 | `index.ts:70` scheduled handler | `await dispatch(env)` has no try/catch. One bad row (for example a malformed `wall`, or JSON in `disabledCategories`) throws on every tick. That blocks all later reminders **and** skips the session and rate-limit cleanup. There is no logging. | Wrap each phase in its own try/catch and `console.error` the error (with observability on, per P2). Isolate each reminder or job inside its loop so one failure only affects that item. |
| H4 | D1 query budget per cron tick | Worst case per tick: prefs (1), sync (2 candidate queries plus 1 batch), due select (1), up to 5 batches, claim (1), then for each of 4 jobs: prefs + reminder + eligibility (for `onlyIncomplete` habits: candidates, entry lookup, then `linkedActivity` with 2 queries) + task lookup + update + 1 Resend fetch. That comes to roughly 45–55 queries/subrequests, which is at the **Workers Free limit of 50 subrequests per invocation**. | Deploy on Workers Paid, or reduce the per-job work: read prefs once (currently read inside the loop), and lower the claim to 2 if staying on Free. |
| H5 | Stale claims | Claims older than 10 minutes are retaken with the same `Idempotency-Key`, which is good. But `attempts` only increases on a clean failure, so a job that crashes the isolate (or times out after `fetch`) is retried forever with no limit. Resend idempotency keys expire after 24 hours, which would allow duplicates after that. | Increment `attempts` when a job is claimed, not when it is settled. |

## Timezone and DST
- **Sound:**
  - Day windows use `PlainDate.toZonedDateTime(zone)` (`midnight`), so DST gaps resolve correctly.
  - `advance()` re-projects the wall-clock time stored in `wall` and `zone` each time, so a recurring 08:00 reminder stays at 08:00 local time across the Cairo DST switches (last Friday of April at 00:00, last Thursday of October at 24:00).
  - Monthly reminders clamp the day of the month correctly.
- **Gaps:**
  - Wall times inside the spring gap (00:00–00:59 in Cairo) shift forward silently because of the `compatible` disambiguation. On the fall-back day, ambiguous times fire at the earlier of the two instants. This is acceptable, but document it.
  - Core reminders keep the `zone` they were created with. If the owner changes `settings.timezone`, existing recurring reminders keep firing in the old zone, while domain reminders switch to the new one. Decide which behaviour you want: re-zoning on settings PATCH would make them consistent.
  - The quiet-hours comparison uses lexical `HH:mm` strings, which is correct. Setting `quietStart === quietEnd` disables quiet hours. That is fine, but document it.
  - `weekday()` uses `new Date(day).getUTCDay()` on an ISO date, which parses as UTC and so is correct.

## Migrations and data preservation
- 0001–0004 are additive. 0004 back-fills `task_occurrences.habitId` before adding the partial index, which is correct.
- None of the migrations has a down step. Before every remote `wrangler d1 migrations apply`, take a `wrangler d1 export` and note the D1 Time Travel bookmark (`wrangler d1 time-travel info`). Write this into the deploy runbook.
- D1 enforces foreign keys. `tasks.parentId`, `task_occurrences.taskId` and `outbox.reminderId` are FKs. Today the code only archives tasks and never deletes reminders, but the cleanup in P4 has to delete `outbox` rows first.
- `DELETE /api/domain/habits/:id?confirm=true` hard-deletes the habit, all its versions and entries, and its incidents, urges and automaticity records. Linked `task_occurrences.habitId` and `time_entries.habitId` are left pointing at the deleted id. If this is intended, the UI should offer an export first. Otherwise, switch to soft-delete or archive.
- `GET /api/export` includes every domain and AI table but leaves out `audit_log`. That is fine, but there is no import path, so the export is a read-only backup.

## Secrets and config
- `.gitignore` excludes `.dev.vars*` and `.env*`. A grep of the repo found no committed keys.
- Every secret is optional, and the app degrades cleanly when one is missing (`emailStatus: not_configured`, AI disabled). Set them with `wrangler secret put` and never put them in `vars`.
- `MAIL_FROM_ADDRESS` must be on a domain verified in Resend, or every send returns non-2xx. After 5 attempts the job becomes `failed`, so check this with `/api/email/test` before relying on it.
- The `__Host-` session cookie requires HTTPS on the production route. That works on `workers.dev` and on a custom domain.

## Gate 2 blockers, re-checked
- **B1 (global login lockout): fixed.** `rate()` now uses only a per-IP bucket.
- **B2 (AI confirm retry safety): partly fixed.** See H2.
- **B3 (ambiguous recurring occurrence): fixed.** `occurrenceDate` is now returned and used when matching occurrences.

## Order to fix before provisioning
1. P1, P2
2. P3 and P4, with tests
3. H1, H3
4. H2, H4, H5

After that, run the deploy runbook in this order: export or bookmark, `migrations apply --remote`, `deploy`, `owner.mjs setup`, then the email test.
