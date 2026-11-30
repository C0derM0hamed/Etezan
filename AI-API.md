# AI API

All routes are under `/api/ai` and require the application's authenticated session. JSON responses use the fields below. For Arabic UI, send `locale: "ar"` (default) or `"en"`.

| Method and path | Request | Success |
|---|---|---|
| GET /status | — | `{status, model, usage: {used, limit, resetsAt}}` |
| POST /test | — | Same response as status |
| POST /chat | `{message, locale?, shareWithGemini?: boolean}` | `{reply, source: "gemini" \| "local", proposal: Proposal \| null, providerStatus}` |
| GET /proposals | Optional `?before=<nextBefore>` | `{proposals, nextBefore}`. Cursor is null on the last page. |
| PATCH /proposals/:id | `{items, revision}` for a pending study plan | `{proposal}` |
| POST /proposals/:id/recover | `{approved: true, outcome?: "applied" \| "failed"}` | `{proposal}` |
| POST /proposals/:id/confirm | `{approved: true, revision?}` | `{proposal}` |
| POST /proposals/:id/undo | `{approved: true}` | `{proposal}` |
| GET /memory | — | `{enabled, entries}` |
| PATCH /memory | `{enabled: boolean}` | `{enabled, entries}` |
| POST /memory | `{kind, text, visibility?}` | `{entry}` (201) |
| PATCH /memory/:id | Any of `kind, text, visibility` | `{entry}` |
| DELETE /memory/:id | — | 204 |
| GET /memory/export | — | `{enabled, entries}` as a JSON download |

`status` and `providerStatus` are one of `not_configured`, `unverified`, `connected`, `quota_exhausted`, or `error`. Usage counts Worker requests against an application budget, with UTC reset. Provider errors can produce a local response. Errors from this router have shape `{error: string}`.

`Proposal` has `id, action, preview, state, expiresAt, undoable`. `recoverable` is true when history can resolve an uncertain apply. State is `pending`, `applying`, `applied`, `undone`, or `failed`. Show the preview before asking for explicit confirmation. Confirmation is idempotent. Only show undo when `undoable` is true. A pending study plan also returns `items` and `revision`. Each item has `title`, ISO `date` and integer `duration` in minutes. The editor can submit 1–7 items, with 5–180 minutes per item. Confirm with the revision visible in the final preview. Stale revisions return 409. Treat a pending proposal with `expiresAt` in the past as read-only.

Proposal history keeps action and state. Completed proposals clear private payloads and previews. An uncertain proposal keeps its preview so the owner can check the destination. Recover checks for a durable destination record first. If it returns 409 without an outcome, ask the owner to check the corresponding page and report what happened. Recovery settles history without issuing another write.

Memory entries have `id, kind, text, visibility, updatedAt`. Kinds are `preference`, `availability`, `goal`, `routine`, `skill`, `constraint`, and `progress`. Visibility is `private` (default) or `summary`. D1 is cloud-hosted. Both visibility settings stay inside Etzan. Disabling memory pauses assistant memory updates. Existing entries remain available for viewing, editing, deleting, and exporting.

Default chat is local. When `shareWithGemini: true`, the Worker matches whole phrases against a professional allowlist. Mixed, ambiguous, unmatched and personal requests use the local rules. The provider receives a predefined coaching topic or a request to recommend a task preview, plus the response language. Raw text, memory, record identifiers, dates and task titles stay inside Etzan.

Try `Help me learn programming`, `Help me prepare for a job interview`, `Help me start freelancing`, `Help me prioritize my work` or `create task: Review code tomorrow`. The English and Arabic allowlists are in `server/ai-scope.ts`. The Gemini adapter implements the provider interface in `server/ai-provider.ts`. Adding a provider for personal use requires its own supported scope and an explicit server-side route to it; Gemini accepts professional requests and a fixed connection test.

Google may use unpaid-service submissions to improve its products where the applicable terms allow it. Chat requests are stateless and raw messages are not retained as chat logs. Private action data stays in D1.

## Worker integration

Apply the repository migrations before using the Worker. Mount the default router behind authenticated owner middleware for memory and provider status. Mount `createAiRouter((request, env, ctx) => app.fetch(request, env, ctx))` for task, habit, challenge, goal, reminder and focus-session writes. The callback re-enters the same Worker routes and their normal auth, ownership and validation. A proposal claim prevents duplicate dispatch. Create routes use the proposal ID on Worker-internal requests, allowing reconciliation even when a write commits before the route returns an error. Study plans write their date-only tasks and settle the proposal in one D1 batch. All mutations require the same-origin `Origin` header and `X-Etzan-Request: 1`. Proposal expiry and memory update times use UTC epoch milliseconds.

Examples supported by the local parser include `create task: Read tomorrow`, `add habit: Walk after lunch`, `create goal: Finish the course`, `remind me to Read 2026-12-01 19:00`, `remember that I prefer short sessions`, and Arabic equivalents. The assistant can create tasks, habits, seven-day challenges, goals and reminders, and start a focus session. Additional workflows run inside Etzan:

- `Move my gym session to tomorrow`, `move "Gym" from 2026-12-01 to 2026-12-02` or `انقل النادي من اليوم إلى غداً` resolves an exact task title on the source date. The preview retains the task time and shows both dates. The normal task route applies schedule constraints on confirmation.
- `Create a Laravel interview study plan`, `study plan: Algorithms` or `ضع خطة دراسة: الخوارزميات` proposes dated tasks for baseline assessment, independent practice, and recall. The owner can change dates, titles, and durations before applying.
- `Schedule Quran revision 20 minutes for tomorrow` or `جدول مراجعة القرآن ٢٠ دقيقة في غداً` creates a duration-based revision in the Quran schedule. The domain pages handle passage-based reviews and notification settings.
- `Help me resist, I am stressed` or `ساعدني أقاوم عند التوتر` returns an immediate curated coping strategy and a five-minute recheck prompt. `log urge: Habit title | 8`, `log incident: Habit title | notes`, and `record check-in: Habit title | partial` propose the corresponding private domain writes. Arabic commands are `سجّل رغبة`, `سجّل حادثة` and `سجّل متابعة`. For an urge, intensity is optional and the trigger is inferred from recognized words.

Undo is available for an assistant-created memory entry until the proposal expires or the entry is edited. Plan and progress can include the current day's task counts computed inside Etzan. General study questions receive coaching. Confirmed study plans are visible as date-only tasks in the planner.

## Gemini configuration

- The Worker requires both a secret `GEMINI_API_KEY` and a nonsecret `GEMINI_MODEL`. Set `GEMINI_MODEL=gemini-3.1-flash-lite` for eligible projects. Its Standard free tier lists free text input and output and supports function calling and structured output. The Worker never switches models. [Google pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Model capabilities](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite)
- Google permits professional or business developer use and places regional, age and paid-service restrictions on API clients. Set `GEMINI_SCOPE=professional` only after confirming that the deployment and audience qualify under the current terms. The Worker requires this operator setting alongside the model and key before enabling Gemini. Leave it absent for a personal deployment or when eligibility is unresolved. Keep billing disabled for a free-tier project. Free-tier submissions may be used to improve Google products. [Google Gemini API terms](https://aistudio.google.com/docs/terms)
- The app budget defaults to 10 requests per UTC day; set `GEMINI_DAILY_LIMIT` from 1–15 to override it. Provider limits are project-specific and reset on a different clock. The API reports the app budget, provider 429 responses and status of the last check. Check the actual provider quota in AI Studio. [Gemini rate limits](https://aistudio.google.com/docs/rate-limits)
- No key, billing configuration or remote connection test is required for local mock verification.
