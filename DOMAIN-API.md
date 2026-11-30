# Domain API

All routes are relative to /api/domain and use the authenticated single-owner database.
Responses use {data: ...}. Errors use {error: "message"}. IDs are UUID strings.
Dates use YYYY-MM-DD in the owner's local calendar.

| Route | Method | Input |
|---|---|---|
| /habits | GET, POST | title, type (build/reduce/abstain/maintain/challenge), startDate, optional endDate, frequency (daily/weekly/weekdays), weekdays and restDays (0 Sunday through 6 Saturday), mode (boolean/minutes/hours/quantity/frequency/upper/lower/abstinence), target, unit, minimum, cue, replacement, reward, reminder, behaviorPlan |
| /habits/:id | GET, PATCH, DELETE | PATCH accepts habit fields plus state (active/paused/archived). Schedule and target changes take effect tomorrow by default. Supply effectiveDate to schedule a future change. DELETE requires ?confirm=true |
| /habits/:id/entries/:date | PUT, DELETE | Numeric value or status (success/partial/failed/skipped), optional notes and timeEntryId. For weekly habits use any day of the week. |
| /habits/:id/history?from=&to= | GET | Returns periods, statuses, targets, recorded-only completion rate, streaks and counts |
| /knowledge | GET | Curated strategies with references |
| /resist | POST | trigger (boredom/stress/fatigue/avoidance/other), optional habitId and intensity (0–10). Returns strategy and check-in delay |
| /quran/due?date= | GET | Quran records due by date |
| /quran/:id/revisions | POST | date, recall (0–3), optional minutes and notes |
| /progress?from=&to= | GET | Raw measured series and habit summaries for the range |
| /experiments/:id/results | GET | Baseline and comparison means and sample counts |

The resources below share GET/POST /:resource and GET/PATCH/DELETE /:resource/:id.
List filters include from, to and habitId. Responses include id, createdAt and updatedAt.
DELETE requires ?confirm=true. Writes accept the listed fields.

| Resource | Fields |
|---|---|
| areas | title |
| goals | title, areaId, target, value, unit, deadline, milestones, habitIds, taskIds, schedule |
| incidents | habitId, date, optional frequency, minutes, context, notes, occurredAt, recoveredAt |
| urges | habitId, date, trigger, intensity, followUp |
| automaticity | habitId, date, optional rating (1–5), notes. Custom reflection, nonvalidated |
| quran | date, unit (ayah/page/duration), surah/startAyah/endAyah or edition/startPage/endPage or minutes, kind (memorization/revision), optional intervals (days), dueDate, reminder, goalId |
| study | date, topic, minutes, optional goalId, kind, independent, skillGap, checkpoint |
| health | date, kind (gym/activity/sleep/weight), optional minutes, sleepAt, wakeAt, energy, focus, weight |
| reviews | date, optional period (daily/weekly/monthly), completedWork, sleepMinutes, energy, focus, setbacks, notes, tomorrowPriority, adjustments |
| experiments | title, question, change, metric, startDate, endDate, baseline and comparison (arrays of numbers) |

Core task/time associations use opaque string IDs owned by their respective modules.

The date defaults use the time zone from core settings. Weekly periods begin on Monday, and weekly schedule changes normally take effect at the next Monday boundary. History reports scheduled and elapsed period counts for challenge views.

A duration check-in with timeEntryId calculates its value from the completed core time segments within that local tracking period. This saves a snapshot that can be corrected by submitting the check-in again.

Quran revision responses include revisions with IDs, timestamps and recall ratings. PATCH /quran/:id/revisions/:revisionId corrects a revision. DELETE on that path requires ?confirm=true and recalculates the next due date. A conflicting edit returns 409.

Progress includes timeDistribution rows with date, category, goalId and minutes derived from completed core segments, split at owner-local midnight. Habit summaries may include a suggestedStrategyId from /knowledge when the selected history has sufficient recorded check-ins.

Set `reminder` to a local clock time in `HH:mm`. Send `null` or `false` to turn it off. Habit reminders use the effective schedule and, for weekly habits, the first tracking day of the week. Quran reminders follow the current revision due date. The scheduled worker creates occurrences in the core reminder queue. It rechecks the domain record and incomplete condition before delivery. Core snooze, pause and dismissal apply to individual reminder occurrences.

A completed core task linked through `habitId` supplies a boolean check-in. A stopped core timer or a manual time entry linked through `habitId` supplies duration from its completed segments. These appear in history as `entry.source` of `task` or `time`. One explicit habit entry takes precedence per tracking period. Reopening a task removes its inferred completion. Editing or archiving the task preserves the habit association on previously completed occurrences.

Habit GET endpoints accept `?date=YYYY-MM-DD` and default to the owner's current date. They return the effective version and its `effectiveDate`; before tracking starts they show the initial planned version. A duration check-in atomically assigns an unlinked time entry to its habit. Quran date or interval edits recalculate the due date from saved revisions unless the request supplies an explicit due date. Domain writes accept the documented fields.
