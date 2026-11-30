import { writeId } from './ai-write-id'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { AppEnv } from './types'
import { midnight, readPrefs } from './util'
import { groupByHabit, loadLinkedActivity, tracksDay, validateReminder } from './domain-integration'
import { knowledge, coping } from './domain-knowledge'

type DB = AppEnv['Bindings']['DB']
type Data = Record<string, unknown>
type Row = { id: string; payload: string; created_at: string; updated_at: string }
const app = new Hono<AppEnv>()
const resources = ['areas', 'goals', 'incidents', 'urges', 'automaticity', 'quran', 'study', 'health', 'reviews', 'experiments']
const dated = ['incidents', 'urges', 'automaticity', 'quran', 'study', 'health', 'reviews']
const intervals = [1, 3, 7, 14, 30]
const resourceFields = Object.fromEntries(Object.entries({
  areas: 'title',
  goals: 'title areaId target value unit deadline milestones habitIds taskIds schedule',
  incidents: 'habitId date frequency minutes context notes occurredAt recoveredAt',
  urges: 'habitId date trigger intensity followUp',
  automaticity: 'habitId date rating notes',
  quran: 'date unit surah startAyah endAyah edition startPage endPage minutes kind intervals dueDate reminder goalId',
  study: 'date topic minutes goalId kind independent skillGap checkpoint',
  health: 'date kind minutes sleepAt wakeAt energy focus weight',
  reviews: 'date period completedWork sleepMinutes energy focus setbacks notes tomorrowPriority adjustments',
  experiments: 'title question change metric startDate endDate baseline comparison',
}).map(([resource, fields]) => [resource, new Set(fields.split(' '))]))
const habitFields = new Set('title type startDate endDate frequency weekdays restDays mode target unit minimum cue replacement reward reminder behaviorPlan state'.split(' '))
const entryFields = new Set(['value', 'status', 'notes', 'timeEntryId'])
function selectFields(data: Data, fields: ReadonlySet<string>) {
  return Object.fromEntries(Object.entries(data).filter(([key]) => fields.has(key)))
}
const revisionFields = new Set(['date', 'recall', 'minutes', 'notes'])
const now = () => new Date().toISOString()
const localToday = (timeZone: string) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format()
const today = async (db: DB) => localToday((await readPrefs(db)).timezone)
const days = (date: string, count: number) => new Date(Date.parse(date) + count * 86400000).toISOString().slice(0, 10)
const weekday = (date: string) => new Date(date).getUTCDay()
const week = (date: string) => days(date, -((weekday(date) + 6) % 7))
function fail(message: string, status: 400 | 404 | 409 = 400): never {
  throw new HTTPException(status, { message })
}
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || days(value, 0) !== value) fail('Invalid date')
  return value
}
function number(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail('Invalid numeric value')
  return value
}
function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) fail('Invalid option')
  return value as T
}
function required(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) fail('Required text is missing')
}
async function body(req: { json(): Promise<unknown> }): Promise<Data> {
  const value = await req.json().catch(() => null)
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Expected a JSON object')
  const { id, createdAt, updatedAt, revisions, ...data } = value as Data
  return data
}
function unpack(row: Row): Data & { id: string; createdAt: string; updatedAt: string } {
  return { ...JSON.parse(row.payload) as Data, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at }
}
async function get(db: DB, resource: string, id: string) {
  const row = await db.prepare('SELECT * FROM domain_records WHERE resource = ? AND id = ?').bind(resource, id).first<Row>()
  if (!row) fail('Record not found', 404)
  return unpack(row)
}
async function list(db: DB, resource: string, from = '0000-01-01', to = '9999-12-31', habitId?: string) {
  const { results } = await db.prepare(`SELECT * FROM domain_records WHERE resource = ?
    AND coalesce(json_extract(payload, '$.date'), ?) BETWEEN ? AND ?
    AND (? IS NULL OR json_extract(payload, '$.habitId') = ?)
    ORDER BY json_extract(payload, '$.date') DESC, created_at DESC`)
    .bind(resource, from, from, to, habitId ?? null, habitId ?? null).all<Row>()
  return results.map(unpack)
}
function insert(db: DB, resource: string, data: Data, id: string = crypto.randomUUID(), stamp = now()) {
  return db.prepare('INSERT INTO domain_records (resource, id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(resource, id, JSON.stringify(data), stamp, stamp)
}
function persisted(data: Data) {
  const { id, createdAt, updatedAt, ...payload } = data
  return JSON.stringify(payload)
}
function update(db: DB, resource: string, id: string, data: Data, expected?: Data) {
  return db.prepare('UPDATE domain_records SET payload = ?, updated_at = ? WHERE resource = ? AND id = ? AND (? IS NULL OR payload = ?)')
    .bind(persisted(data), now(), resource, id, expected ? 1 : null, expected ? persisted(expected) : null)
}
async function validate(db: DB, resource: string, data: Data) {
  if (dated.includes(resource)) date(data.date)
  if (['areas', 'goals', 'experiments'].includes(resource)) required(data.title)
  if (['incidents', 'urges', 'automaticity'].includes(resource)) {
    required(data.habitId)
    await get(db, 'habits', String(data.habitId))
  }
  if (data.areaId && resource === 'goals') await get(db, 'areas', String(data.areaId))
  if (data.goalId && resource === 'study') await get(db, 'goals', String(data.goalId))
  for (const field of ['target', 'value', 'minutes', 'frequency', 'sleepMinutes', 'weight']) {
    if (data[field] !== undefined) number(data[field])
  }
  for (const field of ['energy', 'focus', 'rating']) {
    if (data[field] !== undefined) number(data[field], 1, 5)
  }
  if (data.intensity !== undefined) number(data.intensity, 0, 10)
  if (data.deadline !== undefined) date(data.deadline)
  if (resource === 'incidents') {
    for (const field of ['occurredAt', 'recoveredAt']) {
      if (data[field] !== undefined && (typeof data[field] !== 'string' || !Number.isFinite(Date.parse(String(data[field]))))) fail('Invalid incident timestamp')
    }
    if (data.occurredAt && data.recoveredAt && Date.parse(String(data.recoveredAt)) < Date.parse(String(data.occurredAt))) fail('Recovery precedes incident')
  }
  if (resource === 'study') { required(data.topic); number(data.minutes) }
  if (resource === 'health') choice(data.kind, ['gym', 'activity', 'sleep', 'weight'])
  if (resource === 'reviews') choice(data.period ?? 'daily', ['daily', 'weekly', 'monthly'])
  if (resource === 'urges') choice(data.trigger, Object.keys(coping))
  if (resource === 'quran') {
    choice(data.kind, ['memorization', 'revision'])
    const unit = choice(data.unit, ['ayah', 'page', 'duration'])
    if (unit === 'ayah') {
      integer(data.surah, 1, 114)
      integer(data.endAyah, integer(data.startAyah, 1), 286)
    }
    if (unit === 'page') {
      required(data.edition)
      integer(data.endPage, integer(data.startPage, 1))
    }
    if (unit === 'duration') number(data.minutes, 1)
    const schedule = data.intervals ?? intervals
    if (!Array.isArray(schedule) || !schedule.length || schedule.length > 30) fail('Invalid review schedule')
    schedule.forEach((value, index) => integer(value, index ? Number(schedule[index - 1]) + 1 : 1, 3650))
    data.intervals = schedule
    data.dueDate = data.dueDate === undefined ? days(date(data.date), schedule[0]) : date(data.dueDate)
  }
  if (resource === 'experiments') {
    for (const field of ['question', 'change', 'metric']) required(data[field])
    if (date(data.endDate) < date(data.startDate)) fail('End date precedes start date')
    for (const field of ['baseline', 'comparison']) {
      const values = data[field] ?? []
      if (!Array.isArray(values)) fail('Expected measurement array')
      values.forEach(value => number(value, -Number.MAX_SAFE_INTEGER))
    }
  }
}
function integer(value: unknown, min: number, max?: number) {
  const result = number(value, min, max)
  if (!Number.isInteger(result)) fail('Expected integer')
  return result
}
function habit(data: Data) {
  required(data.title)
  date(data.startDate)
  if (data.endDate != null && date(data.endDate) < date(data.startDate)) fail('End date precedes start date')
  choice(data.type, ['build', 'reduce', 'abstain', 'maintain', 'challenge'])
  choice(data.state, ['active', 'paused', 'archived'])
  choice(data.frequency, ['daily', 'weekly', 'weekdays'])
  choice(data.mode, ['boolean', 'minutes', 'hours', 'quantity', 'frequency', 'upper', 'lower', 'abstinence'])
  number(data.target)
  if (data.minimum != null) number(data.minimum, 0, Number(data.target))
  for (const field of ['weekdays', 'restDays']) {
    const values = data[field] ?? []
    if (!Array.isArray(values) || values.length > 7) fail('Invalid weekdays')
    values.forEach(value => integer(value, 0, 6))
    if (data.frequency === 'weekdays' && field === 'weekdays' && !values.length) fail('Select weekdays')
  }
}
function version(db: DB, id: string, date: string, data: Data) {
  return db.prepare('INSERT INTO domain_habit_versions (habit_id, effective_date, payload) VALUES (?, ?, ?) ON CONFLICT(habit_id, effective_date) DO UPDATE SET payload = excluded.payload')
    .bind(id, date, JSON.stringify(data))
}
async function versions(db: DB, id: string) {
  const rows = await db.prepare('SELECT effective_date, payload FROM domain_habit_versions WHERE habit_id = ? ORDER BY effective_date DESC')
    .bind(id).all<{ effective_date: string; payload: string }>()
  return rows.results.map(row => ({ date: row.effective_date, data: JSON.parse(row.payload) as Data }))
}
type HabitVersion = Awaited<ReturnType<typeof versions>>[number]

async function readHabitVersions(db: DB, ids: string[], from: string, to: string) {
  // Seed each habit with its configuration at the range start, or its first version.
  const { results } = await db.prepare(`WITH ids AS (SELECT value AS id FROM json_each(?))
    SELECT habit_id, effective_date, payload FROM ids JOIN domain_habit_versions
      ON habit_id = ids.id AND effective_date = coalesce(
        (SELECT max(effective_date) FROM domain_habit_versions WHERE habit_id = ids.id AND effective_date <= ?),
        (SELECT min(effective_date) FROM domain_habit_versions WHERE habit_id = ids.id)
      )
    UNION
    SELECT habit_id, effective_date, payload FROM ids JOIN domain_habit_versions
      ON habit_id = ids.id AND effective_date > ? AND effective_date <= ?
    ORDER BY effective_date DESC`)
    .bind(JSON.stringify(ids), from, from, to)
    .all<{ habit_id: string; effective_date: string; payload: string }>()
  return groupByHabit(results.map(row => ({
    habitId: row.habit_id, date: row.effective_date, data: JSON.parse(row.payload) as Data,
  })))
}

function habitAt(base: Awaited<ReturnType<typeof get>>, day: string, configs: HabitVersion[]) {
  const config = configs.find(item => item.date <= day) ?? configs.at(-1)
  if (!config) return base
  return { ...config.data, id: base.id, createdAt: base.createdAt, updatedAt: base.updatedAt, effectiveDate: config.date }
}
function status(value: number, config: Data) {
  if (config.mode === 'abstinence') return value === 0 ? 'success' : 'failed'
  if (config.mode === 'upper') return value <= Number(config.target) ? 'success' : 'failed'
  if (value >= Number(config.target)) return 'success'
  return value > 0 ? 'partial' : 'failed'
}
function range(ownerToday: string, from?: string, to?: string) {
  const end = date(to ?? ownerToday)
  const start = date(from ?? days(end, -29))
  if (start > end || Date.parse(end) - Date.parse(start) > 366 * 86400000) fail('Select a range of up to 367 days')
  return [start, end] as const
}
async function readHabitHistories(db: DB, ids: string[], from: string, to: string, timezone: string) {
  const first = week(from)
  const [configs, activity, { results }] = await Promise.all([
    readHabitVersions(db, ids, first, to),
    loadLinkedActivity(db, ids, first, to, timezone),
    db.prepare(`SELECT habit_id AS habitId, date, payload, created_at, updated_at FROM domain_habit_entries
      WHERE habit_id IN (SELECT value FROM json_each(?)) AND date BETWEEN ? AND ?`)
      .bind(JSON.stringify(ids), first, to)
      .all<{ habitId: string; date: string; payload: string; created_at: string; updated_at: string }>(),
  ])
  const byHabit = groupByHabit(results)
  const ownerToday = localToday(timezone)
  return {
    configs,
    summarize(id: string) {
      const entries = new Map<string, Data>((byHabit.get(id) ?? []).map(row => [
        row.date, { ...JSON.parse(row.payload) as Data, createdAt: row.created_at, updatedAt: row.updated_at },
      ]))
      return summarizeHistory(from, to, ownerToday, configs.get(id) ?? [], entries, activity(id))
    },
  }
}

function summarizeHistory(from: string, to: string, ownerToday: string, configs: HabitVersion[],
  entries: Map<string, Data>, activity: ReturnType<Awaited<ReturnType<typeof loadLinkedActivity>>>) {
  const periods: { date: string; through: string; status: string; target: unknown; entry: Data | null }[] = []
  let elapsed = 0
  let scheduled = 0
  const counts: Record<string, number> = { success: 0, partial: 0, failed: 0, skipped: 0, missing: 0, upcoming: 0, rest: 0 }
  let streak = 0
  let bestStreak = 0
  for (let day = from; day <= to; day = days(day, 1)) {
    const config = configs.find(item => item.date <= day)?.data
    if (!config || day < String(config.startDate) || (config.endDate && day > String(config.endDate))) continue
    const weekly = config.frequency === 'weekly'
    const key = weekly ? week(day) : day
    if (periods.at(-1)?.date === key) continue
    const through = weekly ? days(key, 6) : day
    const activeDates = weekly
      ? Array.from({ length: 7 }, (_, offset) => days(key, offset)).filter(candidate =>
        candidate <= to && tracksDay(configs.find(item => item.date <= candidate)?.data ?? {}, candidate))
      : tracksDay(config, day) ? [day] : []
    const rest = !activeDates.length
    const elapsedPeriod = activeDates.some(candidate => candidate <= ownerToday)
    const entry = entries.get(key) ?? (elapsedPeriod
      ? activity(activeDates[0], activeDates.filter(candidate => candidate <= ownerToday).at(-1)!, config.mode)
      : undefined)
    let outcome = 'missing'
    if (rest) outcome = 'rest'
    else if (entry) outcome = String(entry.status ?? status(Number(entry.value), config))
    else if (!elapsedPeriod) outcome = 'upcoming'
    counts[outcome]++
    if (!rest) {
      scheduled++
      if (elapsedPeriod) elapsed++
    }
    if (outcome === 'success') streak++
    if (['missing', 'failed', 'partial'].includes(outcome)) streak = 0
    bestStreak = Math.max(bestStreak, streak)
    periods.push({ date: key, through: weekly ? days(key, 6) : day, status: outcome, target: config.target, entry: entry ?? null })
  }
  const recorded = counts.success + counts.partial + counts.failed
  return { periods, counts, recorded, scheduled, elapsed, completionRate: recorded ? counts.success / recorded : null, streak, bestStreak }
}

app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
  console.error('Domain operation failed', error.name)
  return c.json({ error: 'Domain operation failed' }, 500)
})
app.get('/knowledge', c => c.json({ data: knowledge }))
app.post('/resist', async c => {
  const data = await body(c.req)
  const trigger = choice(data.trigger, Object.keys(coping))
  if (data.intensity !== undefined) number(data.intensity, 0, 10)
  if (data.habitId !== undefined) {
    const urge = { habitId: data.habitId, date: await today(c.env.DB), trigger, intensity: data.intensity }
    await validate(c.env.DB, 'urges', urge)
    await insert(c.env.DB, 'urges', urge).run()
  }
  return c.json({ data: { strategy: coping[trigger as keyof typeof coping], checkInMinutes: 5 } })
})
app.get('/habits', async c => {
  const db = c.env.DB
  const { timezone } = await readPrefs(db)
  const ownerToday = localToday(timezone)
  const day = date(c.req.query('date') ?? ownerToday)
  const habits = await list(db, 'habits')
  const ids = habits.map(item => item.id)
  const { from, to } = c.req.query()
  if (from !== undefined || to !== undefined) {
    const [start, end] = range(ownerToday, from, to)
    const history = await readHabitHistories(db, ids, start, end, timezone)
    const configs = day >= week(start) && day <= end ? history.configs : await readHabitVersions(db, ids, day, day)
    return c.json({
      data: habits.map(item => habitAt(item, day, configs.get(item.id) ?? [])),
      histories: Object.fromEntries(ids.map(id => [id, history.summarize(id)])),
    })
  }
  const configs = await readHabitVersions(db, ids, day, day)
  return c.json({ data: habits.map(item => habitAt(item, day, configs.get(item.id) ?? [])) })
})
app.post('/habits', async c => {
  const input = selectFields(await body(c.req), habitFields)
  const data = { frequency: 'daily', mode: 'boolean', target: input.type === 'abstain' ? 0 : 1, state: 'active', ...input }
  if (input.type === 'abstain' && !input.mode) data.mode = 'abstinence'
  habit(data)
  validateReminder(input.reminder)
  const id = writeId(c.req.raw)
  const db = c.env.DB
  await db.batch([insert(db, 'habits', data, id), version(db, id, date(input.startDate), data)])
  return c.json({ data: await get(db, 'habits', id) }, 201)
})
app.get('/habits/:id', async c => {
  const db = c.env.DB
  const day = date(c.req.query('date') ?? await today(db))
  const item = await get(db, 'habits', c.req.param('id'))
  const configs = await readHabitVersions(db, [item.id], day, day)
  return c.json({ data: habitAt(item, day, configs.get(item.id) ?? []) })
})
app.patch('/habits/:id', async c => {
  const id = c.req.param('id')
  const db = c.env.DB
  const { effectiveDate, ...changes } = await body(c.req)
  const current = await get(db, 'habits', id)
  const data: Data = { ...current, ...selectFields(changes, habitFields) }
  habit(data)
  validateReminder(data.reminder, current.reminder)
  const ownerToday = await today(db)
  let next = String(data.startDate) > ownerToday ? date(data.startDate) : days(ownerToday, 1)
  const weekly = current.frequency === 'weekly' || data.frequency === 'weekly'
  if (weekly && next !== week(next) && next !== data.startDate) next = days(week(next), 7)
  const effective = date(effectiveDate ?? next)
  if (weekly && effective !== week(effective) && effective !== data.startDate) fail('Weekly changes must begin on Monday')
  if (effective <= ownerToday) fail('Changes must take effect on a future date')
  const configs = await versions(db, id)
  if (configs[0] && effective < configs[0].date) fail('Choose a date on or after the latest scheduled change')
  const saveVersion = db.prepare(`INSERT INTO domain_habit_versions (habit_id, effective_date, payload)
    SELECT ?, ?, ? FROM domain_records WHERE resource = 'habits' AND id = ? AND payload = ?
    ON CONFLICT(habit_id, effective_date) DO UPDATE SET payload = excluded.payload`)
    .bind(id, effective, persisted(data), id, persisted(current))
  const [, saved] = await db.batch([saveVersion, update(db, 'habits', id, data, current)])
  if (!(saved as { meta: { changes: number } }).meta.changes) fail('Habit changed. Reload and retry.', 409)
  return c.json({ data: await get(db, 'habits', id) })
})
app.delete('/habits/:id', async c => {
  if (c.req.query('confirm') !== 'true') fail('Deletion requires confirmation')
  const id = c.req.param('id')
  const db = c.env.DB
  await get(db, 'habits', id)
  await db.batch([
    db.prepare("DELETE FROM domain_records WHERE (resource = 'habits' AND id = ?) OR (resource IN ('incidents','urges','automaticity') AND json_extract(payload, '$.habitId') = ?)").bind(id, id),
    db.prepare('DELETE FROM domain_habit_versions WHERE habit_id = ?').bind(id),
    db.prepare('DELETE FROM domain_habit_entries WHERE habit_id = ?').bind(id),
  ])
  return c.json({ data: null })
})
app.get('/habits/:id/history', async c => {
  const id = c.req.param('id')
  await get(c.env.DB, 'habits', id)
  const { timezone } = await readPrefs(c.env.DB)
  const [from, to] = range(localToday(timezone), c.req.query('from'), c.req.query('to'))
  const history = await readHabitHistories(c.env.DB, [id], from, to, timezone)
  return c.json({ data: history.summarize(id) })
})
app.on(['PUT', 'DELETE'], '/habits/:id/entries/:date', async c => {
  const db = c.env.DB
  const { id, date: rawDate } = c.req.param()
  const day = date(rawDate)
  await get(db, 'habits', id)
  const config = (await versions(db, id)).find(item => item.date <= day)?.data
  if (!config || day < String(config.startDate) || (config.endDate && day > String(config.endDate)) || day > await today(db)) fail('Date is outside the tracking period')
  const key = config.frequency === 'weekly' ? week(day) : day
  if (c.req.method === 'DELETE') {
    await db.prepare('DELETE FROM domain_habit_entries WHERE habit_id = ? AND date = ?').bind(id, key).run()
    return c.json({ data: null })
  }
  if (!tracksDay(config, day)) fail('Habit is resting on this date')
  const data = selectFields(await body(c.req), entryFields)
  let claim: D1PreparedStatement | undefined
  if (data.timeEntryId !== undefined) {
    required(data.timeEntryId)
    if (config.mode !== 'minutes' && config.mode !== 'hours') fail('Linked time requires a duration habit')
    const { timezone } = await readPrefs(db)
    const start = midnight(key, timezone)
    const end = midnight(days(key, config.frequency === 'weekly' ? 7 : 1), timezone)
    const linked = await db.prepare(`SELECT SUM(min(s.end, ?) - max(s.start, ?)) AS duration
      FROM time_entries t JOIN time_segments s ON s.entryId = t.id
      WHERE t.id = ? AND (t.habitId IS NULL OR t.habitId = ?) AND t.status = 'stopped'
        AND s.start < ? AND s.end > ?`).bind(end, start, data.timeEntryId, id, end, start)
      .first<{ duration: number | null }>()
    if (!linked?.duration) fail('No completed linked time in this period')
    claim = db.prepare(`UPDATE time_entries SET habitId = ?
      WHERE id = ? AND (habitId IS NULL OR habitId = ?) AND status = 'stopped'
      AND EXISTS (SELECT 1 FROM domain_records WHERE resource = 'habits' AND id = ?)
      AND ? = (SELECT SUM(min(end, ?) - max(start, ?)) FROM time_segments
        WHERE entryId = time_entries.id AND start < ? AND end > ?)`)
      .bind(id, data.timeEntryId, id, id, linked.duration, end, start, end, start)
    data.value = linked.duration / (config.mode === 'hours' ? 3600000 : 60000)
  }
  if (data.status !== undefined) choice(data.status, ['success', 'partial', 'failed', 'skipped'])
  if (data.value !== undefined || data.status === undefined) number(data.value)
  data.status ??= status(Number(data.value), config)
  data.date = day
  data.target = config.target
  const stamp = now()
  const save = db.prepare(`INSERT INTO domain_habit_entries (habit_id, date, payload, created_at, updated_at)
    SELECT ?, ?, ?, ?, ? WHERE ? = 0 OR changes() = 1
    ON CONFLICT(habit_id, date) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    RETURNING created_at, updated_at`).bind(id, key, JSON.stringify(data), stamp, stamp, Number(Boolean(claim)))
  type EntryDates = { created_at: string; updated_at: string }
  const row = claim ? (await db.batch<EntryDates>([claim, save]))[1].results[0] : await save.first<EntryDates>()
  if (!row) fail('Linked time changed. Reload and retry.', 409)
  return c.json({ data: { ...data, periodDate: key, createdAt: row?.created_at, updatedAt: row?.updated_at } })
})
function quranDueDate(item: Data) {
  const schedule = (item.intervals ?? intervals) as number[]
  const revisions: Data[] = Array.isArray(item.revisions) ? item.revisions : []
  let stage = 0
  let dueDate = days(date(item.date), schedule[0])
  for (const entry of [...revisions].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    if (date(entry.date) < date(item.date)) fail('Revision precedes the Quran record')
    stage = Math.min(schedule.length - 1, Math.max(0, stage + Number(entry.recall) - 2))
    dueDate = days(date(entry.date), entry.recall === 0 ? 1 : schedule[stage])
  }
  return dueDate
}
app.get('/quran/due', async c => {
  const by = date(c.req.query('date') ?? await today(c.env.DB))
  const records = await list(c.env.DB, 'quran')
  return c.json({ data: records.filter(item => String(item.dueDate) <= by).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))) })
})
app.on(['POST', 'PATCH', 'DELETE'], ['/quran/:id/revisions', '/quran/:id/revisions/:revisionId'], async c => {
  const db = c.env.DB
  const id = c.req.param('id')
  const item = await get(db, 'quran', id)
  const revisionId = c.req.param('revisionId')
  const method = c.req.method
  const prior: Data[] = Array.isArray(item.revisions) ? item.revisions : []
  const previous = prior.find(entry => entry.id === revisionId)
  if (method !== 'POST' && !previous) fail('Revision not found', 404)
  if (method === 'POST' && revisionId) fail('Unexpected revision ID')
  if (method === 'DELETE' && c.req.query('confirm') !== 'true') fail('Deletion requires confirmation')
  const revisions = prior.filter(entry => entry.id !== revisionId)
  if (method !== 'DELETE') {
    const input = { ...previous, ...selectFields(await body(c.req), revisionFields) }
    const day = date(input.date)
    integer(input.recall, 0, 3)
    if (input.minutes !== undefined) number(input.minutes)
    if (day < String(item.date) || day > await today(db)) fail('Invalid revision date')
    revisions.push({ ...input, id: revisionId ?? crypto.randomUUID(), createdAt: previous?.createdAt ?? now(), updatedAt: now() })
  }
  const dueDate = quranDueDate({ ...item, revisions })
  const result = await update(db, 'quran', id, { ...item, revisions, dueDate }, item)
    .run()
  if (!result.meta.changes) fail('Quran record changed. Reload and retry.', 409)
  return c.json({ data: await get(db, 'quran', id) }, method === 'POST' ? 201 : 200)
})
app.get('/experiments/:id/results', async c => {
  const item = await get(c.env.DB, 'experiments', c.req.param('id'))
  const summarize = (values: unknown) => {
    const samples = (values ?? []) as number[]
    return { count: samples.length, mean: samples.length ? samples.reduce((total, value) => total + value / samples.length, 0) : null }
  }
  return c.json({ data: {
    baseline: summarize(item.baseline), comparison: summarize(item.comparison),
    limitation: 'قد تؤثر قلة القياسات والبيانات الناقصة وعوامل أخرى على المقارنة. النتيجة وصفية.',
    nextStep: 'كرّر التجربة مع تسجيل القياسات في أوقات متشابهة.',
  } })
})
async function timeDistribution(db: DB, from: string, to: string, timezone: string) {
  const first = midnight(from, timezone)
  const last = midnight(days(to, 1), timezone)
  const { results } = await db.prepare(`SELECT t.category, t.goalId, s.start, s.end
    FROM time_segments s JOIN time_entries t ON t.id = s.entryId
    WHERE s.start < ? AND s.end > ? ORDER BY s.start`)
    .bind(last, first).all<{ category: string; goalId: string | null; start: number; end: number }>()
  const output = new Map<string, { date: string; category: string; goalId: string | null; minutes: number }>()
  const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone })
  for (const segment of results) {
    let start = Math.max(first, segment.start)
    const end = Math.min(last, segment.end)
    while (start < end) {
      const day = localDate.format(new Date(start))
      const stop = Math.min(end, midnight(days(day, 1), timezone))
      const key = JSON.stringify([day, segment.category, segment.goalId])
      const row = output.get(key) ?? { date: day, category: segment.category, goalId: segment.goalId, minutes: 0 }
      row.minutes += (stop - start) / 60000
      output.set(key, row)
      start = stop
    }
  }
  return [...output.values()]
}
app.get('/progress', async c => {
  const db = c.env.DB
  const { timezone } = await readPrefs(db)
  const [from, to] = range(localToday(timezone), c.req.query('from'), c.req.query('to'))
  const records = await list(db, 'habits')
  const history = await readHabitHistories(db, records.map(item => item.id), from, to, timezone)
  const habits = records.map(item => habitAt(item, to, history.configs.get(item.id) ?? []))
  const measured = await Promise.all(dated.map(async resource => [resource, await list(db, resource, from, to)] as const))
  const series = Object.fromEntries(measured)
  const incidentTrends = series.incidents.map(incident => ({
    ...incident,
    recoveryMinutes: incident.recoveredAt && incident.occurredAt
      ? (Date.parse(String(incident.recoveredAt)) - Date.parse(String(incident.occurredAt))) / 60000
      : null,
  }))
  const summaries = habits.map(item => {
    const summary = history.summarize(item.id)
    const reflections = series.automaticity.filter(entry => entry.habitId === item.id)
    const latestRating = reflections.find(entry => typeof entry.rating === 'number')?.rating
    let suggestedStrategyId: string | null = null
    if (summary.recorded >= 3 && summary.completionRate !== null && summary.completionRate < 0.5) {
      suggestedStrategyId = ['reduce', 'abstain'].includes(String(item.type)) ? 'recovery' : 'graded'
    } else if (summary.recorded >= 3 && summary.completionRate === 1 && latestRating === 5) {
      suggestedStrategyId = 'cue'
    }
    return { habit: item, ...summary, suggestedStrategyId }
  })
  const due = (await list(db, 'quran')).filter(item => String(item.dueDate) <= to)
  return c.json({ data: { from, to, habits: summaries, ...series, incidents: incidentTrends, quranDue: due,
    goals: await list(db, 'goals'),
    timeDistribution: await timeDistribution(db, from, to, timezone),
    selfReported: ['automaticity', 'energy', 'focus', 'recall'],
  } })
})
app.get('/:resource', async c => {
  const resource = c.req.param('resource')
  if (!resources.includes(resource)) fail('Resource not found', 404)
  const { from, to, habitId } = c.req.query()
  return c.json({ data: await list(c.env.DB, resource, from ? date(from) : undefined, to ? date(to) : undefined, habitId) })
})
app.post('/:resource', async c => {
  const resource = c.req.param('resource')
  if (!resources.includes(resource)) fail('Resource not found', 404)
  const db = c.env.DB
  const input = await body(c.req)
  const data = selectFields(input, resourceFields[resource])
  await validate(db, resource, data)
  if (resource === 'quran') validateReminder(data.reminder)
  const id = writeId(c.req.raw)
  await insert(db, resource, data, id).run()
  return c.json({ data: await get(db, resource, id) }, 201)
})
app.get('/:resource/:id', async c => {
  const { resource, id } = c.req.param()
  if (!resources.includes(resource)) fail('Resource not found', 404)
  return c.json({ data: await get(c.env.DB, resource, id) })
})
app.patch('/:resource/:id', async c => {
  const { resource, id } = c.req.param()
  if (!resources.includes(resource)) fail('Resource not found', 404)
  const db = c.env.DB
  const current = await get(db, resource, id)
  const input = await body(c.req)
  const data = { ...current, ...selectFields(input, resourceFields[resource]) }
  await validate(db, resource, data)
  if (resource === 'quran') {
    validateReminder(data.reminder, current.reminder)
    if (input.date !== undefined || input.intervals !== undefined) {
      const computedDue = quranDueDate(data)
      if (input.dueDate === undefined) data.dueDate = computedDue
    }
  }
  const result = await update(db, resource, id, data, current).run()
  if (!result.meta.changes) fail('Record changed. Reload and retry.', 409)
  return c.json({ data: await get(db, resource, id) })
})
app.delete('/:resource/:id', async c => {
  const { resource, id } = c.req.param()
  if (!resources.includes(resource)) fail('Resource not found', 404)
  if (c.req.query('confirm') !== 'true') fail('Deletion requires confirmation')
  const result = await c.env.DB.prepare('DELETE FROM domain_records WHERE resource = ? AND id = ?').bind(resource, id).run()
  if (!result.meta.changes) fail('Record not found', 404)
  return c.json({ data: null })
})

export default app
