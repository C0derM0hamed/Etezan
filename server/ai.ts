import { Temporal } from '@js-temporal/polyfill'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { classify, localReply, type Action } from './ai-intent'
import { providerStatus, runProvider } from './ai-provider'
import { professionalRequest } from './ai-scope'
import { advancedCommand, prepareAdvanced, studyItems, studyPreview, type AdvancedAction } from './ai-workflows'
import { markProposalWrite } from './ai-write-id'
import { dayTasks } from './tasks'
import type { AppEnv } from './types'

type Ctx = Context<AppEnv>
type Dispatch = (request: Parameters<Hono<AppEnv>['fetch']>[0], env: AppEnv['Bindings'], ctx: Ctx['executionCtx']) => Response | Promise<Response>
type ProposalAction = Action | AdvancedAction
type Proposal = {
  id: string; action: ProposalAction; preview: string; state: string; expiresAt: number
  payload: string; result_id: string | null; changedAt: number
}
type Entry = { id: string; kind: string; text: string; visibility: string; updatedAt: number }
const kind = z.enum(['preference', 'availability', 'goal', 'routine', 'skill', 'constraint', 'progress'])
const entrySchema = z.strictObject({ kind, text: z.string().trim().min(1).max(1_000), visibility: z.enum(['private', 'summary']) })
const chatSchema = z.strictObject({
  message: z.string().trim().min(1).max(2_000),
  locale: z.enum(['ar', 'en']).default('ar'),
  shareWithGemini: z.boolean().default(false),
})
const approval = z.strictObject({ approved: z.literal(true) })
const proposalFields = 'id, action, preview, state, expires_at AS expiresAt, payload, result_id, changed_at AS changedAt'
const entryFields = 'id, kind, text, visibility, updated_at AS updatedAt'
const errors = { bad: 'Invalid request', missing: 'Not found', conflict: 'Action is unavailable or expired' }

async function readBody<T>(c: Ctx, schema: z.ZodType<T>) {
  const data = schema.safeParse(await c.req.json().catch(() => null))
  return data.success ? data.data : null
}

function view(row: Proposal) {
  const expired = row.state === 'pending' && Date.now() >= row.expiresAt
  return {
    id: row.id, action: row.action, preview: expired ? row.action : row.preview, state: row.state, expiresAt: row.expiresAt,
    ...(!expired && row.state === 'pending' && row.action === 'generate_study_plan' && {
      items: studyItems.parse(JSON.parse(row.payload).items), revision: row.changedAt,
    }),
    recoverable: row.state === 'applying' && (row.result_id === 'uncertain' || Date.now() - row.changedAt >= 60_000),
    undoable: row.action === 'propose_memory_update' && row.state === 'applied' && Date.now() < row.expiresAt,
  }
}

function loadProposal(c: Ctx) {
  return c.env.DB.prepare(`SELECT ${proposalFields} FROM ai_proposals WHERE id = ? AND owner_id = ?`)
    .bind(c.req.param('id'), c.get('ownerId')).first<Proposal>()
}

function audit(c: Ctx, action: string, row: Proposal, now: number) {
  return c.env.DB.prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, created_at)
    SELECT 'ai', CASE WHEN state = 'failed' AND ? = 'confirm_propose_memory_update'
      THEN 'reject_propose_memory_update' ELSE ? END, 'proposal', id, ? FROM ai_proposals WHERE id = ? AND owner_id = ? AND changes() = 1`)
    .bind(action, action, now, row.id, c.get('ownerId'))
}

async function memoryEnabled(c: Ctx) {
  const enabled = await c.env.DB.prepare('SELECT enabled FROM ai_memory_settings WHERE owner_id = ?')
    .bind(c.get('ownerId')).first<number>('enabled')
  return enabled !== 0
}

async function memory(c: Ctx) {
  const [enabled, rows] = await Promise.all([
    memoryEnabled(c),
    c.env.DB.prepare(`SELECT ${entryFields} FROM ai_memory WHERE owner_id = ? ORDER BY updated_at DESC, id LIMIT 250`)
      .bind(c.get('ownerId')).all<Entry>(),
  ])
  return { enabled, entries: rows.results }
}

async function saveProposal(c: Ctx, action: ProposalAction, payload: Record<string, unknown>, preview: string) {
  const owner = c.get('ownerId')
  const now = Date.now()
  await c.env.DB.prepare(`UPDATE ai_proposals SET payload = '{}', preview = action
    WHERE owner_id = ? AND expires_at <= ? AND state = 'pending' AND payload != '{}'`).bind(owner, now).run()
  return c.env.DB.prepare(`INSERT INTO ai_proposals
    (id, owner_id, action, payload, preview, state, expires_at, created_at, changed_at)
    SELECT ?, ?, ?, ?, ?, 'pending', ?, ?, ?
    WHERE (SELECT count(*) FROM ai_proposals WHERE owner_id = ? AND state = 'pending' AND expires_at > ?) < 25
    RETURNING ${proposalFields}`)
    .bind(crypto.randomUUID(), owner, action, JSON.stringify(payload), preview, now + 900_000, now, now, owner, now)
    .first<Proposal>()
}

const targets: Partial<Record<ProposalAction, { path: string; table: string; resource?: string }>> = {
  create_task: { path: '/api/tasks', table: 'tasks' },
  create_reminder: { path: '/api/reminders', table: 'reminders' },
  start_focus_session: { path: '/api/time/start', table: 'time_entries' },
  create_habit: { path: '/api/domain/habits', table: 'domain_records', resource: 'habits' },
  create_challenge: { path: '/api/domain/habits', table: 'domain_records', resource: 'habits' },
  create_goal: { path: '/api/domain/goals', table: 'domain_records', resource: 'goals' },
  schedule_quran_review: { path: '/api/domain/quran', table: 'domain_records', resource: 'quran' },
  log_behavior_incident: { path: '/api/domain/incidents', table: 'domain_records', resource: 'incidents' },
  log_urge: { path: '/api/domain/urges', table: 'domain_records', resource: 'urges' },
}

async function destinationWritten(db: D1Database, row: Proposal) {
  const target = targets[row.action]
  if (target) {
    const query = db.prepare(`SELECT id FROM ${target.table} WHERE id = ?${target.resource ? ' AND resource = ?' : ''}`)
    return Boolean(await (target.resource ? query.bind(row.id, target.resource) : query.bind(row.id)).first())
  }
  const payload = JSON.parse(row.payload)
  if (row.action === 'reschedule_task' && payload.id) {
    return Boolean(await db.prepare('SELECT 1 FROM task_occurrences WHERE taskId = ? AND date = ? AND newDate = ?')
      .bind(payload.id, payload.occurrenceDate, payload.newDate).first())
  }
  return false
}

export function createAiRouter(dispatch?: Dispatch) {
  const app = new Hono<AppEnv>()
  app.use('*', async (c, next) => {
    if (!c.get('ownerId')) return c.json({ error: 'Unauthorized' }, 401)
    if (c.req.method !== 'GET' && (
      c.req.header('Origin') !== new URL(c.req.url).origin || c.req.header('X-Etzan-Request') !== '1'
    )) return c.json({ error: 'Invalid request origin' }, 403)
    await next()
    c.header('Cache-Control', 'private, no-store')
  })
  app.use('*', bodyLimit({ maxSize: 16_384, onError: c => c.json({ error: 'Request too large' }, 413) }))
  app.onError((_error, c) => c.json({ error: 'AI service unavailable' }, 503))

  app.get('/status', async c => c.json(await providerStatus(c.env)))
  app.post('/test', async c => {
    const test = await runProvider(c.env, { kind: 'test' })
    return c.json({ ...(await providerStatus(c.env)), status: test.status })
  })

  app.get('/memory', async c => c.json(await memory(c)))
  app.get('/memory/export', async c => {
    c.header('Content-Disposition', 'attachment; filename="etzan-memory.json"')
    return c.json(await memory(c))
  })
  app.patch('/memory', async c => {
    const input = await readBody(c, z.strictObject({ enabled: z.boolean() }))
    if (!input) return c.json({ error: errors.bad }, 400)
    await c.env.DB.prepare(`INSERT INTO ai_memory_settings VALUES (?, ?)
      ON CONFLICT(owner_id) DO UPDATE SET enabled = excluded.enabled`)
      .bind(c.get('ownerId'), Number(input.enabled)).run()
    return c.json(await memory(c))
  })
  app.post('/memory', async c => {
    const input = await readBody(c, entrySchema.extend({ visibility: entrySchema.shape.visibility.default('private') }))
    if (!input) return c.json({ error: errors.bad }, 400)
    const entry = await c.env.DB.prepare(`INSERT INTO ai_memory
      SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM ai_memory WHERE owner_id = ?) < 250
      RETURNING ${entryFields}`)
      .bind(crypto.randomUUID(), c.get('ownerId'), input.kind, input.text, input.visibility, Date.now(), c.get('ownerId')).first<Entry>()
    return entry ? c.json({ entry }, 201) : c.json({ error: 'Memory is full' }, 409)
  })
  app.patch('/memory/:id', async c => {
    const input = await readBody(c, entrySchema.partial())
    if (!input || !Object.keys(input).length) return c.json({ error: errors.bad }, 400)
    const entry = await c.env.DB.prepare(`UPDATE ai_memory
      SET kind = coalesce(?, kind), text = coalesce(?, text), visibility = coalesce(?, visibility), updated_at = max(updated_at + 1, ?)
      WHERE id = ? AND owner_id = ? RETURNING ${entryFields}`)
      .bind(input.kind ?? null, input.text ?? null, input.visibility ?? null, Date.now(), c.req.param('id'), c.get('ownerId')).first<Entry>()
    return entry ? c.json({ entry }) : c.json({ error: errors.missing }, 404)
  })
  app.delete('/memory/:id', async c => {
    const result = await c.env.DB.prepare('DELETE FROM ai_memory WHERE id = ? AND owner_id = ?')
      .bind(c.req.param('id'), c.get('ownerId')).run()
    return result.meta.changes ? c.body(null, 204) : c.json({ error: errors.missing }, 404)
  })

  app.post('/chat', async c => {
    const input = await readBody(c, chatSchema)
    if (!input) return c.json({ error: errors.bad }, 400)
    const { intent, draft } = classify(input.message)
    const command = draft ? undefined : advancedCommand(input.message)
    if (command) {
      const advanced = await prepareAdvanced(c.env.DB, command, input.locale)
      const proposal = advanced.draft && (dispatch || advanced.draft.action === 'generate_study_plan')
        ? await saveProposal(c, advanced.draft.action, advanced.draft.payload, advanced.draft.preview) : null
      if (advanced.draft && !proposal) return c.json({ error: dispatch ? 'Too many pending proposals' : errors.conflict }, dispatch ? 429 : 409)
      return c.json({ reply: advanced.reply ?? localReply(undefined, input.locale, Boolean(proposal)),
        source: 'local', proposal: proposal && view(proposal), providerStatus: (await providerStatus(c.env)).status })
    }
    const request = input.shareWithGemini ? professionalRequest(input.message, input.locale, draft) : undefined
    const result = request ? await runProvider(c.env, request) : await providerStatus(c.env)
    const generated = 'reply' in result ? result.reply : undefined
    let proposal: Proposal | null = null
    const acceptedAction = Boolean(draft && 'action' in result && result.action === draft.action)
    const invalidOutput = 'invalidOutput' in result && result.invalidOutput
    if (draft && !invalidOutput && (result.status !== 'connected' || !request || acceptedAction)) {
      let payload: Record<string, unknown> = { title: draft.title }
      let details = draft.title
      if (draft.action === 'propose_memory_update') {
        payload = { text: draft.title }
      } else if (draft.action === 'start_focus_session') {
        details += input.locale === 'ar' ? ' · يبدأ المؤقت بعد التأكيد' : ' · Timer starts on confirmation'
        payload.category = 'focus'
      } else {
        const settings = await c.env.DB.prepare('SELECT timezone FROM settings WHERE id = 1').first<string>('timezone')
        if (!settings) return c.json({ error: 'Set an account timezone first' }, 409)
        const now = Temporal.Now.zonedDateTimeISO(settings)
        const today = now.toPlainDate()
        const date = draft.date === 'tomorrow' || /^غد/u.test(draft.date ?? '') ? today.add({ days: 1 }).toString()
          : draft.date && draft.date !== 'today' && draft.date !== 'اليوم' ? draft.date : today.toString()
        if (!z.iso.date().safeParse(date).success || (draft.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time))) {
          return c.json({ error: 'Invalid date or time' }, 400)
        }
        if (draft.action !== 'create_goal' || draft.date) {
          details += ` — ${date}${draft.time ? ' ' + draft.time : ''} (${settings})`
        }
        if (draft.action === 'create_goal') {
          if (draft.time) return c.json({ error: 'Goals accept a deadline date without a time' }, 400)
          if (draft.date) payload.deadline = date
        } else if (draft.action === 'create_habit' || draft.action === 'create_challenge') {
          if (draft.time) return c.json({ error: 'Use Reminders to schedule a habit notification' }, 400)
          const challenge = draft.action === 'create_challenge'
          const endDate = challenge ? Temporal.PlainDate.from(date).add({ days: 6 }).toString() : undefined
          details += endDate ? ` – ${endDate}` : ''
          details += input.locale === 'ar' ? ' · يوميًا' : ' · Daily'
          payload = {
            ...payload, type: challenge ? 'challenge' : 'build', startDate: date,
            frequency: 'daily', mode: 'boolean', target: 1, endDate,
          }
        } else if (draft.action === 'create_task') {
          payload = { ...payload, date, ...(draft.time && { time: draft.time }) }
        } else if (draft.time) {
          try {
            let due = Temporal.PlainDateTime.from(date + 'T' + draft.time).toZonedDateTime(settings, { disambiguation: 'reject' })
            if (!draft.date && draft.repeat && Temporal.ZonedDateTime.compare(due, now) <= 0) {
              due = due.add({ days: 1 })
              details = `${draft.title} — ${due.toPlainDate()} ${draft.time} (${settings})`
            }
            if (Temporal.ZonedDateTime.compare(due, now) <= 0) return c.json({ error: 'Choose a future reminder time' }, 400)
            if (draft.repeat) details += input.locale === 'ar' ? ' · يوميًا' : ' · Daily'
            payload = { ...payload, due: due.epochMilliseconds, repeat: draft.repeat ?? 'none' }
          } catch {
            return c.json({ error: 'Choose an unambiguous local time' }, 400)
          }
        }
      }
      const valid = draft.action !== 'create_reminder' || 'due' in payload
      if (valid && (dispatch || draft.action === 'propose_memory_update')) {
        proposal = await saveProposal(c, draft.action, payload, details)
        if (!proposal) return c.json({ error: 'Too many pending proposals' }, 429)
      }
    }
    let localSummary = ''
    if (!draft && (intent === 'plan' || intent === 'progress')) {
      const zone = await c.env.DB.prepare('SELECT timezone FROM settings WHERE id = 1').first<string>('timezone')
      if (zone) {
        const date = Temporal.Now.zonedDateTimeISO(zone).toPlainDate().toString()
        const tasks = await dayTasks(c.env.DB, date)
        const complete = tasks.filter(task => task.status === 'complete').length
        const open = tasks.filter(task => task.status === 'open').length
        localSummary = input.locale === 'ar'
          ? `اليوم: ${open} مهام مفتوحة و${complete} مكتملة. `
          : `Today: ${open} open and ${complete} completed tasks. `
      }
    }
    return c.json({
      reply: localSummary + (generated ?? localReply(intent, input.locale, Boolean(proposal), draft ? undefined : input.message)),
      source: (generated || acceptedAction) && 'source' in result ? result.source ?? 'local' : 'local',
      proposal: proposal && view(proposal),
      providerStatus: result.status,
    })
  })

  app.get('/proposals', async c => {
    const before = c.req.query('before')
    const cursor = z.coerce.number().int().positive().safeParse(before ?? Number.MAX_SAFE_INTEGER)
    if (!cursor.success) return c.json({ error: errors.bad }, 400)
    const rows = await c.env.DB.prepare(`SELECT ${proposalFields} FROM ai_proposals WHERE owner_id = ? AND rowid < ?
      ORDER BY rowid DESC LIMIT 51`).bind(c.get('ownerId'), cursor.data).all<Proposal>()
    // Use a separate cursor query only when another page exists.
    const last = rows.results[49]
    const nextBefore = rows.results.length > 50
      ? await c.env.DB.prepare('SELECT rowid FROM ai_proposals WHERE id = ? AND owner_id = ?')
        .bind(last.id, c.get('ownerId')).first<number>('rowid') : null
    return c.json({ proposals: rows.results.slice(0, 50).map(view), nextBefore })
  })

  app.patch('/proposals/:id', async c => {
    const input = await readBody(c, z.strictObject({ items: studyItems, revision: z.int().positive() }))
    if (!input) return c.json({ error: errors.bad }, 400)
    const row = await loadProposal(c)
    if (!row) return c.json({ error: errors.missing }, 404)
    const now = Date.now()
    const updated = await c.env.DB.prepare(`UPDATE ai_proposals SET payload = ?, preview = ?, changed_at = max(changed_at + 1, ?)
      WHERE id = ? AND owner_id = ? AND action = 'generate_study_plan' AND state = 'pending' AND changed_at = ?
        AND expires_at > ? RETURNING ${proposalFields}`)
      .bind(JSON.stringify({ items: input.items }), studyPreview(input.items), now, row.id, c.get('ownerId'), input.revision, now)
      .first<Proposal>()
    return updated ? c.json({ proposal: view(updated) }) : c.json({ error: errors.conflict }, 409)
  })

  app.post('/proposals/:id/recover', async c => {
    const input = await readBody(c, z.strictObject({ approved: z.literal(true), outcome: z.enum(['applied', 'failed']).optional() }))
    if (!input) return c.json({ error: errors.bad }, 400)
    const row = await loadProposal(c)
    if (!row) return c.json({ error: errors.missing }, 404)
    if (row.state === 'applied' || row.state === 'failed') return c.json({ proposal: view(row) })
    if (!view(row).recoverable) return c.json({ error: errors.conflict }, 409)
    const written = await destinationWritten(c.env.DB, row)
    const state = written ? 'applied' : input.outcome
    if (!state) return c.json({ error: 'Check the destination and select the observed outcome' }, 409)
    const now = Date.now()
    const [updated] = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE ai_proposals SET state = ?, result_id = ?, changed_at = ?, payload = '{}', preview = action
        WHERE id = ? AND owner_id = ? AND state = 'applying' AND changed_at = ?`)
        .bind(state, written && targets[row.action] ? row.id : null, now, row.id, c.get('ownerId'), row.changedAt),
      audit(c, 'recover_' + state + '_' + row.action, row, now),
    ])
    if (!updated.meta.changes) return c.json({ error: errors.conflict }, 409)
    return c.json({ proposal: view((await loadProposal(c))!) })
  })

  app.post('/proposals/:id/confirm', async c => {
    const input = await readBody(c, approval.extend({ revision: z.int().positive().optional() }))
    if (!input) return c.json({ error: errors.bad }, 400)
    const row = await loadProposal(c)
    if (!row) return c.json({ error: errors.missing }, 404)
    if (row.state === 'applied' || row.state === 'undone') return c.json({ proposal: view(row) })
    const now = Date.now()
    if (row.state !== 'pending' || row.expiresAt <= now || (row.action === 'generate_study_plan' && input.revision !== row.changedAt)) return c.json({ error: errors.conflict }, 409)
    if (row.action === 'create_reminder') {
      const payload = z.object({ due: z.int().gt(now) }).safeParse(JSON.parse(row.payload))
      if (!payload.success) return c.json({ error: 'Choose a future reminder time' }, 409)
    }
    const owner = c.get('ownerId')
    const db = c.env.DB
    const claim = db.prepare(`UPDATE ai_proposals SET state = 'applying', changed_at = ?
      WHERE id = ? AND owner_id = ? AND state = 'pending' AND expires_at > ? AND changed_at = ?`).bind(now, row.id, owner, now, row.changedAt)
    if (row.action === 'propose_memory_update') {
      const { text } = JSON.parse(row.payload) as { text: string }
      const applied = await db.batch([
        claim,
        db.prepare(`INSERT INTO ai_memory
          SELECT ?, ?, 'preference', ?, 'private', ?
          WHERE changes() = 1 AND coalesce((SELECT enabled FROM ai_memory_settings WHERE owner_id = ?), 1) = 1
          AND (SELECT count(*) FROM ai_memory WHERE owner_id = ?) < 250`).bind(row.id, owner, text, now, owner, owner),
        db.prepare(`UPDATE ai_proposals SET state = CASE WHEN changes() = 1 THEN 'applied' ELSE 'failed' END,
          result_id = CASE WHEN changes() = 1 THEN id ELSE NULL END, payload = '{}', preview = 'Memory entry'
          WHERE id = ? AND owner_id = ? AND state = 'applying' AND changed_at = ?`).bind(row.id, owner, now),
        audit(c, 'confirm_' + row.action, row, now),
      ])
      if (!applied[0].meta.changes || !applied[1].meta.changes) return c.json({ error: errors.conflict }, 409)
    } else if (row.action === 'generate_study_plan') {
      const items = studyItems.parse(JSON.parse(row.payload).items)
      const [claimed] = await db.batch([
        claim,
        // Date-only items have no timed overlap or parent constraint.
        db.prepare(`INSERT INTO tasks (id, title, date, duration, priority, kind, repeat, notes, allowDowntime)
          SELECT ? || ':' || key, json_extract(value, '$.title'), json_extract(value, '$.date'),
            json_extract(value, '$.duration'), 0, 'task', 'none', '', 0 FROM json_each(?) WHERE changes() = 1`)
          .bind(row.id, JSON.stringify(items)),
        db.prepare(`UPDATE ai_proposals SET state = 'applied', payload = '{}', preview = action
          WHERE id = ? AND owner_id = ? AND state = 'applying' AND changed_at = ? AND changes() = ?`)
          .bind(row.id, owner, now, items.length),
        audit(c, 'confirm_' + row.action, row, now),
      ])
      if (!claimed.meta.changes) return c.json({ error: errors.conflict }, 409)
    } else {
      let path = targets[row.action]?.path
      let method = 'POST'
      let body = row.payload
      if (row.action === 'reschedule_task') {
        const { id, date, newDate, occurrenceDate, title, time, duration } = JSON.parse(row.payload)
        const matches = (await dayTasks(db, date)).filter(task => task.id === id)
        const task = matches[0]
        if (matches.length !== 1 || task.occurrenceDate !== occurrenceDate || task.status !== 'open'
          || task.title !== title || task.time !== time || task.duration !== duration) {
          return c.json({ error: 'The original task changed. Request a new preview.' }, 409)
        }
        path = '/api/tasks/' + encodeURIComponent(id)
        method = 'PATCH'
        body = JSON.stringify({ date, newDate })
      } else if (row.action === 'record_checkin') {
        const { habitId, date, status } = JSON.parse(row.payload)
        path = '/api/domain/habits/' + encodeURIComponent(habitId) + '/entries/' + date
        method = 'PUT'
        body = JSON.stringify({ status })
      }
      if (!path || !dispatch) return c.json({ error: errors.conflict }, 409)
      if (!(await claim.run()).meta.changes) return c.json({ error: errors.conflict }, 409)
      const headers = new Headers({
        'Content-Type': 'application/json', 'Idempotency-Key': row.id,
        'Content-Length': String(new TextEncoder().encode(body).length),
        Origin: new URL(c.req.url).origin, 'X-Etzan-Request': '1',
      })
      const cookie = c.req.header('Cookie')
      if (cookie) headers.set('Cookie', cookie)
      const request = markProposalWrite(new Request(new URL(path, c.req.url), { method, headers, body }), row.id)
      const result = await Promise.resolve().then(() => dispatch(request, c.env, c.executionCtx)).catch(() => null)
      const uncertain = !result || result.status >= 500
      await result?.body?.cancel().catch(() => undefined)
      const written = uncertain && await destinationWritten(db, row).catch(() => false)
      const state = result?.ok || written ? 'applied' : uncertain ? 'applying' : 'failed'
      const event = state === 'applied' ? 'confirm_' : uncertain ? 'uncertain_' : 'reject_'
      const settledAt = Date.now()
      await db.batch([
        db.prepare(`UPDATE ai_proposals SET state = ?, changed_at = ?, result_id = ?,
          payload = CASE WHEN ? = 'applying' THEN payload ELSE '{}' END,
          preview = CASE WHEN ? = 'applying' THEN preview ELSE action END
          WHERE id = ? AND owner_id = ? AND state = 'applying' AND changed_at = ?`)
          .bind(state, settledAt, state === 'applying' ? 'uncertain' : state === 'applied' && targets[row.action] ? row.id : null,
            state, state, row.id, owner, now),
        audit(c, event + row.action, row, settledAt),
      ])
      if (state === 'applying') return c.json({ error: 'Action outcome is uncertain. Check the destination before resolving it in history.' }, 503)
      if (state === 'failed') return c.json({ error: 'The destination rejected the proposed change' }, 409)
    }
    const applied = await loadProposal(c)
    return applied ? c.json({ proposal: view(applied) }) : c.json({ error: errors.missing }, 404)
  })

  app.post('/proposals/:id/undo', async c => {
    if (!await readBody(c, approval)) return c.json({ error: errors.bad }, 400)
    const row = await loadProposal(c)
    if (!row) return c.json({ error: errors.missing }, 404)
    if (row.state === 'undone') return c.json({ proposal: view(row) })
    if (!view(row).undoable) return c.json({ error: errors.conflict }, 409)
    const owner = c.get('ownerId')
    const db = c.env.DB
    const now = Date.now()
    const results = await db.batch([
      db.prepare(`DELETE FROM ai_memory WHERE id = ? AND owner_id = ? AND updated_at =
        (SELECT changed_at FROM ai_proposals WHERE id = ? AND owner_id = ? AND state = 'applied' AND expires_at > ?)`)
        .bind(row.result_id, owner, row.id, owner, now),
      db.prepare(`UPDATE ai_proposals SET state = 'undone', changed_at = ?
        WHERE id = ? AND owner_id = ? AND state = 'applied' AND changes() = 1`).bind(now, row.id, owner),
      audit(c, 'undo_' + row.action, row, now),
    ])
    if (!results[1].meta.changes) return c.json({ error: errors.conflict }, 409)
    return c.json({ proposal: view({ ...row, state: 'undone' }) })
  })

  return app
}

export default createAiRouter()
