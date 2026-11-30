# Etzan | اتزان
## Master Product Specification & Autonomous Agent Execution Brief

**Document status:** Authoritative implementation reference  
**Project:** Private, Arabic-first, AI-powered personal life management and behavioral change web application  
**Lead agent:** Codex3 Astra  
**Critical-stage reviewer:** Claude Opus (Low)  
**Design reference:** `ETZAN-UI-REFERENCE.png` (attach or place next to this document)  
**Production target:** Cloudflare Workers + D1, targeting free-tier personal usage  
**Default timezone:** `Africa/Cairo`

> Build a powerful system internally, but make its daily user experience exceptionally simple. This product exists to improve my life, not to become another project that consumes my time.

This document supersedes earlier prompts, especially any earlier Laravel/VPS architecture. Implement the agreed features, test them, deploy the application to my Cloudflare account, and provide a working production URL and private login. Do not merely create a plan, mockup, or partial UI.

---

## 1. Agent orchestration and execution rules

You are **Codex3 Astra**, the lead architect, engineering manager, integration owner, and final quality reviewer. Coordinate the following actual available agent profiles:

| Agent | Primary responsibility | Expected deliverables |
|---|---|---|
| Codex3 Astra | Team lead, architecture, backend/AI coordination and hands-on backend/D1 engineering, integration, security, production deployment, final QA | Running integrated application, core backend delivery, release decision, test evidence, deployment and handover |
| AGY | Frontend lead and UI/UX | Reference-driven visual design, Arabic RTL dashboard, design tokens, reusable components and responsive layouts |
| AGY2 | Frontend implementation and visual QA | Habits, goals, planner, AI assistant, progress/settings interfaces, accessibility, interactive states and browser tests |
| Codex4 | Backend domain engineering | Habit/challenge engine, behavioral knowledge base, Quran revision, goals, analytics and domain tests |
| Codex5 — Sol 6.2 | AI engineering and backend integration | Gemini integration, function calling, structured output, context/memory, planning and coaching, AI tests |
| Claude Opus (Low) | Independent reviewer at critical engineering checkpoints | Architecture and contract review, security/privacy review, critical logic review, production readiness assessment |

**Ownership boundaries:** AGY and AGY2 jointly own frontend implementation and visual quality, with AGY leading the shared design system. Codex3 Astra, Codex4 and Codex5 — Sol 6.2 jointly own backend and AI implementation, led by Codex3 Astra. Codex3 Astra also owns core backend/D1 delivery (database migrations, authentication, scheduling, time tracking, APIs, email delivery and backend tests), delegating bounded implementation tasks to Codex4 and Codex5 as needed. Codex3 is the same lead profile, not an additional worker. Frontend agents consume agreed typed API contracts; backend agents provide the validated APIs and domain logic. Coordinate frontend AI chat components with Codex5 without duplicating AI business logic. Codex3 Astra remains the overall leader and integration owner; Claude Opus (Low) is a targeted reviewer, not a replacement leader or a runtime dependency.

**Mandatory Claude Opus (Low) review gates:** invoke the actual Claude Opus profile with Low effort (or the configured `claude opus low` profile) at important stages:

1. Before major implementation: review architecture, D1 schema, API contracts, module boundaries and free-tier design.
2. Before merging critical backend/AI changes: review authentication, authorization, habit recurrence, time tracking, AI tool permissions, memory privacy and prompt-injection risks.
3. Before production deployment: review database migrations, secret handling, email/cron reliability, timezone behavior, failure recovery and data preservation.
4. Before final handover: independently review test evidence, key user journeys, visual/UI acceptance findings and unresolved release risks.

Provide concise diffs, relevant context and concrete review questions. Record actual reviewer findings, fixes and verification evidence. Use additional Opus reviews for complex bugs or high-risk design decisions when warranted, not for routine edits. Do not send secrets or sensitive personal records to any reviewer. Do not silently substitute a different model or effort profile; if the requested profile or orchestration tool is unavailable, document the limitation and have Astra perform a fallback review, clearly labeled as such.

Prioritize using the remaining Codex3 quota for architecture, coordination, high-value backend implementation, integration and critical decisions. Delegate independent routine work to the other available agents to keep delivery moving. Monitor quota where observable; if Codex3 becomes unavailable, preserve a written handover of current state, pending tasks, decisions and test evidence and request approval before transferring leadership to another profile. Never bypass provider quota limits.

Confirm agent availability; if a profile or orchestration tool is unavailable, redistribute its work and report this honestly rather than simulating agent activity. Preserve the requested frontend/backend ownership split wherever the available capabilities permit.

Execution rules:

- Inspect the existing repository, toolchain, agent capabilities, Cloudflare authentication and any existing implementation before changing anything. Preserve relevant existing work.
- Establish shared API contracts, database ownership, UI conventions, migration ordering and acceptance criteria before parallel implementation.
- Use separate branches/worktrees or explicit file ownership to avoid conflicting changes. Codex3 Astra reviews diffs and integrates the modules.
- Maintain a concise task board with ownership, dependencies, status, tests and blockers. Record key architectural decisions in the repository.
- Work autonomously on routine technical decisions. Ask for my intervention only when credentials, external authorization, an unavoidable cost, or a genuinely consequential unresolved decision is required.
- Do not stop at planning. Implement, run, test, visually inspect, correct, deploy and verify the product.
- Never invent credentials, tool access, successful deployments, test results, research references, or completed agent work.
- Do not modify unrelated repositories, domains, Cloudflare resources or client projects. Do not activate paid services without my explicit approval.
- Prefer a small number of coherent modules over microservices, elaborate multi-agent infrastructure or unnecessary frameworks inside the application.

## 2. Product vision and success criteria

Etzan is a personal Life OS, habit tracker, behavioral change coach, daily planner, time tracker, goal manager and Quran memorization assistant. Gemini is an integrated personal assistant with controlled application tools, not simply an isolated chatbot.

My current goals are to regain control over my time, restore a consistent sleep and Quran routine, improve my physical activity, reduce unnecessary phone use, rebuild my independent programming ability, prepare for software engineering jobs, continue necessary freelance work, and maintain a balanced personal life.

The product should help me answer:

- What should I do now, what is due, and what is most important today?
- Am I building the habits I want and reducing the behaviors I want to avoid?
- What triggers my setbacks, and what practical action can I take right now?
- Where does my time actually go, and how can I use it more effectively?
- How much have I progressed in learning, memorization, exercise, sleep and other goals?
- How can I adjust my plan when my energy, deadlines or circumstances change?

**Success criteria:** daily management requires roughly 5–10 minutes or less, excluding optional focus sessions, AI conversations and actual activities; common check-ins take one click; the system is useful without AI; setbacks never erase historical progress; no compulsory gamification or overwhelming dashboard; all schedules, habits, targets and reminders are customizable. The goal is eventually to need less intervention as routines become stable, not to maximize time spent inside the app.

## 3. Scope and release priorities

The first release includes the complete core scope in sections 5–15: daily dashboard, schedule, tasks, habits, challenges, behavioral support, time tracking, goals, Quran learning, Gemini assistant, memory, reminders, reviews, reporting, settings, security and deployment.

Implement in vertical slices: first make the daily dashboard, habit check-ins, schedule and reminders usable; then integrate AI and goal-specific workflows; then add the remaining reports and behavioral features. Keep advanced controls progressively disclosed. Do not turn the release into a large enterprise product.

Future job discovery, LinkedIn integration, CV matching and application workflows are architectural extension points only, not part of this release. Native mobile apps and automatic monitoring/blocking of phone applications are not required. Clearly disclose any feature that remains incomplete; never label an unfinished flow as working.

## 4. Cloudflare-native architecture

Use the following stack unless an existing implementation makes a compatible alternative clearly preferable; explain any change.

| Layer | Technology |
|---|---|
| Frontend | React + TypeScript + Vite |
| Styling | Tailwind CSS and accessible reusable components |
| Backend | Hono on Cloudflare Workers, TypeScript |
| Database | Cloudflare D1, versioned SQL migrations |
| Static assets | Cloudflare Workers static assets or equivalent free-compatible deployment |
| Background scheduling | Cloudflare Cron Triggers, D1-backed job/outbox state |
| AI | Google Gemini API, configurable free-tier model |
| Email | Cloudflare-compatible SMTP transport or HTTPS email API |
| Charts | Lightweight chart library only where useful |
| Automated tests | Vitest, Workers-compatible integration tests, Playwright |
| Deployment | Wrangler CLI, HTTPS, initial workers.dev URL |
| Language/time | Arabic RTL by default, Africa/Cairo timezone |

Use a modular monolith and preferably a same-origin frontend/API deployment. No separate VPS, persistent Node server, PHP runtime, vector database or paid service is required. Optional PWA installation is welcome if simple; do not cache private records insecurely.

Suggested domain modules: auth, user/settings, schedule/tasks, habits/challenges, behavioral support, goals/Quran, time tracking, reminders/outbox, reviews/analytics, AI/memory, integrations. Use typed contracts and schema validation. Keep core business logic deterministic; AI proposes or interprets, while the application validates and executes.

Verify current Cloudflare and Gemini free-tier limits, deployment features, TCP/SMTP restrictions and pricing using official documentation at implementation time. Do not assume unlimited or permanently free service. Use bounded queries, pagination, indexes, efficient scheduled dispatch, and quota-aware AI calls. Do not enable paid plans without approval.

Suggested entities (adapt after design): users, sessions, preferences, goals, milestones, tasks, schedule blocks, recurrence rules, habits, habit occurrences/check-ins, challenges, behavior events, coping plans, automaticity assessments, time entries, focus sessions, Quran memorization units and reviews, reminders, delivery outbox/attempts, daily reviews, personal experiments, memory entries, AI conversations/tool proposals/audit, usage metrics. Keep relationships explicit and avoid storing redundant status counters as independent truth.

Store timestamps in UTC and evaluate local schedules in the configured IANA timezone. Handle daylight-saving transitions, local day boundaries and recurring occurrences consistently. Use migrations, uniqueness constraints and idempotency keys where appropriate. Keep development, test and production data separate.

## 5. Design and navigation

Use the supplied `ETZAN-UI-REFERENCE.png` as the main visual reference, not as an image pasted into the app. Recreate its overall calm visual identity and functional layout, with improvements to spacing, readability, accessibility and consistency. The reference contains illustrative dates, names and metrics; use actual application data, not hardcoded mock values.

Design language:

- Arabic-first RTL throughout: navigation, forms, tables, timelines, dialogs, alignment and mixed Arabic/English text. A readable Arabic typeface such as Cairo, Tajawal or another tested alternative; avoid unnecessarily bold text everywhere.
- Soft sage background, near-white content surfaces, dark readable text, restrained shadows, subtle borders, generous whitespace, and consistent typography. No loud gradients, oversized icons, crowded cards or excessive animations.
- No welcome hero image or greeting banner on the dashboard. No large AI assistant card on the dashboard. Provide direct navigation or a small quick-action entry to the AI instead.
- Reduce duplicated information; prioritize actionable information above decorative metrics. Use responsive layout and accessible contrast. Do not communicate meaning through color alone; use text, icons and status indicators.

Suggested semantic palette (adjust values to pass contrast checks):

| Meaning | Color | Starting token |
|---|---|---|
| Overall background | Light sage | `#E2EBE3` |
| Positive habits / success | Muted green | `#548268` |
| Unwanted behaviors / awareness | Muted terracotta | `#B87565` |
| Schedule / time | Soft blue | `#6085A6` |
| Learning / focus | Muted lavender | `#8975A9` |
| Reminders / attention | Warm amber | `#B68A4D` |
| Secondary / inactive | Neutral gray | `#737B80` |

Use muted tints for surfaces and sufficiently dark foregrounds for text. Reserve stronger red for genuine errors or urgent warnings. An unwanted habit's avoidance success is still a success, not an error. Consistent colors support recognition, visual hierarchy and reduced search effort; do not claim that individual colors guarantee specific psychological effects. Validate contrast against WCAG AA targets where applicable.

Main navigation:

1. **الرئيسية — Today:** actionable daily overview.
2. **جدولي — Schedule:** day/week calendar, tasks, time blocks and focus sessions.
3. **عاداتي — Habits:** positive and unwanted habits, challenges, history and behavioral tools.
4. **أهدافي — Goals:** Quran, programming, fitness and customizable life goals.
5. **مساعدي الذكي — AI Assistant:** conversations, plans, proposed actions and coaching.
6. **تطوري — Progress:** time, habits, goals, reviews, experiments and insights.
7. **الإعدادات — Settings:** account, preferences, reminders, memory and integration status.

Keep desktop navigation compact and mobile navigation usable. Avoid creating a top-level page for every minor feature. The UI must be fully functional at common desktop, tablet and phone sizes, with keyboard operation, accessible labels and sensible loading, empty, error and success states.

## 6. Home dashboard: daily action center

The dashboard is the most important screen. It is for quick action, not a collection of reports.

- Date selector, today shortcut and quick add for task/habit/reminder.
- Current activity, next activity and today's chronological schedule, including fixed blocks and flexible tasks. Show due time, duration, state and a quick start/check action as appropriate.
- Separate visual distinction for overdue, due now, upcoming, complete and postponed items. Do not mark a future habit or full-day abstinence as complete automatically.
- Three most important priorities, editable and quick to complete.
- Positive habit check-ins and unwanted-habit avoidance check-ins, grouped with their semantic colors; one-click check when possible, lightweight quantity/duration input when needed.
- Upcoming reminders and important deadlines; quick snooze or dismiss where relevant.
- Compact current challenge progress (e.g. day 3 of 7); allow direct daily check-in.
- Quick focus-session start/resume when relevant.
- Compact daily/weekly progress, not several redundant scorecards. Move detailed analytics to Progress.

Schedule, task, goal and habit completion must share the same underlying records/links. Completing a linked activity from the dashboard must update its other views without duplicate logs. Use actual counts and consistent denominators; do not manufacture a concentration score or streak. Make empty states useful for a new account.

## 7. Schedule, tasks and intelligent planning

Support custom one-time and recurring tasks, deadlines, priorities, notes, duration, fixed commitments, flexible blocks, availability, dependencies when useful, and date/time editing. Provide day/week views, move/reschedule, postpone, skip and complete actions. Preserve history of changed plans where relevant.

Support configurable day templates and three optional daily modes: minimum-effort, balanced, high-energy. The user can choose or request a proposed mode based on energy and available time. Preserve sleep, rest, personal time, fixed commitments and important deadlines. Do not automatically fill every free minute. Avoid overlaps, allow buffers, and surface conflicts before saving. Respect explicitly permitted downtime within fixed blocks.

Planning supports natural language via Gemini, with preview, user approval for consequential changes, undo when practical, and manual alternatives. Provide a deterministic fallback for templates, priorities and recurrence when AI is offline.

## 8. Habit tracking and challenges (core feature)

### 8.1 Creation and tracking

Allow any user-defined habit, not just preset examples. Types: build a positive habit, reduce an unwanted behavior, abstain from an unwanted behavior, maintain an established habit, and temporary challenge.

Support configurable daily, weekly, selected weekdays and other practical recurring schedules; start/end dates or ongoing duration; reminders; success criteria; unit/target; minimum viable action; optional context cue, alternative behavior and personal reward; planned rest days; pause, resume, edit, archive and delete with confirmation. Changes to schedules and targets must not rewrite historical results. Support daily/weekly goals and durations such as 7, 30, 66 or 90 days as optional tracking periods, not guaranteed habit-formation deadlines.

Tracking modes: yes/no, minutes/hours, quantity, frequency, upper/lower limits and abstinence. For example, Quran pages or verses, programming minutes, gym sessions per week, bedtime, number of phone-use incidents, or daily minutes of unnecessary phone use. Allow manual and linked time-entry recording. Record actual values, occurrence date and optional notes.

Explicitly distinguish success, partial completion, missed/failed, not yet recorded, upcoming, skipped/excused and scheduled rest days. Do not count missing or future data as a recorded failure, and do not count rest days against success. Explain denominators for rates. Allow correcting historical entries and record timestamps. Provide history, weekly calendar, heatmap, streaks, best streak, completion rate, target trends and challenge progress. Streaks are optional supporting metrics, not a punishment mechanism.

### 8.2 Behavioral change and unwanted habits

Provide a guided setup for the behavior to change, motivation, triggers, typical context, baseline frequency/duration, desired goal, environmental changes, replacement behavior and an if-then coping plan. Support both gradual reduction and abstinence according to user choice and suitability.

Example: avoid unnecessary phone use for seven days; essential calls and agreed necessities remain allowed. Set the daily review time, log incidents/minutes and contexts, keep the phone away from the study area, disable nonessential notifications, replace scrolling with reading or walking. A normal web app cannot monitor other phone apps or physically block their usage; tracking is manual unless a future explicitly authorized integration supports it.

A prominent quick action **ساعدني أقاوم العادة** lets the user select a trigger (boredom, stress, fatigue, avoidance, other), optionally log urge intensity and receive a practical immediate coping strategy. Offer short delays, environmental changes, alternative actions and a follow-up check-in. This action should work with local curated rules even if Gemini is unavailable. Do not require a long chat or send sensitive habit labels/incident notes to the free Gemini API.

Support incident recording, urge/trigger history, frequency and duration trends, recovery time after a setback, and a nonjudgmental recovery plan. A missed day must never delete prior progress. Encourage return to the next feasible action rather than restarting the entire journey. Do not offer diagnosis or substitute for clinical care for serious addiction or harmful behavior.

### 8.3 Habit formation and maintenance

Track two distinct concepts: observed adherence and self-reported automaticity. Use a brief optional periodic assessment of whether the behavior starts naturally, requires deliberate effort, or depends on reminders. Prefer a verified validated measure (e.g. research on the Self-Report Behavioral Automaticity Index) if licensing and source allow; otherwise explicitly label a custom reflection as nonvalidated. Do not derive automaticity from streak length or invent percentages. Show honest trends only from actual responses.

The habit engine may suggest adjustment, a smaller target, a better cue, or maintenance mode with fewer reminders when the user's data and feedback support it. Do not automatically conclude that a habit is formed on day 21, 66 or any fixed day. Maintenance and reminder changes remain under user control.

## 9. Evidence-based behavioral knowledge base

Codex4 (backend domain engineering), with Codex5 for AI integration and AGY/AGY2 for its frontend presentation, should build a small, curated, locally stored library of practical strategies grounded in credible peer-reviewed research and systematic reviews. Verify sources, dates, titles, DOI/URL and limitations. Use official or scholarly sources instead of unverified motivational articles. A strategy entry should include purpose, applicable behavior, practical steps, contraindications/limitations where relevant, and source identifiers. Display sources in a lightweight expandable view, not as clutter on the dashboard.

Include:

| Technique | Product application |
|---|---|
| Stable contextual cues / habit stacking | Link Quran review to an existing routine such as after Fajr, if the user chooses |
| Implementation intentions | If a specific obstacle occurs, perform a specific alternative action |
| Stimulus control / environmental design | Reduce exposure to triggers and make desired behaviors easier |
| Behavior substitution | Replace unnecessary scrolling with a chosen alternative |
| Graded tasks | Start with a manageable minimum and increase gradually |
| Self-monitoring | Track actual behavior, context and progress |
| Positive reinforcement | Optional meaningful reward and supportive feedback |
| Coping planning and relapse prevention | Prepare for difficult situations and resume after setbacks |
| Active recall and spaced repetition | Learning and Quran review workflows |
| Goal setting and time blocking | Realistic targets and available time blocks |

Research starting points to verify: Lally et al. on real-world habit formation; Gardner et al. on automaticity measurement; Gollwitzer and Sheeran on implementation intentions; systematic reviews on habit formation and behavior-change techniques; research on retrieval practice and distributed practice. Do not fabricate citations or imply that every technique works equally well for everyone. Gemini may select and tailor approved strategies, but must not invent scientific facts. Local rules and curated guidance should remain usable without AI.

## 10. Time tracking and focus sessions

Provide start/pause/resume/stop timer, manually entered intervals, editable categories, optional focus/break durations, linked task/goal/habit, current timer recovery after refresh, and history. Store actual timestamps rather than relying on frontend interval ticks. Handle browser closure and interrupted sessions with appropriate recovery or user confirmation.

Reports: daily/weekly/monthly category totals, planned versus actual, study and work hours, unallocated time, and trends. Detect and resolve overlaps. A fixed work commitment can contain an authorized study session; report the time as allocated to the study session within the parent commitment, not as two extra hours in the daily total. Distinguish calendar reservation from recorded activity. Never assume unrecorded time was wasted or productive. Ensure all 24-hour breakdowns reconcile to the actual local day length, including DST where relevant.

## 11. Goals and personal life areas

Allow arbitrary life areas, goals, measurable targets, milestones, linked habits/tasks, schedules, deadlines and progress. Templates should be optional and editable, not hardcoded obligations.

### Quran memorization and revision

- Dedicated workflow under Goals, with quick access to due reviews on Today.
- Choose Surah/Ayah ranges, pages (with explicit mushaf edition if page data is used), or study duration; record new memorization and old revision separately.
- Record memorization units, date, revision history and self-rated recall quality; create a due-review queue.
- Use active recall and adaptive spaced repetition. A configurable starting schedule may be 1, 3, 7, 14 and 30 days, shortened or lengthened based on recall quality; it is a practical default rather than a guaranteed scientific optimum.
- Allow manual correction, reschedule and reminders. Do not generate Quran verses with AI. If displaying verses or page metadata, use verified Quran data and preserve the exact text.
- Track actual Quran progress without assuming a quantity or forcing a memorization target.

### Programming and career development

- Personalized study roadmaps, skill areas, topics, checkpoints and review sessions.
- Track study time, independent coding practice, problem solving, interview preparation, and skill gaps the user enters.
- AI can propose realistic learning plans and mock interview prompts; distinguish independent work from AI-assisted work if the user chooses to track it.
- No automated external job discovery or applications in this release.

### Health, exercise and sleep

- Gym schedule and sessions per week, optional exercise/activity records, weight if the user elects to record it, sleep and wake times, duration, energy and focus self-ratings.
- Encourage sustainable routines and rest. No diagnosis, extreme exercise or health promises. Health and other sensitive records stay out of free-tier Gemini requests.

### Work and personal time

- Freelance project tasks, deadlines and work sessions; optional organization/company-building goals.
- Fixed government work and explicitly permitted study time within it.
- Personal relationships, family, rest and social time as configurable commitments, without requiring private relationship information.

## 12. Gemini AI assistant and personal memory

### 12.1 Integration

Integrate the real Gemini API server-side. Check official Google AI documentation for the current available free-tier models, supported structured output/function calling features, limits, pricing and data-use terms before choosing the default. Do not hardcode a potentially obsolete model ID. Use environment configuration such as `GEMINI_API_KEY` (Worker secret) and `GEMINI_MODEL` (nonsecret configuration). Provide connection status, test connection, request count/quota status when obtainable, timeout handling, bounded retries/backoff, response validation and a manual fallback. Never silently switch to a paid model. Use cached or deterministic responses for repetitive tasks where appropriate. Target low request volume (roughly 5–15 calls/day as a configurable budget, not a guaranteed provider allowance).

I will provide the API key when requested during integration. Continue developing and testing with a mock provider until then. Ask me to enter secrets securely (e.g. Wrangler secret prompt), not into source files, screenshots or logs.

### 12.2 AI capabilities

The assistant understands natural-language Arabic and English and may propose:

- Creating, editing and tracking habits, challenges, coping plans, tasks, goals and reminders.
- Daily/weekly plans, schedule revisions, prioritization and minimum-effort alternatives.
- Study roadmaps, learning tasks, interview practice and Quran memorization/revision scheduling without generating Quranic text.
- Habit analysis, trigger patterns, behavior alternatives and recovery strategies using the curated knowledge base.
- Time and progress analysis, useful next actions, weekly reviews and adjustments.
- Personal memory updates with explicit user visibility and approval.

Examples: “Remind me every evening to check my seven-day phone challenge”; “I have two free hours during work”; “I am tired today, simplify my plan”; “Create a Laravel interview study plan”; “Move my gym session to tomorrow”; “How did my habits change this week?”

The assistant must be able to propose actual actions in the application, not merely generate prose. Display a concise preview of proposed changes and require approval for significant changes, deletions, memory edits, bulk edits, privacy-sensitive or other consequential operations. Provide undo where practical. Routine low-risk actions may be executed only within clearly authorized application rules, and must be logged.

### 12.3 Controlled tool layer

Expose typed, allowlisted tools, e.g.:

```text
get_today_plan, get_available_time, get_progress, get_habits,
create_habit, update_habit, create_challenge, log_habit_progress,
log_behavior_incident, propose_coping_plan, create_task, update_task,
create_goal, create_reminder, generate_daily_plan, reschedule_activity,
start_focus_session, analyze_time, analyze_habits, generate_study_plan,
schedule_quran_review, propose_memory_update
```

Validate every tool argument, authorization, ownership, timezone and business constraint on the backend. Separate proposal from commit, use idempotency for retried requests, and ensure confirmation cannot be bypassed by model output. Do not expose unrestricted SQL, arbitrary shell, browser automation, raw secret access or unrestricted network tools to the model. Treat model output and retrieved text as untrusted; resist prompt injection. No external job submission or other future agent actions now.

### 12.4 Personal memory and privacy

Store editable long-term context in D1: preferences, availability, general goals, routines, skill areas, constraints and relevant progress. Allow viewing, editing, deleting, disabling and exporting memory. Retrieve only the minimal relevant context per request; no vector database required. Keep private notes and sensitive records in a local-to-the-application data path (D1, not sent to Gemini). D1 is cloud-hosted, not a local device database; communicate this accurately.

Free-tier Gemini data-use terms may allow submitted content to be used for service improvement. Verify current terms. Do not send private journals, sensitive personal details, health records, religious/private relationship context, sensitive unwanted-habit details, client secrets, email credentials or identifiers unnecessarily. Classify records and implement an outbound context allowlist, redaction, user-visible controls and tests. Where an analysis concerns sensitive context, use local deterministic logic or generic anonymized abstractions only if safe; do not assume removing a name is sufficient. The core sensitive workflows must remain available without any AI request. Do not store raw sensitive prompts/responses in logs. Clearly communicate which requests leave the application.

## 13. Reminders and email automation

I will provide sending-email configuration, the recipient email for reminders and the preferred login email. These may be different addresses. Ask for the required values only when ready, and guide secure secret entry. Do not request the primary email account password; use an app password or a supported provider API key.

Support one-time and recurring reminders, multiple reminders per activity, before-event reminders, conditional reminders for incomplete activities, due habit check-ins, challenges, Quran revision, gym/study sessions, deadlines, morning plan, evening review, weekly summary and optional monthly review. Allow custom message/time/repeat/conditions, quiet hours, snooze, pause, cancel, dismiss and disabling categories. Keep notification volume low; summaries and detailed emails are opt-in/configurable. Do not remind for completed items when the configured condition excludes them. Avoid sensitive habit or personal details in email subjects/bodies by default.

Provider abstraction should support a verified Worker-compatible delivery method. Potential config (depending on selected provider):

```dotenv
SMTP_HOST=
SMTP_PORT=
SMTP_USERNAME=
SMTP_PASSWORD=
SMTP_ENCRYPTION=
EMAIL_API_KEY=
MAIL_FROM_ADDRESS=
MAIL_FROM_NAME=Etzan
REMINDER_RECIPIENT_EMAIL=
```

Do not assume SMTP libraries designed for Node sockets work in Workers. Verify the supplied provider's supported ports, TLS and Worker compatibility; outbound port 25 restrictions and provider authentication must be considered. If the supplied SMTP cannot work reliably, offer a compatible HTTPS email API with verified free-tier requirements and sender verification. No paid provider or external proxy without approval. Keep credentials in Worker secrets, recipient/preferences in protected settings as appropriate, and use a fake transport in test environments.

Use Cron Triggers to scan due jobs efficiently and a durable D1 outbox with due timestamps, status, attempts, next retry, deduplication key and provider message ID if available. Choose a cadence appropriate to the verified free-tier budget and explain timing tolerance. Use atomic claims or equivalent concurrency control, bounded batches, retry/backoff and recovery of stale claims. Avoid duplicate sends; acknowledge that external provider behavior can prevent absolute exactly-once guarantees, and use provider idempotency where available. Re-evaluate cancellation/completion and quiet-hour conditions immediately before sending. Handle DST, missed cron runs, expired reminders and failures transparently. Show delivery history with queued/sent/failed states; “sent” means provider accepted it, not guaranteed inbox placement.

Reminders must work while browser and laptop are closed. Routine reminders and summaries should not require an AI call. Test actual email delivery to my approved recipient and verify a scheduled reminder from the deployed Worker, not merely a manual test endpoint. Report any provider, sender verification, quota or delivery limitation honestly.

## 14. Reviews, progress and personal experiments

Offer a short optional daily review: completed work, sleep duration, energy and focus (self-rated), setbacks, optional note, and one priority for tomorrow. Keep it roughly 2–3 minutes and avoid redundant entry. Weekly review summarizes actual activity, habit adherence/reduction, time distribution, goal progress, difficulties, and one or two actionable adjustments. Monthly review is optional.

Provide compact charts and filters for day/week/month/custom date ranges. Include adherence vs. target, positive-habit consistency, unwanted-habit frequency/duration, recovery after setbacks, Quran progress and due reviews, study hours, gym consistency, sleep and energy patterns. Clearly mark missing data and self-reported metrics. Never fabricate sample analytics in production, claim a causal link from observational data, or present a focus score unless measured.

Optional simple personal experiments: choose a question, duration, one change and a metric (e.g. studying morning vs evening, exercising and self-rated energy, reducing phone time and focus). Record baseline and comparison with sample counts; warn about confounding, missing data and small samples. Use results to propose reasonable next experiments, not medical or causal conclusions. Keep sensitive experiment data out of the free-tier AI API.

## 15. Initial optional configuration and everyday use

Offer editable starter templates based on my current situation; let me accept, modify or remove them. Do not seed fake historical check-ins, achievements or analytics into my production account.

- Government job 08:00–14:00, with weekday pattern editable; permitted downtime can be allocated to study. Do not assume all six hours are available or the job has no responsibilities.
- Quran memorization and revision; morning routine and sleep consistency.
- Programming study and interview preparation, with a goal of independent software engineering ability and a suitable job.
- Freelance work and deadlines, optional future agency-building tasks.
- Gym around three sessions/week initially, with rest days and editable times.
- Reducing unnecessary phone use: optional seven-day challenge allowing essential use.
- Family/relationship time, rest and personal activities.

Suggested flow: morning (two minutes) review today's schedule and priorities; during the day check off actions and optionally run timers; evening (three minutes) review habits/challenges and tomorrow's priorities; weekly (roughly ten minutes) review trends and approve changes. Encourage starting with a manageable number of habits, rather than enforcing a rigid limit. Everything should be editable and usable without AI.

## 16. Account, settings, security and data ownership

Private single-user mode by default. No public registration, no public access to personal pages or APIs, and no shared default accounts. Create one owner account through a secure one-time provisioning flow. I will supply my preferred login email; provide a strong temporary password or single-use setup link securely and require password change/set-up on first use. Never store plaintext passwords or send passwords in insecure logs or commit history. Implement password change and a safe recovery flow (verified email token or documented authenticated owner recovery) with expiration, single-use tokens and rate limits. Avoid an unauthenticated bootstrap or recovery endpoint after provisioning.

Use a Workers-compatible password-hashing approach with current secure parameters and tested CPU usage. Secure session cookies (HttpOnly, Secure, SameSite as appropriate), session expiry/revocation, CSRF protection for state-changing cookie-authenticated requests, authorization, server-side validation, rate limits, XSS/SQL-injection prevention, security headers and sanitized logs. Verify authorization for every API, not just frontend routes. Protect secrets in Worker bindings. Never expose keys, provider credentials, recovery tokens or password hashes to clients or AI.

Settings should offer account/password management, timezone, language/preferences, notification categories and quiet hours, recipient email, provider connection status (not raw credentials), test email, Gemini model and connection/usage status, test AI connection, memory privacy controls, data export, backup and recovery guidance. Allow recipient changes securely. Distinguish Not Configured, Connected and Error states, with useful recovery instructions.

Provide JSON/CSV export of personal records where useful, and D1 backup/restore instructions using verified platform capabilities. Test restoration into a nonproduction environment. Future deployments must preserve user data and must never reseed or reset production. Before risky migrations, prepare a backup and rollback/recovery plan. Document data retention and deletion options. Do not pretend D1 is encrypted end-to-end or local-only; document actual storage protections and avoid logging sensitive data.

## 17. Future career agent (extension points only)

Keep provider and tool interfaces extensible for later:

- Job discovery using permitted APIs, feeds or authorized sources, including LinkedIn where supported and permitted.
- CV/portfolio analysis, job matching, skill-gap detection and learning-plan updates.
- Customized cover letters, interview preparation and application tracking.
- User-approved application actions, reply tracking and calendar integrations.

Do not build scraping, automated LinkedIn logins, unauthorized access or auto-applications now. Do not assume Gemini has web access or can submit applications by itself. Future integrations require separate authorization, platform compliance, privacy controls and a review/confirmation flow. No credentials for external job platforms are needed for the first release.

## 18. Testing and acceptance criteria

Each agent must test its own module; AGY and AGY2 own frontend/browser/visual QA, the Codex agents own backend and AI tests, and Codex3 Astra owns integrated quality. Obtain the required independent Claude Opus (Low) reviews at the critical gates defined in section 1. Run lint, type checking, unit and integration tests, build and Playwright (or an equivalent real browser tool). Test actual behavior, not only static screenshots. Use fake clocks/provider stubs where necessary and separate real integration smoke tests after credentials are available.

| Area | Minimum acceptance evidence |
|---|---|
| Authentication | Unauthenticated private routes rejected; login/logout, password change, recovery, rate limiting and session security work |
| Dashboard | Due/overdue/upcoming states correct; quick check-ins update all linked views; no duplicate completion; real metrics |
| Schedule | Recurrence, conflicts, rescheduling, fixed/child availability, timezone and DST tests |
| Habits | All core tracking types, weekly goals, partial/missed/rest/unrecorded days, edit/archive, correct history and denominators |
| Challenges | Start/end, daily checks, allowed exceptions, progress and setback recovery without loss of history |
| Behavioral tools | Trigger/urge/incident logging, local quick coping support, automaticity self-report and maintenance suggestions |
| Time | Timers survive refresh, pause/resume, manual corrections, overlaps and nested work/study without double-counting |
| Goals/Quran | Create milestones, track units, due reviews, adaptive review schedule, no generated Quran text |
| AI | Mock and real requests, schema validation, tool allowlist, approval/undo, injection tests, memory privacy, free-quota errors and fallback |
| Email | Safe mock tests, actual provider acceptance and recipient confirmation, recurrence, retries, dedupe, snooze, quiet hours, completion suppression |
| Cron | Deployed scheduled reminder fires without a browser session; evidence of execution, delivery timing and failure handling |
| Persistence | Migrations, production data retained across deploy, export and restore test |
| UI | Arabic RTL, real browser screenshots, desktop/tablet/mobile, readable contrasts, keyboard controls and no broken interactions |
| Reliability | Network failures, empty states, invalid inputs, concurrency and reasonable free-tier resource usage |

Visually inspect the actual application at representative sizes and compare against the supplied reference. Correct crowded layouts, repeated cards, inconsistent semantic colors, inaccurate Arabic, bad RTL alignment and contrast issues. Verify common daily interactions are easy to reach and do not demand excessive data entry. Do not call unexecuted tests passed; distinguish mock coverage, local integration and production evidence.

## 19. Cloudflare production deployment

After implementation, local testing and the Claude Opus (Low) pre-production review gate in section 1, deploy the actual app to my Cloudflare account. Resolve critical findings before deploying.

1. Inspect existing Wrangler auth/account context. If needed, ask me to run/authorize `npx wrangler login` (or use an explicitly authorized scoped token). Do not print tokens or access unrelated projects.
2. Choose an available app-specific Worker name (prefer `etzan`) and D1 database name (prefer `etzan-production`). Confirm account/resource identity to avoid collisions; never overwrite unrelated resources.
3. Provision production D1, configure bindings, apply versioned migrations, set timezone/default configuration, provision the private owner account securely and configure static asset routing.
4. Configure Worker secrets through a secure prompt (`wrangler secret put ...` or equivalent); never commit `.env` secrets. Include `.dev.vars.example` or `.env.example` with placeholders only, plus `.gitignore` safeguards.
5. Configure Gemini, selected email provider, sender and reminder recipient; run actual connection tests after I supply credentials. Keep independent features working while waiting for credentials.
6. Configure Cron Triggers, D1-backed dispatch and logging. Verify free-tier implications before choosing cadence; use HTTPS and a free `workers.dev` URL initially. A custom domain is optional later.
7. Deploy with Wrangler. Verify public login page, authorization, authenticated flows, persistence, real AI request, authorized real email, actual cron-triggered reminder and responsive UI on production. If credentials or authorization are missing, report deployment/integration blockers explicitly rather than inventing success.
8. Document safe update commands, backups, migration recovery, service costs and limits. Do not reset database on redeployment or inject test records into real history. Remove temporary test reminders/accounts after verification with care.

Target zero recurring cost within verified free-tier quotas. Email provider and model limits may differ; disclose required sender verification, possible domain requirements, timing tolerance, and actual cost assumptions. Never purchase or activate paid infrastructure without my permission.

## 20. Credentials and owner intervention

I will supply the following when required. Do not make these blockers for unrelated development:

| Input | Handling |
|---|---|
| Cloudflare account authorization | Existing Wrangler auth or owner-authorized login/scoped credential |
| Gemini API key | Worker secret, entered through secure configuration; never returned in UI |
| Email sending settings | Supported SMTP app password or email API token; secret storage |
| Reminder recipient email | User-controlled private setting; verify with authorized test delivery |
| Login email | Private owner account identifier |
| Login password | Secure bootstrap/set-password flow, not a source-code literal |

Prefer requesting these together at the integration/deployment stage with exact instructions. Do not ask me for my primary mailbox password. Do not request unrelated client credentials, LinkedIn credentials or payment information. Continue all independent implementation and tests while awaiting external access.

## 21. Final delivery checklist and report

Codex3 Astra must provide a concise, factual handover including:

- Live HTTPS production URL, owner login email and secure initial password/setup instructions.
- Actual Worker name, D1 database name, account/deployment context and source repository/branch or code location.
- Implemented features mapped to this specification, and clearly identified partial or missing features.
- Gemini model/configuration/connection status, email provider and sender/recipient test status (no secrets), Cron Trigger status and actual scheduled reminder evidence.
- Test commands, executed results, failures if any, browser screenshots or evidence, and production smoke-test results. Include agent ownership and the actual Claude Opus (Low) review checkpoints, findings, resolutions and any unavailable-profile limitations.
- Architecture overview, database schema/migration notes, development startup commands, build/deploy/update commands, and safe secret configuration instructions.
- Backup/export/restore instructions, security/privacy choices, known limitations, expected free-tier usage and monthly cost assumptions.
- Future extension points, especially the career agent, without claiming those future features already exist.

**Definition of done:** I can open the real deployed URL, securely sign in, customize my schedule and habits, check off today's actions, track time and challenges, review Quran memorization, ask the actual Gemini assistant to propose an action, receive an actual scheduled reminder with the browser closed, view my real progress, and retain my records after deployment updates. All major flows are tested. External integrations that cannot be verified must be clearly marked as blocked, not complete.

**Final principle:** optimize for a calm, sustainable daily routine. Prefer one useful action over five decorative statistics. Build the application so it helps me spend less time organizing and more time living, learning and following through.
