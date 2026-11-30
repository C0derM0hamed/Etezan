import { Temporal } from '@js-temporal/polyfill'
import { clock, local, midnight, nextDay, rows } from './util'
import { HTTPException } from 'hono/http-exception'

export const weekday = (day: string) => new Date(day).getUTCDay()
export const week = (day: string) => nextDay(day, -((weekday(day) + 6) % 7))

type Data = Record<string, unknown>

export function tracksDay(config: Data, day: string) {
  const dayOfWeek = weekday(day)
  return config.state === 'active' && day >= String(config.startDate)
    && (!config.endDate || day <= String(config.endDate))
    && !(config.restDays as number[] | undefined)?.includes(dayOfWeek)
    && (config.frequency !== 'weekdays' || (config.weekdays as number[]).includes(dayOfWeek))
}

export function validateReminder(value: unknown, previous?: unknown) {
  if (value !== previous && value != null && value !== false && !clock.safeParse(value).success) {
    throw new HTTPException(400, { message: 'Use a reminder time in HH:mm format' })
  }
}

export function groupByHabit<T extends { habitId: string }>(rows: T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.habitId)
    if (group) group.push(row)
    else groups.set(row.habitId, [row])
  }
  return groups
}

export async function loadLinkedActivity(db: D1Database, habitIds: string[], from: string, to: string, zone: string) {
  const ids = JSON.stringify(habitIds)
  const [tasks, segments] = await db.batch([
    db.prepare(`SELECT habitId, coalesce(newDate,date) AS day FROM task_occurrences
      WHERE habitId IN (SELECT value FROM json_each(?))
      AND status='complete' AND coalesce(newDate,date) BETWEEN ? AND ?`).bind(ids, from, to),
    db.prepare(`SELECT t.habitId,s.start,s.end FROM time_entries t JOIN time_segments s ON s.entryId=t.id
      WHERE t.habitId IN (SELECT value FROM json_each(?)) AND t.status='stopped' AND s.start<? AND s.end>?`)
      .bind(ids, midnight(nextDay(to), zone), midnight(from, zone)),
  ])
  const completed = groupByHabit(tasks.results as { habitId: string; day: string }[])
  const closed = groupByHabit(segments.results as { habitId: string; start: number; end: number }[])
  const midnights = new Map<string, number>()
  function dayStart(day: string) {
    const cached = midnights.get(day)
    if (cached !== undefined) return cached
    const start = midnight(day, zone)
    midnights.set(day, start)
    return start
  }
  return (id: string) => summarizeActivity(completed.get(id) ?? [], closed.get(id) ?? [], dayStart)
}

export async function linkedActivity(db: D1Database, habitId: string, from: string, to: string, zone: string) {
  return (await loadLinkedActivity(db, [habitId], from, to, zone))(habitId)
}

function summarizeActivity(completed: { day: string }[], closed: { start: number; end: number }[], dayStart: (day: string) => number) {
  return (start: string, end: string, mode: unknown): Data | undefined => {
    if (mode === 'boolean' && completed.some(task => task.day >= start && task.day <= end)) {
      return { value: 1, source: 'task' }
    }
    if (!closed.length || (mode !== 'minutes' && mode !== 'hours')) return
    const lower = dayStart(start)
    const upper = dayStart(nextDay(end))
    const duration = closed.reduce((total, segment) =>
      total + Math.max(0, Math.min(upper, segment.end) - Math.max(lower, segment.start)), 0)
    if (duration) return { value: duration / (mode === 'hours' ? 3600000 : 60000), source: 'time' }
  }
}

type Candidate = { id: string; due: number; wall: string; category: string; title: string }
async function candidates(db: D1Database, now: number, zone: string, onlyId?: string, onlyIncomplete = false, sendAt = (due: number) => due): Promise<Candidate[]> {
  const today = local(now, zone).toPlainDate()
  const output: Candidate[] = []
  const [, kind, recordId, reminderDay] = onlyId?.split(':') ?? []
  const dates = reminderDay ? [Temporal.PlainDate.from(reminderDay)] : [today.subtract({ days: 1 }), today]
  for (const date of dates) {
    const day = date.toString()
    const records = await rows<{ id: string; resource: string; payload: string }>(db.prepare(`
      SELECT h.id,h.resource,v.payload FROM domain_records h JOIN domain_habit_versions v
      ON v.habit_id=h.id AND v.effective_date=(SELECT max(effective_date) FROM domain_habit_versions
        WHERE habit_id=h.id AND effective_date<=?)
      WHERE h.resource='habits' AND (? IS NULL OR h.id=?) AND json_type(v.payload,'$.reminder')='text'
      UNION ALL
      SELECT id,resource,payload FROM domain_records WHERE resource='quran'
      AND (? IS NULL OR id=?) AND json_extract(payload,'$.dueDate')=? AND json_type(payload,'$.reminder')='text'`).bind(day, recordId ?? null, kind === 'habit' ? recordId : null,
        recordId ?? null, kind === 'quran' ? recordId : null, day))
    for (const record of records) {
      const config = JSON.parse(record.payload) as Data
      const time = clock.safeParse(config.reminder)
      if (!time.success) continue
      const wall = date.toPlainDateTime(time.data)
      const due = wall.toZonedDateTime(zone).epochMilliseconds
      if (!onlyId && sendAt(due) < now - 7200000) continue
      if (record.resource === 'habits') {
        if (!tracksDay(config, day)) continue
        const period = config.frequency === 'weekly' ? week(day) : day
        if (config.frequency === 'weekly') {
          let earlier = period
          while (earlier < day && !tracksDay(config, earlier)) earlier = nextDay(earlier)
          if (earlier !== day) continue
        }
        if (onlyIncomplete) {
          const entry = await db.prepare('SELECT 1 FROM domain_habit_entries WHERE habit_id=? AND date=?')
            .bind(record.id, period).first()
          if (entry) continue
          const through = config.frequency === 'weekly' ? nextDay(period, 6) : day
          const activity = await linkedActivity(db, record.id, period, through, zone)
          if (activity(period, through, config.mode)) continue
        }
      }
      const category = record.resource === 'habits' ? 'habit' : 'quran'
      output.push({ id: `domain:${category}:${record.id}:${day}`, due, wall: wall.toString(), category,
        title: category === 'habit' ? 'متابعة عادة' : 'مراجعة القرآن' })
    }
  }
  return output
}

export async function syncDomainReminders(db: D1Database, now: number, zone: string, sendAt?: (due: number) => number) {
  const current = await candidates(db, now, zone, undefined, false, sendAt)
  if (current.length) await db.batch(current.map(item => db.prepare(`
    INSERT INTO reminders(id,title,due,repeat,status,category,onlyIncomplete,wall,zone,domainDue)
    VALUES(?,?,?,'none','active',?,1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET due=excluded.due,wall=excluded.wall,zone=excluded.zone,domainDue=excluded.domainDue,
      version=reminders.version+1,status='active'
    WHERE reminders.status IN ('active','queued')
      AND reminders.domainDue!=excluded.domainDue
      AND NOT EXISTS (SELECT 1 FROM outbox WHERE reminderId=reminders.id AND status='sent')
  `).bind(item.id, item.title, item.due, item.category, item.wall, zone, item.due)))
}

export async function domainReminderEligible(db: D1Database, id: string, due: number, now: number, zone: string, onlyIncomplete: boolean) {
  return (await candidates(db, now, zone, id, onlyIncomplete)).some(item => item.id === id && item.due === due)
}
