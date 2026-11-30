import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatch, reminders } from '../server/mail'
import { tasks } from '../server/tasks'
import { time } from '../server/time'
import domain from '../server/domain'
import type { AppEnv } from '../server/types'

let sqlite: DatabaseSync
let env: AppEnv['Bindings']
let statements: number
let batchedStatements: number
let batches: number

beforeEach(() => {
  statements = batchedStatements = batches = 0
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T10:00:00Z'))
  sqlite = new DatabaseSync(':memory:')
  for (const file of ['0001_core.sql', '0002_domain.sql', '0004_domain_links.sql']) {
    sqlite.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'))
  }
  env = {
    DB: {
      prepare(sql: string) {
        statements++
        const statement = sqlite.prepare(sql)
        const first = async (...args: SQLInputValue[]) => statement.get(...args) ?? null
        return {
          first,
          all: async () => ({ results: statement.all() }),
          bind(...args: SQLInputValue[]) {
            return {
              first: async () => statement.get(...args) ?? null,
              all: async () => ({ results: statement.all(...args) }),
              run: async () => {
                if (statement.columns().length) return { results: statement.all(...args) }
                return { meta: statement.run(...args) }
              },
            }
          },
        }
      },
      async batch(statements: { run(): Promise<unknown> }[]) {
        batches++
        batchedStatements += statements.length
        sqlite.exec('BEGIN')
        try {
          const result = await Promise.all(statements.map(statement => statement.run()))
          sqlite.exec('COMMIT')
          return result
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      },
    },
  } as unknown as AppEnv['Bindings']
})
afterEach(() => { sqlite.close(); vi.useRealTimers() })

async function request(path: string, method = 'GET', body?: object, expected = 200) {
  const response = await domain.request(path, { method, body: body && JSON.stringify(body) }, env)
  const envelope = await response.json<{ data: any }>()
  expect(response.status, JSON.stringify(envelope)).toBe(expected)
  return envelope.data
}

describe('domain API', () => {
  it('keeps progress and habit reads within a fixed query budget for 20 linked habits', async () => {
    const ids: string[] = []
    for (let index = 0; index < 20; index++) {
      const duration = index % 2 === 0
      const habit = await request('/habits', 'POST', {
        title: 'Habit ' + index, type: 'build', startDate: '2026-11-01',
        mode: duration ? 'minutes' : 'boolean', target: duration ? 30 : 1,
      }, 201)
      ids.push(habit.id)
      const activityId = 'activity-' + index
      if (duration) {
        const start = index === 0 ? Date.parse('2026-11-29T21:30:00Z')
          : Date.parse('2026-11-29T22:00:00Z') + (index / 2) * 45 * 60000
        const end = start + (index === 0 ? 75 : index === 18 ? 60 : 45) * 60000
        sqlite.prepare("INSERT INTO time_entries (id,title,category,status,start,end,habitId) VALUES (?,'Study','study','stopped',?,?,?)")
          .run(activityId, start, end, habit.id)
        sqlite.prepare('INSERT INTO time_segments (entryId,start,end) VALUES (?,?,?)').run(activityId, start, end)
      } else {
        sqlite.prepare(`INSERT INTO tasks(id,title,date,duration,priority,kind,repeat,notes,allowDowntime,habitId)
          VALUES(?,'Read','2026-11-29',30,0,'task','daily','',0,?)`).run(activityId, habit.id)
        sqlite.prepare(`INSERT INTO task_occurrences(taskId,date,newDate,status,habitId)
          VALUES(?,'2026-11-29','2026-11-30','complete',?)`).run(activityId, habit.id)
      }
    }
    await request(`/habits/${ids[1]}/entries/2026-11-29`, 'PUT', { value: 1 })

    async function withBudget<T>(read: () => T | Promise<T>, maxStatements: number, maxCalls: number) {
      statements = batchedStatements = batches = 0
      const result = await read()
      expect(statements).toBeLessThanOrEqual(maxStatements)
      expect(statements - batchedStatements + batches).toBeLessThanOrEqual(maxCalls)
      return result
    }

    const query = 'from=2026-11-02&to=2026-11-30'
    const progress = await withBudget(() => request('/progress?' + query), 16, 15)
    expect(progress.habits).toHaveLength(20)
    expect(progress.timeDistribution).toEqual([
      { date: '2026-11-29', category: 'study', goalId: null, minutes: 30 },
      { date: '2026-11-30', category: 'study', goalId: null, minutes: 465 },
    ])

    const list = await withBudget(() => request('/habits'), 3, 3)
    expect(list).toHaveLength(20)
    const response = await withBudget(() => domain.request('/habits?' + query, {}, env), 6, 5)
    expect(response.status).toBe(200)
    const bulk = await response.json<{ data: unknown[]; histories: Record<string, unknown> }>()
    expect(bulk.data).toEqual(list)
    expect(Object.keys(bulk.histories)).toHaveLength(20)
    for (const [index, id] of ids.entries()) {
      const history = await request(`/habits/${id}/history?` + query)
      expect(bulk.histories[id]).toEqual(history)
      expect(progress.habits.find((summary: { habit: { id: string } }) => summary.habit.id === id)).toMatchObject(history)
      expect(history.periods.at(-1)).toMatchObject({
        status: 'success',
        entry: index % 2 === 0 ? { source: 'time', value: index === 18 ? 60 : 45 } : { source: 'task', value: 1 },
      })
    }
  })

  it('preserves historical targets and omits missing and rest days from adherence', async () => {
    const item = await request('/habits', 'POST', {
      title: 'Read', type: 'build', mode: 'minutes', target: 10, startDate: '2026-11-28', restDays: [0],
    }, 201)
    await request(`/habits/${item.id}/entries/2026-11-28`, 'PUT', { value: 10 })
    await request(`/habits/${item.id}`, 'PATCH', { target: 20 })
    const result = await request(`/habits/${item.id}/history?from=2026-11-28&to=2026-12-01`)
    expect(result.periods.map((entry: { status: string }) => entry.status)).toEqual(['success', 'rest', 'missing', 'upcoming'])
    expect(result.periods.map((entry: { target: number }) => entry.target)).toEqual([10, 10, 10, 20])
    expect(result.completionRate).toBe(1)
    await request(`/habits/${item.id}`, 'DELETE', undefined, 400)
  })

  it('updates Quran due dates from actual recall', async () => {
    const item = await request('/quran', 'POST', {
      date: '2026-11-26', unit: 'ayah', surah: 1, startAyah: 1, endAyah: 7, kind: 'memorization',
    }, 201)
    expect(await request('/quran/due')).toHaveLength(1)
    const revised = await request(`/quran/${item.id}/revisions`, 'POST', { date: '2026-11-30', recall: 3 }, 201)
    expect(revised.dueDate).toBe('2026-12-03')
    expect(await request('/quran/due')).toEqual([])
  })

  it('clips linked time at local midnight and reports measured category minutes', async () => {
    const item = await request('/habits', 'POST', {
      title: 'Study', type: 'build', mode: 'minutes', target: 30, startDate: '2026-11-29',
    }, 201)
    const start = Date.parse('2026-11-29T21:30:00Z')
    const end = Date.parse('2026-11-29T22:45:00Z')
    sqlite.prepare("INSERT INTO time_entries (id,title,category,status,start,end,habitId) VALUES ('linked','Study','study','stopped',?,?,?)")
      .run(start, end, item.id)
    sqlite.prepare("INSERT INTO time_segments (entryId,start,end) VALUES ('linked',?,?)").run(start, end)
    const checkIn = await request(`/habits/${item.id}/entries/2026-11-30`, 'PUT', { timeEntryId: 'linked' })
    expect(checkIn.value).toBe(45)
    const progress = await request('/progress?from=2026-11-29&to=2026-11-30')
    expect(progress.timeDistribution).toEqual([
      { date: '2026-11-29', category: 'study', goalId: null, minutes: 30 },
      { date: '2026-11-30', category: 'study', goalId: null, minutes: 45 },
    ])
  })

  it('offers offline coping and keeps missing experiment measurements explicit', async () => {
    expect((await request('/resist', 'POST', { trigger: 'stress' })).checkInMinutes).toBe(5)
    const item = await request('/experiments', 'POST', {
      title: 'Study block', question: 'What did I record?', metric: 'Minutes', change: 'Morning block',
      startDate: '2026-11-20', endDate: '2026-11-30', baseline: [10, 20],
    }, 201)
    const result = await request(`/experiments/${item.id}/results`)
    expect(result.baseline).toEqual({ count: 2, mean: 15 })
    expect(result.comparison).toEqual({ count: 0, mean: null })
  })
})

it.each([
  ['boolean', 1, [1, 0], ['success', 'failed']],
  ['minutes', 30, [30, 15], ['success', 'partial']],
  ['hours', 2, [2, 1], ['success', 'partial']],
  ['quantity', 5, [5, 3], ['success', 'partial']],
  ['frequency', 3, [3, 1], ['success', 'partial']],
  ['upper', 10, [10, 11], ['success', 'failed']],
  ['lower', 10, [10, 9], ['success', 'partial']],
  ['abstinence', 0, [0, 1], ['success', 'failed']],
] as const)('scores %s values against their tracking rule', async (mode, target, values, outcomes) => {
  const item = await request('/habits', 'POST', { title: mode, type: 'build', startDate: '2026-11-29', mode, target }, 201)
  for (const [index, value] of values.entries()) {
    await request(`/habits/${item.id}/entries/2026-11-${29 + index}`, 'PUT', { value })
  }
  const result = await request(`/habits/${item.id}/history?from=2026-11-29`)
  expect(result.periods.filter((entry: { entry: object | null }) => entry.entry).map((entry: { status: string }) => entry.status)).toEqual(outcomes)
  expect(result).toMatchObject({ recorded: 2, scheduled: 2, elapsed: 2, completionRate: 0.5 })
})

it('counts weekly periods once, retains edits, and excludes skipped and future periods from adherence', async () => {
  const item = await request('/habits', 'POST', {
    title: 'Weekly', type: 'challenge', startDate: '2026-11-10', endDate: '2026-12-12',
    frequency: 'weekly', mode: 'frequency', target: 2,
  }, 201)
  const first = await request(`/habits/${item.id}/entries/2026-11-12`, 'PUT', { value: 1, notes: 'First attempt' })
  vi.setSystemTime(new Date('2026-11-30T10:01:00Z'))
  const corrected = await request(`/habits/${item.id}/entries/2026-11-13`, 'PUT', { value: 2, notes: 'Corrected' })
  expect(corrected).toMatchObject({ periodDate: '2026-11-09', createdAt: first.createdAt })
  expect(corrected.updatedAt).not.toBe(first.updatedAt)
  await request(`/habits/${item.id}/entries/2026-11-18`, 'PUT', { status: 'skipped' })
  await request(`/habits/${item.id}`, 'PATCH', { target: 4 })
  const history = await request(`/habits/${item.id}/history?from=2026-11-10&to=2026-12-12`)
  expect(history).toMatchObject({ recorded: 1, scheduled: 5, elapsed: 4, completionRate: 1, bestStreak: 1,
    counts: { success: 1, skipped: 1, missing: 2, upcoming: 1 } })
  expect(history.periods.map((entry: { target: number }) => entry.target)).toEqual([2, 2, 2, 2, 4])
})

it('uses completed task occurrences and stopped timer segments as shared activity', async () => {
  const day = '2026-11-30'
  const check = await request('/habits', 'POST', { title: 'Check', type: 'build', startDate: day }, 201)
  const duration = await request('/habits', 'POST', { title: 'Timed', type: 'build', startDate: day, mode: 'hours', target: 1 }, 201)
  const taskResponse = await tasks.request('/', { method: 'POST', body: JSON.stringify({ title: 'Task', date: day, habitId: check.id }) }, env)
  expect(taskResponse.status).toBe(201)
  const { id } = await taskResponse.json<{ id: string }>()
  for (const status of ['complete', 'open', 'complete', 'complete']) {
    expect((await tasks.request('/' + id, { method: 'PATCH', body: JSON.stringify({ date: day, status }) }, env)).status).toBe(200)
    const history = await request(`/habits/${check.id}/history?from=${day}`)
    expect(history.recorded).toBe(status === 'complete' ? 1 : 0)
  }
  await tasks.request('/' + id, { method: 'DELETE' }, env)
  expect((await request(`/habits/${check.id}/history?from=${day}`)).counts.success).toBe(1)
  const timerResponse = await time.request('/start', { method: 'POST', body: JSON.stringify({ title: 'Timer', habitId: duration.id }) }, env)
  expect(timerResponse.status).toBe(201)
  const timer = await timerResponse.json<{ id: string }>()
  for (const [op, elapsed] of [['pause', 30], ['resume', 15], ['stop', 30]] as const) {
    vi.setSystemTime(Date.now() + elapsed * 60000)
    expect((await time.request(`/${timer.id}/${op}`, { method: 'POST' }, env)).status).toBe(200)
  }
  const path = `/habits/${duration.id}/history?from=${day}`
  expect((await request(path)).periods[0].entry).toEqual({ value: 1, source: 'time' })
  await request(`/habits/${duration.id}/entries/${day}`, 'PUT', { timeEntryId: timer.id })
  expect((await request(path)).periods[0].entry.value).toBe(1)
  expect(sqlite.prepare('SELECT count(*) AS count FROM time_entries').get()?.count).toBe(1)
})

it('cancels pending habit and Quran delivery retries and sends a rescheduled revision once', async () => {
  sqlite.exec("UPDATE settings SET recipient='owner@example.test'")
  const habit = await request('/habits', 'POST', { title: 'Private', type: 'build', startDate: '2026-11-30', reminder: '12:00' }, 201)
  const quran = await request('/quran', 'POST', {
    date: '2026-11-29', kind: 'revision', unit: 'duration', minutes: 10, reminder: '12:00',
  }, 201)
  const unavailable = vi.fn(async () => { throw new Error('test transport unavailable') })
  await dispatch(env, Date.now(), unavailable)
  expect(unavailable).toHaveBeenCalledTimes(2)
  await request(`/habits/${habit.id}/entries/2026-11-30`, 'PUT', { value: 1 })
  await request(`/quran/${quran.id}/revisions`, 'POST', { date: '2026-11-30', recall: 2 }, 201)
  vi.setSystemTime(Date.now() + 5 * 60000)
  const send = vi.fn(async () => 'provider-id')
  await dispatch(env, Date.now(), send)
  expect(send).not.toHaveBeenCalled()
  expect(sqlite.prepare("SELECT count(*) AS count FROM outbox WHERE status='cancelled'").get()?.count).toBe(2)
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
  await dispatch(env, Date.now(), send)
  await dispatch(env, Date.now(), send)
  expect(send).toHaveBeenCalledTimes(2)
  expect(sqlite.prepare("SELECT count(*) AS count FROM outbox WHERE status='sent'").get()?.count).toBe(2)
})

it('returns traceable research citations and scope limitations with every strategy', async () => {
  const strategies = await request('/knowledge')
  expect(strategies).toHaveLength(10)
  for (const strategy of strategies) {
    expect(strategy.sources.length).toBeGreaterThan(0)
    for (const source of strategy.sources) {
      expect(source).toMatchObject({ title: expect.any(String), year: expect.any(Number), limitation: expect.any(String),
        url: 'https://doi.org/' + source.doi })
    }
  }
})

it('preserves existing completed task associations when the link migration runs', () => {
  const legacy = new DatabaseSync(':memory:')
  try {
    for (const file of ['0001_core.sql', '0002_domain.sql']) {
      legacy.exec(readFileSync(new URL('../migrations/' + file, import.meta.url), 'utf8'))
    }
    legacy.exec(`
      INSERT INTO tasks(id,title,date,duration,priority,kind,repeat,notes,allowDowntime,habitId)
      VALUES('task','Task','2026-11-29',30,0,'task','daily','',0,'habit');
      INSERT INTO task_occurrences(taskId,date,newDate,status) VALUES
      ('task','2026-11-29','2026-11-30','complete'),('task','2026-11-30',NULL,'skipped');`)
    legacy.exec(readFileSync(new URL('../migrations/0004_domain_links.sql', import.meta.url), 'utf8'))
    expect(legacy.prepare('SELECT date, newDate, status, habitId FROM task_occurrences ORDER BY date').all()).toEqual([
      { date: '2026-11-29', newDate: '2026-11-30', status: 'complete', habitId: 'habit' },
      { date: '2026-11-30', newDate: null, status: 'skipped', habitId: null },
    ])
  } finally {
    legacy.close()
  }
})

it('honors a core snooze for a domain reminder through later scans', async () => {
  sqlite.exec("UPDATE settings SET recipient='owner@example.test'")
  const habit = await request('/habits', 'POST', {
    title: 'Weekly habit', type: 'build', startDate: '2026-11-30', frequency: 'weekly', reminder: '12:05',
  }, 201)
  const send = vi.fn(async () => 'provider-id')
  await dispatch(env, Date.now(), send)
  const due = Date.parse('2026-12-01T10:00:00Z')
  const id = 'domain:habit:' + habit.id + ':2026-11-30'
  const snooze = await reminders.request('/' + id, { method: 'PATCH', body: JSON.stringify({ due }) }, env)
  expect(snooze.status).toBe(200)
  await dispatch(env, Date.now() + 5 * 60000, send)
  expect(send).not.toHaveBeenCalled()
  await dispatch(env, due, send)
  await dispatch(env, due, send)
  expect(send).toHaveBeenCalledTimes(1)
})

it('claims an unassigned time entry for just one habit', async () => {
  const day = '2026-11-30'
  const create = (title: string) => request('/habits', 'POST', { title, type: 'build', startDate: day, mode: 'minutes' }, 201)
  const first = await create('First')
  const second = await create('Second')
  const response = await time.request('/manual', { method: 'POST', body: JSON.stringify({
    title: 'Shared entry', start: Date.now() - 20 * 60000, end: Date.now(),
  }) }, env)
  expect(response.status).toBe(201)
  const entry = await response.json<{ id: string }>()
  await request(`/habits/${first.id}/entries/${day}`, 'PUT', { timeEntryId: entry.id })
  await request(`/habits/${second.id}/entries/${day}`, 'PUT', { timeEntryId: entry.id }, 400)
  expect(sqlite.prepare('SELECT habitId FROM time_entries WHERE id=?').get(entry.id)?.habitId).toBe(first.id)
  expect((await request(`/habits/${second.id}/history?from=${day}`)).recorded).toBe(0)
})

it('reads the effective habit version before and after a scheduled edit', async () => {
  const item = await request('/habits', 'POST', { title: 'Before', type: 'build', startDate: '2026-11-28' }, 201)
  await request(`/habits/${item.id}`, 'PATCH', { title: 'After', state: 'paused', effectiveDate: '2026-12-07' })
  expect(await request(`/habits/${item.id}`)).toMatchObject({ title: 'Before', state: 'active', effectiveDate: '2026-11-28' })
  expect((await request('/habits?date=2026-12-07'))[0]).toMatchObject({ title: 'After', state: 'paused', effectiveDate: '2026-12-07' })
  expect((await request('/progress?from=2026-11-28&to=2026-11-30')).habits[0].habit.title).toBe('Before')
})

it('recalculates Quran due dates from updated intervals and retains explicit reschedules', async () => {
  const item = await request('/quran', 'POST', { date: '2026-11-25', unit: 'duration', minutes: 10, kind: 'revision' }, 201)
  const path = `/quran/${item.id}`
  expect((await request(path, 'PATCH', { date: '2026-11-26', intervals: [2, 4, 8] })).dueDate).toBe('2026-11-28')
  const revised = await request(path + '/revisions', 'POST', { date: '2026-11-29', recall: 3 }, 201)
  const updated = await request(path, 'PATCH', { intervals: [2, 5, 10] })
  expect(updated).toMatchObject({ dueDate: '2026-12-04', revisions: revised.revisions })
  expect((await request(path, 'PATCH', { intervals: [2, 6, 12], dueDate: '2026-12-10' })).dueDate).toBe('2026-12-10')
})

it('ignores undeclared client fields while preserving existing record extensions', async () => {
  const item = await request('/goals', 'POST', { title: 'Goal', milestones: ['first'], extra: 'ignored' }, 201)
  expect(item.extra).toBeUndefined()
  sqlite.prepare("UPDATE domain_records SET payload=json_set(payload, '$.legacy', 'preserved') WHERE id=?").run(item.id)
  const edited = await request(`/goals/${item.id}`, 'PATCH', { title: 'New goal', legacy: 'overwrite' })
  expect(edited).toMatchObject({ title: 'New goal', milestones: ['first'], legacy: 'preserved' })
})
