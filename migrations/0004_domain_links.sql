-- Preserve the habit association of a completed task occurrence independently of later task edits.
ALTER TABLE task_occurrences ADD COLUMN habitId TEXT;
UPDATE task_occurrences
SET habitId = (SELECT habitId FROM tasks WHERE tasks.id = task_occurrences.taskId)
WHERE status = 'complete';
CREATE INDEX task_occurrences_habit_date
ON task_occurrences(habitId, coalesce(newDate, date))
WHERE status = 'complete' AND habitId IS NOT NULL;
CREATE INDEX time_entries_habit ON time_entries(habitId) WHERE habitId IS NOT NULL;

-- Keep the schedule instant so core snoozes can be distinguished from domain edits.
ALTER TABLE reminders ADD COLUMN domainDue INTEGER;
