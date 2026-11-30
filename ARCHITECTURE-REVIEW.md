# Etzan Architecture Review (gate before implementation)

**Reviewer:** Claude Opus · **Date:** 2026-11-30 · **Input:** ETZAN-MASTER-SPEC-v3.md §3, §4, §12, §13, §16 plus the proposed design
**Verdict:** **APPROVED WITH REQUIRED CHANGES.** The stack is right: a single-owner Hono Worker, a React/Vite frontend served as same-origin static assets, D1, Cron, and AI that proposes changes the user must confirm. Resolve the items marked **MUST** below before or inside migration 0001. Items marked SHOULD can ship during the slices.

---

## 1. Topology: approved
- Use one Worker that serves both `/api/*` (Hono) and the static assets. In wrangler, set `assets.run_worker_first = ["/api/*"]` or the equivalent, so the Worker handles API routes and the SPA fallback never swallows them. Do **not** let the SPA fallback answer an unknown `/api/*` path with 200 HTML. It must return a JSON 404.
- The same Worker exports `scheduled()` for Cron. The dispatcher must not import UI or AI code paths (keep its bundle and CPU use small).
- Environments: give `dev`, `test` and `production` each its own D1 binding and `database_id`. The test environment must use the Miniflare/vitest-pool-workers D1 and must never hold a production ID. **MUST**

## 2. Migrations
The proposed split (0001 core, 0002 domain, 0003 AI) is acceptable, with these corrections:

**0001 core: required contents and constraints**
- `users`: Use `CHECK (id = 1)` or a singleton guard so a second owner can never be inserted. Store `password_hash` (algorithm, params, salt, hash as a PHC string), `password_must_change`, `email` UNIQUE COLLATE NOCASE, `created_at`. **MUST**
- `sessions`: Store `id_hash` (SHA-256 of the random cookie token, never the raw token), `user_id`, `created_at`, `expires_at`, `last_seen_at`, `revoked_at`, plus UA and IP *hash* (not raw). Add an index on `expires_at` for cleanup. **MUST**
- `setup_tokens`/`recovery_tokens`: Store `token_hash`, `purpose`, `expires_at` and `used_at`, and consume them with `UPDATE … WHERE used_at IS NULL AND expires_at > ? RETURNING`, so each token works once and the check is atomic. **MUST**
- `rate_limits` (key, window_start, count): Login, setup, recovery and AI calls all need this. KV is not required. **MUST**
- `settings`: Hold timezone (default `Africa/Cairo`), locale, quiet hours, notification categories, the recipient email, and the AI enable flag plus daily budget. Never store secrets here.
- `tasks`, `schedule_blocks`, `recurrence_rules`, `time_entries`, `reminders`: Every timestamp is UTC as an INTEGER (epoch ms) or an ISO TEXT column, consistently in one format. Store local wall-clock intent separately (`local_time`, `tz`, RRULE subset) so recurrences survive DST. Allow at most one running timer, enforced with a partial unique index `ON time_entries(user_id) WHERE ended_at IS NULL`. **MUST**
- `outbox`: `id`, `dedupe_key UNIQUE`, `kind`, `payload_json` (with no sensitive habit text), `due_at`, `status CHECK IN ('queued','claimed','sent','failed','cancelled')`, `attempts`, `next_attempt_at`, `claimed_at`, `claim_id`, `provider_message_id`, `last_error` (sanitized). Index it on `(status, next_attempt_at)`. **MUST**
- `idempotency_keys` (key, route, request_hash, response_json, created_at): Writes and proposal commits need this. Putting it in 0001 avoids retrofitting it later. **MUST**
- `audit_log` (actor `user|ai|system`, action, entity, entity_id, created_at, with no payload bodies for sensitive classes) belongs in 0001, not 0003, because non-AI mutations also need it.

**0002 domain:** goals, milestones, habits, habit_checkins (`UNIQUE(habit_id, local_date)`), challenges, behavior_events, coping_plans, automaticity assessments, Quran units and reviews (unit references only, **no Quranic text** stored or generated), daily reviews, experiments. Every row gets a **`sensitivity` class** column or a per-table static class (see §5). Do not keep counters such as streaks as stored truth. Derive them, or cache them in a clearly rebuildable table.

**0003 AI:** ai_conversations, ai_messages (store redacted text or nothing), ai_tool_proposals, memory_entries (with `sensitivity`, `ai_visible BOOLEAN DEFAULT 0`), ai_usage (per day, for the budget).

- Make the migrations forward-only. Production deploys run `wrangler d1 migrations apply --remote` only after `wrangler d1 export` (or Time Travel bookmark noted). Never seed into production; seeds live in a separate dev-only script. **MUST**
- Add a `NOT NULL user_id` on all domain tables anyway, even with a single owner. It costs little, and it keeps ownership checks uniform and the future-extension points clean.

## 3. Auth and request pipeline
Middleware order: `secureHeaders` → `requestId` → `originCheck` (writes) → `rateLimit` → `session` → `requireAuth` → zod `validator` → handler.

- **Allowlist of public routes:** `POST /api/auth/login`, `POST /api/auth/setup` (only while no owner exists *and* a valid setup token is presented, see below), `POST /api/auth/recovery/*` (rate-limited, with a token hash), and `GET /api/health` (returns no data). Everything else under `/api` requires auth. Do this *by default*: mount `requireAuth` on `/api/*` and exempt the allowlist explicitly. Do not add auth per route. Add a test that enumerates the router and asserts every non-allowlisted route returns 401 without a cookie. **MUST**
- **One-time setup:** Do not use an open "first visitor becomes owner" endpoint. Generate the setup token out of band (a CLI script writes its hash to D1, or a `SETUP_TOKEN_HASH` secret). The endpoint must return 404/410 once a user exists, even with a valid token. **MUST**
- **Password hashing:** Use PBKDF2-SHA256 through WebCrypto (`crypto.subtle.deriveBits`). Workers caps PBKDF2 at **100,000 iterations**, so use exactly 100k, a 16-byte salt, and a 32-byte output, and store the params so they can be upgraded. The free plan's 10 ms CPU limit is a real risk: measure login CPU time in `wrangler dev --remote` or in production logs. If it exceeds the limit, document the trade-off and do not silently lower the iterations. Argon2/bcrypt WASM is likely to exceed CPU on the free plan. **MUST** (verify)
- **Cookie:** Use `__Host-etzan_sid`, with `HttpOnly; Secure; SameSite=Strict; Path=/`. Set an absolute expiry (e.g. 30 d) and an idle expiry (e.g. 7 d). Rotate the session ID on login and on password change. On password change, revoke all other sessions.
- **CSRF / same-origin writes:** On every non-GET/HEAD/OPTIONS, require `Origin` to equal the Worker's own origin. If `Origin` is missing, fall back to `Sec-Fetch-Site: same-origin`, otherwise reject. Also require `Content-Type: application/json`. SameSite=Strict alone is not sufficient (sibling-subdomain cases on workers.dev). Do not set CORS headers at all. **MUST**
- Login: return a generic error, rate-limit per IP hash and globally (e.g. 5 attempts / 15 min, then backoff), and use a constant-time compare.
- Security headers: Use a strict CSP (`default-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'`) and set `Referrer-Policy: no-referrer`. Mark API responses `Cache-Control: no-store`, and never let the PWA service worker cache `/api/*`.
- Logs: never log request bodies, cookies, tokens, email addresses or AI prompts. Log the request ID, route, status and duration only.

## 4. AI tool layer: proposal and confirmation
- **Flow:** user message → server builds a *minimal, allowlisted context* → Gemini call with function declarations → each returned function call is **validated with the same zod schemas as the REST API** → it is stored as an `ai_tool_proposals` row (`status pending`, `args_json`, `risk`, `expires_at`, `created_by_conversation`) → the UI shows a diff/preview → `POST /api/ai/proposals/:id/confirm` (an authenticated, same-origin, user-initiated request with an idempotency key) commits it through the **same domain service** that the manual UI uses. **MUST**
- The model's output can never set `confirmed`, `risk` or `user_id`. Risk is computed server-side from the tool name and its args. Only an explicit allowlist (e.g. read-only `get_*`/`analyze_*`, perhaps `log_habit_progress` for today) may auto-execute, and those runs are still audited. Deletes, bulk edits, memory edits, reminders that send email, and anything touching sensitive classes always require confirmation. **MUST**
- Confirm atomically with `UPDATE ai_tool_proposals SET status='committed' WHERE id=? AND status='pending' AND expires_at>? RETURNING`. If the row is not returned, report a conflict. Commit the mutation and the status change in one `db.batch()`.
- Read tools return *derived summaries* (counts, durations, titles of non-sensitive items), never raw rows. Tool results that go back to the model also pass through the outbound filter (§5).
- Cap the number of tool calls per turn (e.g. 5) and the number of turns per message (e.g. 3). Enforce the daily budget in `ai_usage` before each call. Set a timeout (~20 s) and retry at most once with jitter. When the budget is exhausted or Gemini returns an error, fall back to the manual UI, and say so in the response.
- Treat stored notes and memory as untrusted text. Even with confirmation, they must not be able to grant a tool. Keep the system prompt server-side.
- No generic `run_sql`, `http_fetch` or `send_email(to=…)` tool. A reminder tool may only target the configured recipient.

## 5. Privacy: no raw private data to Gemini
- Classify each table or field as `public_ok` (task titles, schedule blocks, non-sensitive goals, generic preferences), `restricted` (habit names, time stats), or `never` (journals and notes, daily-review notes, behavior_events and unwanted-habit details, health/sleep, Quran/religious context, experiments, credentials, emails). **MUST**
- Implement **a single `buildAiContext()` module**, the only code path allowed to produce Gemini payloads. It uses an allowlist of fields (not a denylist), replaces `restricted` items with abstractions ("habit #3, adherence 4/7") when the user toggle is off, and excludes `never` items completely. Add a lint rule or test that makes the Gemini client callable only with the output of this module. **MUST**
- Tests: seed sentinel strings into every `never` field, run every tool and chat path against the mock provider, and assert that no sentinel appears in any outbound request body. **MUST**
- Sensitive workflows (unwanted habits, behavior incidents, coping plans) get deterministic, non-AI logic and are fully usable with AI disabled.
- The UI marks every request that leaves the app ("Sends to Gemini: …"). Memory entries default to `ai_visible = 0` until approved.
- Store no raw prompts or responses in logs. If conversation history is kept, keep it in D1, user-deletable and exportable.

## 6. Cron and outbox
- Run `scheduled()` every 5 min (well inside free-tier limits). The scheduler step *materializes* due reminder occurrences into the outbox with a deterministic `dedupe_key = reminder_id:occurrence_utc` (`INSERT … ON CONFLICT DO NOTHING`). The dispatcher step then claims a bounded batch (e.g. 20) with `UPDATE outbox SET status='claimed', claim_id=?, claimed_at=? WHERE id IN (SELECT id … WHERE status='queued' AND next_attempt_at<=? LIMIT 20) RETURNING`.
- Immediately before sending, re-check that the source item is still active and not completed, that quiet hours do not apply, and that the category is enabled. If any check fails, mark the row `cancelled` with a reason.
- Reclaim stale claims (`claimed_at < now-10min`). Use exponential backoff with max 5 attempts, then `failed`. Pass `dedupe_key` as the provider idempotency key where the provider supports it.
- Email: raw SMTP from Workers is unreliable (port 25 is blocked and Node SMTP libraries do not work). Plan for an HTTPS email API behind a `MailTransport` interface, with a fake transport in test. Choose the provider later, with the owner. Subjects and bodies are generic by default.
- Catch-up: after missed runs, send items overdue by less than a grace window (e.g. 2 h). Mark older items `expired`, not sent.

## 7. Time and recurrence
- Use one `time.ts` with `Intl.DateTimeFormat`-based zone conversion. Do not use bulky timezone libraries unless needed (Temporal is not guaranteed in the runtime). Test the DST gap and overlap for Cairo (Egypt has observed DST since 2023: the last Friday of April and the last Thursday of October), local-midnight boundaries, and `habit_checkins.local_date`.
- Support a limited recurrence subset (daily, weekly by weekday, every N days, monthly by day). Do not implement full RFC 5545.

## 8. Testing gates before the first deploy
1. A router-enumeration auth test (§3).
2. Origin/CSRF rejection tests.
3. A test that setup is closed after provisioning.
4. A proposal-confirmation bypass test (the model returns `confirm:true` or a forged ID, and nothing gets committed).
5. The sentinel no-leak test (§5).
6. Outbox double-claim concurrency and dedupe tests.
7. DST and day-boundary tests.
8. Login CPU time measured within plan limits.

## 9. Open items for the lead
- The free-plan CPU cost of PBKDF2 at 100k iterations needs measurement. This decides hashing parameters and plan.
- The choice of email provider is deferred to the owner, along with the sender verification it requires.
- Current Gemini model, free-tier limits and data-use terms must be checked in the official docs at integration time, and the model ID kept in `GEMINI_MODEL` config.
- No deployment and no secrets were touched in this review.
