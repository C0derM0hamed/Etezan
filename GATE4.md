# Gate 4 — Pre-Handover Independent Review

**Scope:** `tests/` (6 files), `evidence/`, `playwright.config.ts`, `wrangler.production.json`, `server/mail.ts`, `server/index.ts`, `server/ai.ts`, `server/smtp.ts`, `scripts/owner.mjs`, plus a re-check of every Gate 3 finding.
**Method:** static review only. I relied on the reported root rerun (52 Vitest tests, 2 Chromium e2e specs covering six pages, and lint, typecheck and build all green) and did not run it again. I made no code edits, used no secrets and had no production access.

## Verdict: **CONDITIONAL GO for handover.** No code blockers remain.
Handover depends on four things: the evidence gaps (E1–E3), the SMTP check in production (R1), and the post-deploy smoke checklist below.

---

## Gate 3 findings, re-checked
| ID | Status | Where it was checked |
|---|---|---|
| P1 typecheck | **Fixed.** Reported green; `typecheck` script present. | `package.json` |
| P2 prod config | **Fixed.** `wrangler.production.json` has the real D1 id, `etzan-production`, cron `*/5`, and `observability.logs` on. It uses `workers_dev: true` and has no custom route (see R4). | `wrangler.production.json` |
| P3 quiet-hours expiry | **Fixed.** Expiry is now measured from `max(due,next)`. Covered by the test "releases overnight quiet-hours reminders even after a missed overnight tick". | `mail.ts:112`, `core.test.ts:92` |
| P4 unbounded rows / oldest-first list | **Fixed.** The list is filtered to `active/paused`. Pruning deletes `outbox` rows before `reminders`. Tested. | `mail.ts:11,90-92`, `core.test.ts:109` |
| H1 owner.mjs silent success | **Fixed.** The `DELETE` now has an `EXISTS` guard, and an `issued` count check follows it. | `owner.mjs:22-31` |
| H2 stuck `applying` | **Fixed.** Recovery runs as the `recoverable` path after 60 seconds or when `uncertain`. Tested with "reconciles a create…" and "shows an uncertain proposal…". | `ai.ts:44`, `ai.test.ts:189,204` |
| H3 cron isolation | **Partly fixed.** There is now a try/catch, and cleanup runs in a `finally` block. But the `catch` drops the error object, so the logs only say "did not finish" with no cause. Errors are also not isolated per job. | `index.ts:74-78` |
| H4 subrequest budget | **Mitigated.** The claim was lowered to 2 jobs and the due batch to 5. This is still worth confirming on the first real ticks (see smoke check S5). | `mail.ts:66,100` |
| H5 unbounded retries | **Fixed.** `attempts` is now incremented when a job is claimed, and stale claims with 5 or more attempts are failed. | `mail.ts:89,98` |

## Test review
- **Vitest (52):** core 10, domain 14, AI 17, SMTP 4, plus nested cases. They cover these areas well:
  - auth and session revocation
  - DST in Cairo
  - idempotent outbox
  - quiet hours
  - pruning
  - AI confirm, uncertain and offline paths
  - SMTP TLS and STARTTLS hardening (malformed or oversized replies, stalls)
- **E2E (Chromium):**
  - `dashboard.spec.ts`: login rejection, setup via token (including the minimum length of 14), a single `/api/day` load, physical left sidebar with RTL, local font, and overflow checks at desktop, tablet and mobile sizes.
  - `secondary-pages.spec.ts`: six pages at 1280 and 390 widths.
  - Both specs run against real `wrangler dev` with a fresh D1.
- **Gaps:**
  - T1: The e2e tests only use Chromium, so Safari/WebKit RTL and font rendering are not verified. Most people open this kind of app in mobile Safari.
  - T2: No test exercises the `scheduled()` handler as a whole, including the throw and `finally` paths. The tests call `dispatch` directly.
  - T3: Nothing tests the SMTP path against a real server. That is expected, but see R1.
  - T4: Nothing tests the wall-time behaviour in the DST gap or on the fall-back day. It was documented in Gate 3 but has no test.
  - T5: `playwright.config.ts` has `baseURL: 8789`, but the specs hard-code 8790 (and spawn their own server). This is harmless but misleading.

## Visual evidence
| File | Status |
|---|---|
| `evidence/dashboard-desktop.png` | present (14:17) |
| `evidence/dashboard-mobile.png` | present (14:17) |
| `evidence/dashboard-tablet.png` | **missing.** The spec writes it. |
| `evidence/login-desktop.png` | **missing.** The spec writes it. |
| Secondary pages (×6, desktop and mobile) | **none.** That spec takes no screenshots. |

- **E1:** The evidence folder is older than the latest rerun, or comes from a different run, because two of the files the spec writes are missing. Re-run e2e and commit the full set.
- **E2:** Add screenshots of the secondary pages, at least one per page on mobile. Visual acceptance against `ETZAN-UI-REFERENCE.png` currently rests on one screen only.
- **E3:** No dark-mode or reduced-motion evidence exists. Capture it if the spec requires it.

## Unresolved release risks
- **R1 — Email transport changed from Resend to raw SMTP** (`server/smtp.ts`, `cloudflare:sockets`). Gate 3's notes about Resend idempotency and domain verification no longer apply.
  - Workers block outbound port 25. Only 465 and 587 work, and the code already rejects other ports.
  - The SMTP provider must allow AUTH from Cloudflare IP addresses.
  - Duplicate protection now depends only on the outbox claim and lease. There is no provider idempotency key, so a timeout after `DATA` followed by a retry can **send the reminder twice**.
  - Verify with `/api/email/test` after the secrets are set.
- **R2 — Cron failures are opaque.** See H3. Log `err.message` (with no PII) so that Workers Logs can be used to diagnose problems.
- **R3 — Destructive habit delete has no undo.** This is still open from Gate 3. Back up with a D1 export or Time Travel bookmark before every migration, as already listed in the Gate 3 runbook.
- **R4 — workers.dev only.** The `__Host-` session cookie works there. A custom domain, if one is wanted, still needs a `routes` entry and a redeploy.
- **R5 — Core reminders do not change timezone** when `settings.timezone` changes. This is still undecided from Gate 3.
- **R6 — Committed `account_id` and `database_id`.** These are not secrets, but check that the repo stays private.

## Post-deploy smoke checklist (still open)
1. **S1:** `GET /` returns 200 with RTL. `GET /api/day` without a session returns 401.
2. **S2:** Run `owner.mjs setup` with the production config. Confirm it outputs `issued=1`, the link works once, and a second use fails.
3. **S3:** Log in, then log out. Confirm the session is revoked.
4. **S4:** Call `/api/email/test` with the SMTP secrets set. Confirm the mail is received and the from-domain passes SPF and DKIM.
5. **S5:** Create a reminder 10 minutes out. After 2–3 cron ticks, confirm `/api/deliveries` shows `sent` and Workers Logs shows no errors or subrequest-limit warnings.
6. **S6:** If the AI features are enabled, run the Gemini test endpoint. Otherwise confirm the AI features show as disabled.
7. **S7:** Run `wrangler d1 migrations list --remote` and confirm 0001–0004 are applied with none pending.

## Handover order
1. Close E1 and E2: re-run e2e and commit the full screenshot set.
2. Deploy, then run S1–S7 and record the results in this file.
3. Small follow-ups (not blocking): log the error cause in the cron `catch` (R2/H3), fix the `baseURL` mismatch (T5), and add a WebKit project to Playwright (T1).

## Addendum — one-time owner invitation (`owner.mjs invite -`, `POST /auth/setup` with `email`, AuthScreen `choose-email`)
Reviewed 2026-11-30, local only, with no production access. `tests/core.test.ts` passes 11 of 11 tests.

**Verdict: no blocking defects.**
- **Unauthorized bootstrap.** The CLI issues a token only when `NOT EXISTS(SELECT 1 FROM users)`, and the verify read fails closed if no token was issued. The server-side `INSERT … SELECT` again requires no `users` row and a valid, unused, unexpired `purpose='setup'` token. The token's raw value lives only in the URL fragment and the local 0600 file. D1 stores only its SHA-256 hash.
- **Atomicity.** The user insert and `used_at` are written in a single `db.batch`, which is one transaction. `used_at` is set only when `changes()=1`, so a failed insert never burns the token and a successful insert always does.
- **Race safety.** Two concurrent submits serialize in D1. The second one sees the inserted row and gets 0 changes, so it returns 403. The `users` primary key with `CHECK(id=1)` is a second backstop.
- **Existing owner preserved.** An invite against an existing owner is never issued. If the token is submitted with `email` while a user exists, the insert matches nothing and the request returns 403. A `setup` token submitted without `email` runs `UPDATE … WHERE id=1` and also matches nothing.
- **Recovery preserved.** `recover` tokens still follow the `UPDATE` path. A recover token submitted with `email` is rejected because the insert requires `purpose='setup'`, so recovery can't be turned into an email change. When `owner.mjs setup EMAIL` runs later, its `DELETE FROM setup_tokens` removes any outstanding invite.

**Non-blocking follow-ups**
- **I1 (nit).** The usage string in `scripts/owner.mjs` does not mention `invite -`.
- **I2 (test gap).** There are no tests for: invite+email while an owner exists (expect 403); a recover token sent with `email` (expect 403); and two concurrent invite submits (exactly one returns 200).
- **I3 (by design, document).** Whoever holds the link chooses the login email, and that email is unverified until SMTP is in place. Treat the link as equivalent to owner credentials for its 1-hour lifetime, and send it only over a private channel.
- **I4 (nit).** AuthScreen reads `choose-email` only on the first render. A later `hashchange` updates the token but not `chooseEmail`.

## Addendum — AI scope: professional/career-only Gemini, all else local
Reviewed 2026-11-30, local only, with no production secrets. `tests/ai.test.ts` passes 18 of 18 tests.

**Verdict: no blocking defects.**
- **Opt-in.** `shareWithGemini` defaults to `false` in both the zod schema and the AssistantPage state. Gemini is also off unless `GEMINI_SCOPE=professional`, a key is set, and the model name is valid (`configuredModel`). Both gates are tested.
- **Server-side scope enforcement.** The server never trusts the client flag alone. `professionalRequest` (`server/ai-scope.ts`) accepts only whole-phrase matches from fixed EN/AR lists: four coaching topics, plus `create_task` with a professional title. Mixed, ambiguous and personal requests return `undefined` and stay local. Advanced workflows (Quran, incidents, urges, check-ins, study plans, reschedule) run before the provider branch and never reach it.
- **Raw private text stays local.** `ProviderRequest` carries no user text, only `{kind, task, topic, locale}`. The Gemini prompt is built from hard-coded strings in `coachingPrompts`. Draft titles, dates, memory entries, the timezone and task summaries are never serialized to the provider. The tool call takes no arguments: non-empty args are rejected, and the payload is built locally from the parsed draft.
- **No unintended context.** No history, memory or settings are included. Responses are schema-checked (one `reply` key, ≤1200 chars, no stray function calls). Requests are sent with `redirect: 'error'` and a 5s timeout.
- **Capabilities preserved.** All local intents, proposals, confirm/undo/recover and memory still work offline. When status is not `connected` or the request is out of scope, the local fallback reply and proposal are used.
- **Extensibility.** The `AIProvider` interface (`supports`/`status`/`respond`) separates the provider from the routes. Adding a provider means implementing it and changing one binding in `ai-provider.ts`.

**Limitations / follow-ups (non-blocking)**
- **A1.** When Gemini is `connected` but returns invalid output for a professional `create_task`, no proposal is created (`invalidOutput` suppresses it). A local proposal would be the better fallback here, so the feature does not regress from offline mode.
- **A2.** Coaching replies are generic by design, since no user context is sent. They cannot be personalized without widening the scope.
- **A3.** The scope lists are exact phrases, so legitimate paraphrases such as "help me practise coding" fall back to local. This is safe but strict. Extend the lists deliberately, and add a test for each new phrase.
- **A4.** The provider is selected statically (`const provider = geminiProvider`), and the `ai_usage` budget is global per day rather than per provider. Both need revisiting if a second provider or more owners are added.
- **A5 (test gap).** No test asserts the outbound request body against a fixed list of allowed fields. Add a snapshot test of the `fetch` body so a future change cannot leak `message` or memory text.
