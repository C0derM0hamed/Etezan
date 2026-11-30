import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAiRouter } from '../server/ai'
import domain from '../server/domain'
import { tasks } from '../server/tasks'
import { time } from '../server/time'
import { app as productionWorker } from '../server/index'
import { digest } from '../server/auth'
import type { AppEnv } from '../server/types'

let sqlite: DatabaseSync
let env: AppEnv['Bindings']
let worker: Hono<AppEnv>
const domainWrite = vi.fn(async (request: Parameters<Hono<AppEnv>['fetch']>[0]) => worker.fetch(request, env, workerContext))
const token = 'a'.repeat(64)
const workerContext = { waitUntil() {}, passThroughOnException() {}, props: {} }

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  for (const filename of ['0001_core.sql', '0002_domain.sql', '0003_ai.sql', '0004_domain_links.sql']) {
    sqlite.exec(readFileSync(new URL('../migrations/' + filename, import.meta.url), 'utf8'))
  }
  env = {
    GEMINI_SCOPE: 'professional',
    GEMINI_MODEL: 'gemini-test-model',
    GEMINI_API_KEY: 'mock-key',
    DB: {
      prepare(sql: string) {
        const statement = sqlite.prepare(sql)
        const bound = (...args: SQLInputValue[]) => ({
          first: async (key?: string) => {
            const row = statement.get(...args)
            return (key ? row?.[key] : row) ?? null
          },
          all: async () => ({ results: statement.all(...args) }),
          run: async () => ({ meta: statement.run(...args) }),
        })
        return { ...bound(), bind: bound }
      },
      async batch(statements: { run(): Promise<unknown> }[]) {
        sqlite.exec('BEGIN')
        try {
          const results = []
          for (const statement of statements) results.push(await statement.run())
          sqlite.exec('COMMIT')
          return results
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      },
    },
  } as unknown as AppEnv['Bindings']
  worker = new Hono<AppEnv>()
  worker.use('*', async (c, next) => {
    const owner = c.req.header('X-Test-Owner')
    if (owner) c.set('ownerId', owner)
    await next()
  })
  worker.route('/api/tasks', tasks)
  worker.route('/api/time', time)
  worker.route('/api/domain', domain)
  worker.route('/api/ai', createAiRouter(domainWrite))
  domainWrite.mockClear()
})

afterEach(() => {
  sqlite.close()
  vi.unstubAllGlobals()
})

function request(path: string, method = 'GET', body?: unknown, owner = 'owner-a', origin = 'https://etzan.test') {
  return worker.request('https://etzan.test/api/ai' + path, {
    method,
    headers: { Origin: origin, 'X-Etzan-Request': '1', 'Content-Type': 'application/json', 'X-Test-Owner': owner },
    body: body === undefined ? undefined : JSON.stringify(body),
  }, env, workerContext)
}

function mockGemini(part: Record<string, unknown>) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [part] } }],
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('AI assistant', () => {
  it('sends only predefined professional coaching context', async () => {
    const coaching = 'Practice answering a technical question with one example.'
    const fetchMock = mockGemini({ text: JSON.stringify({ reply: coaching }) })
    await request('/memory', 'POST', { kind: 'preference', text: 'private memory sentinel', visibility: 'summary' })
    const prompts = [
      ['Help me learn programming', 'practical debugging exercise'],
      ['دربني على مقابلة عمل', 'realistic practice question'],
      ['Help me start freelancing', 'defining project scope'],
      ['Help me prioritize my work', 'ranking deliverables'],
    ]
    for (const [message, expectedTopic] of prompts) {
      const result = await request('/chat', 'POST', { message, shareWithGemini: true })
      expect(await result.json()).toMatchObject({ source: 'gemini', reply: expect.stringContaining(coaching), proposal: null })
      const outbound = fetchMock.mock.lastCall?.[1].body
      expect(outbound).toContain(expectedTopic)
      expect(outbound).not.toContain(message)
      expect(outbound).not.toContain('private memory sentinel')
      expect(outbound).not.toContain('planning preference')
    }
  })

  it('keeps personal, mixed, ambiguous and opted-out requests offline', async () => {
    const fetchMock = mockGemini({ text: 'unused' })
    for (const message of [
      'daily plan', 'plan my Quran memorization', 'plan my workouts', 'help me build a habit',
      'Help me prepare for a job interview and plan time with my family',
      'Help me prioritize my work. I need to pick up my son',
      'create task: Review code and book a dentist appointment tomorrow',
      'create task: Private title tomorrow',
    ]) {
      const result = await request('/chat', 'POST', { message, shareWithGemini: true })
      expect(await result.json()).toMatchObject({ source: 'local' })
    }
    const result = await request('/chat', 'POST', { message: 'Help me learn programming' })
    expect(await result.json()).toMatchObject({ source: 'local' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('validates the Gemini tool and commits the locally validated arguments once', async () => {
    const fetchMock = mockGemini({ functionCall: { name: 'create_task', args: {} } })
    const result = await request('/chat', 'POST', { message: 'create task: Review code tomorrow', shareWithGemini: true })
    const { proposal, source } = await result.json() as { proposal: { id: string; state: string }; source: string }
    expect(source).toBe('gemini')
    expect(fetchMock.mock.calls[0][1].body).not.toMatch(/Review code|tomorrow/)
    expect(proposal.state).toBe('pending')
    expect(domainWrite).not.toHaveBeenCalled()
    const confirm = '/proposals/' + proposal.id + '/confirm'
    expect((await request(confirm, 'POST', { approved: false })).status).toBe(400)
    expect((await request(confirm, 'POST', { approved: true }, 'owner-b')).status).toBe(404)
    expect((await request(confirm, 'POST', { approved: true }, 'owner-a', 'https://other.test')).status).toBe(403)
    expect((await request(confirm, 'POST', { approved: true })).status).toBe(200)
    expect((await request(confirm, 'POST', { approved: true })).status).toBe(200)
    expect(domainWrite).toHaveBeenCalledTimes(1)
    const [forwarded] = domainWrite.mock.calls[0]
    expect(new URL(forwarded.url).pathname).toBe('/api/tasks')
    expect(forwarded.headers.get('Idempotency-Key')).toBe(proposal.id)
    expect(sqlite.prepare('SELECT title FROM tasks').all()).toEqual([{ title: 'Review code' }])
    expect(sqlite.prepare('SELECT action FROM audit_log').all()).toEqual([{ action: 'confirm_create_task' }])
  })

  it('creates an Arabic habit through the domain API while offline', async () => {
    const fetchMock = mockGemini({ text: 'unused' })
    const result = await request('/chat', 'POST', { message: 'أضف عادة: المشي' })
    const { proposal } = await result.json() as { proposal: { id: string; state: string } }
    expect(proposal.state).toBe('pending')
    expect((await request('/proposals/' + proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(200)
    const stored = await worker.request('https://etzan.test/api/domain/habits', {}, env)
    expect(await stored.json()).toMatchObject({ data: [{ title: 'المشي', type: 'build' }] })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('creates a seven-day challenge and starts a focus session only after confirmation', async () => {
    for (const message of ['create challenge: Read daily', 'start focus session: Read']) {
      const response = await request('/chat', 'POST', { message })
      const { proposal } = await response.json() as { proposal: { id: string } }
      expect((await request('/proposals/' + proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(200)
    }
    const result = await worker.request('https://etzan.test/api/domain/habits', {}, env)
    expect(await result.json()).toMatchObject({ data: [{ type: 'challenge' }] })
    expect(sqlite.prepare('SELECT title, category, status FROM time_entries').all())
      .toEqual([{ title: 'Read', category: 'focus', status: 'running' }])
  })

  it('authenticates both the proposal and reminder dispatch through the Worker', async () => {
    sqlite.prepare('INSERT INTO users (id, email) VALUES (1, ?)').run('owner@example.test')
    sqlite.prepare('INSERT INTO sessions VALUES (?, 1, 0, ?, ?)').run(await digest(token), Date.now() + 60_000, Date.now())
    const call = (path: string, body: unknown, authenticated = true) => productionWorker.request(
      'https://etzan.test/api/ai' + path,
      {
        method: 'POST', body: JSON.stringify(body),
        headers: {
          Origin: 'https://etzan.test', 'X-Etzan-Request': '1', 'Content-Type': 'application/json',
          ...(authenticated && { Cookie: '__Host-etzan_sid=' + token }),
        },
      }, env, workerContext,
    )
    expect((await call('/chat', { message: 'remind me to Read every evening' }, false)).status).toBe(401)
    const response = await call('/chat', { message: 'remind me to Read every evening' })
    const { proposal } = await response.json() as { proposal: { id: string } }
    expect(sqlite.prepare('SELECT id FROM reminders').all()).toEqual([])
    expect((await call('/proposals/' + proposal.id + '/confirm', { approved: true })).status).toBe(200)
    expect(sqlite.prepare('SELECT title, repeat FROM reminders').all()).toEqual([{ title: 'Read', repeat: 'daily' }])
  })

  it('expires proposals and never retries an uncertain external confirmation', async () => {
    const response = await request('/chat', 'POST', { message: 'create task: Review' })
    const { proposal } = await response.json() as { proposal: { id: string } }
    domainWrite.mockResolvedValueOnce(new Response(null, { status: 500 }))
    const path = '/proposals/' + proposal.id + '/confirm'
    expect((await request(path, 'POST', { approved: true })).status).toBe(503)
    expect((await request(path, 'POST', { approved: true })).status).toBe(409)
    expect(domainWrite).toHaveBeenCalledTimes(1)
    const expiring = await request('/chat', 'POST', { message: 'create task: Edit' })
    const expired = await expiring.json() as { proposal: { id: string } }
    sqlite.prepare('UPDATE ai_proposals SET expires_at = 0 WHERE id = ?').run(expired.proposal.id)
    expect((await request('/proposals/' + expired.proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(409)
    expect(domainWrite).toHaveBeenCalledTimes(1)
  })


  it('reconciles a create that commits before the destination returns a server error', async () => {
    const chat = await request('/chat', 'POST', { message: 'create task: Recoverable write' })
    const { proposal } = await chat.json() as { proposal: { id: string } }
    domainWrite.mockImplementationOnce(async forwarded => {
      expect((await worker.fetch(forwarded, env, workerContext)).status).toBe(201)
      return new Response(null, { status: 503 })
    })
    const path = '/proposals/' + proposal.id
    expect(await (await request(path + '/confirm', 'POST', { approved: true })).json())
      .toMatchObject({ proposal: { state: 'applied' } })
    expect((await request(path + '/confirm', 'POST', { approved: true })).status).toBe(200)
    expect(domainWrite).toHaveBeenCalledTimes(1)
    expect(sqlite.prepare('SELECT id FROM tasks').all()).toEqual([{ id: proposal.id }])
  })

  it('shows an uncertain proposal in owner history and records a verified outcome without a second write', async () => {
    const chat = await request('/chat', 'POST', { message: 'create task: Check destination' })
    const { proposal } = await chat.json() as { proposal: { id: string } }
    domainWrite.mockResolvedValueOnce(new Response(null, { status: 503 }))
    const path = '/proposals/' + proposal.id
    expect((await request(path + '/confirm', 'POST', { approved: true })).status).toBe(503)
    expect(await (await request('/proposals')).json()).toMatchObject({ proposals: [
      { id: proposal.id, preview: expect.stringContaining('Check destination'), recoverable: true, state: 'applying' },
    ] })
    expect(await (await request('/proposals', 'GET', undefined, 'owner-b')).json()).toMatchObject({ proposals: [] })
    expect((await request(path + '/recover', 'POST', { approved: true })).status).toBe(409)
    expect(await (await request(path + '/recover', 'POST', { approved: true, outcome: 'failed' })).json())
      .toMatchObject({ proposal: { state: 'failed', recoverable: false, preview: 'create_task' } })
    expect(domainWrite).toHaveBeenCalledTimes(1)
  })

  it('applies just the edited study plan after confirming its current revision', async () => {
    const response = await request('/chat', 'POST', { message: 'Create a Laravel interview study plan', locale: 'en' })
    const { proposal } = await response.json() as { proposal: { id: string; revision: number; items: unknown[] } }
    expect(proposal.items).toHaveLength(3)
    const path = '/proposals/' + proposal.id
    const items = [{ title: 'Trace middleware without notes', date: '2026-12-01', duration: 40 }]
    const edited = await request(path, 'PATCH', { items, revision: proposal.revision })
    const { proposal: preview } = await edited.json() as { proposal: { revision: number; items: unknown[]; preview: string } }
    expect(preview.items).toEqual(items)
    expect(preview.preview).toContain(items[0].title)
    expect((await request(path + '/confirm', 'POST', { approved: true, revision: proposal.revision })).status).toBe(409)
    expect(sqlite.prepare('SELECT id FROM tasks').all()).toEqual([])
    const confirm = () => request(path + '/confirm', 'POST', { approved: true, revision: preview.revision })
    expect(await (await confirm()).json()).toMatchObject({ proposal: { state: 'applied' } })
    expect((await confirm()).status).toBe(200)
    expect(sqlite.prepare('SELECT title,date,duration FROM tasks').all()).toEqual(items)
  })

  it('moves a named open task only after confirmation', async () => {
    sqlite.prepare("INSERT INTO tasks(id,title,date,time,duration,priority,kind,repeat,notes,allowDowntime) VALUES ('gym','Gym session','2026-12-01','09:00',30,0,'task','none','',0)").run()
    const chat = await request('/chat', 'POST', { message: 'Move my Gym session from 2026-12-01 to 2026-12-02' })
    const { proposal } = await chat.json() as { proposal: { id: string; action: string; preview: string } }
    expect(proposal).toMatchObject({ action: 'reschedule_task', preview: expect.stringContaining('2026-12-02 09:00') })
    expect(sqlite.prepare('SELECT taskId FROM task_occurrences').all()).toEqual([])
    expect((await request('/proposals/' + proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(200)
    expect(sqlite.prepare('SELECT taskId,date,newDate FROM task_occurrences').all()).toEqual([
      { taskId: 'gym', date: '2026-12-01', newDate: '2026-12-02' },
    ])
  })

  it('keeps Quran and behavioral records, check-ins, and coping guidance inside Etzan', async () => {
    const fetchMock = mockGemini({ text: 'unused' })
    const use = async (message: string) => {
      const response = await request('/chat', 'POST', { message, locale: 'en', shareWithGemini: true })
      expect(response.status).toBe(200)
      const result = await response.json() as { source: string; reply: string; proposal: { id: string } | null }
      expect(result.source).toBe('local')
      if (result.proposal) expect((await request('/proposals/' + result.proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(200)
      return result
    }
    await use('جدول مراجعة القرآن ٢٠ دقيقة في غداً')
    const habit = await request('/chat', 'POST', { message: 'add habit: Private habit' })
    const { proposal } = await habit.json() as { proposal: { id: string } }
    expect((await request('/proposals/' + proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(200)
    await use('log incident: Private habit | Private notes ٢ | second detail')
    await use('Log Urge: Private habit | ٨')
    await use('record check-in: Private habit | partial')
    expect((await use('Help me resist, I am stressed')).reply).toContain('In five minutes')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sqlite.prepare("SELECT resource FROM domain_records ORDER BY resource").all()).toEqual([
      { resource: 'habits' }, { resource: 'incidents' }, { resource: 'quran' }, { resource: 'urges' },
    ])
    expect(sqlite.prepare("SELECT json_extract(payload, '$.notes') notes FROM domain_records WHERE resource = 'incidents'").get())
      .toEqual({ notes: 'Private notes ٢ | second detail' })
    expect(sqlite.prepare("SELECT json_extract(payload, '$.status') status FROM domain_habit_entries").all())
      .toEqual([{ status: 'partial' }])
  })

  it('audits a rejected memory proposal as rejected when memory is disabled', async () => {
    await request('/memory', 'PATCH', { enabled: false })
    const chat = await request('/chat', 'POST', { message: 'remember this preference' })
    const { proposal } = await chat.json() as { proposal: { id: string } }
    expect((await request('/proposals/' + proposal.id + '/confirm', 'POST', { approved: true })).status).toBe(409)
    expect(sqlite.prepare('SELECT action FROM audit_log').all()).toEqual([{ action: 'reject_propose_memory_update' }])
  })

  it('keeps Gemini disabled even with credentials unless the professional scope is enabled', async () => {
    delete env.GEMINI_SCOPE
    const fetchMock = mockGemini({ text: 'unused' })
    const response = await request('/test', 'POST', {})
    expect(await response.json()).toMatchObject({ status: 'not_configured', model: null, usage: { used: 0 } })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a provider-injected tool or argument', async () => {
    mockGemini({ functionCall: { name: 'delete_task', args: { approved: true } } })
    const result = await request('/chat', 'POST', { message: 'create task: Review code', shareWithGemini: true })
    expect(await result.json()).toMatchObject({ source: 'local', proposal: null, providerStatus: 'error' })
    expect(domainWrite).not.toHaveBeenCalled()
  })

  it('applies and undoes a private memory proposal and exports only the owner’s data', async () => {
    const result = await request('/chat', 'POST', { message: 'تذكر جلسات قصيرة', shareWithGemini: true })
    const { proposal } = await result.json() as { proposal: { id: string } }
    const path = '/proposals/' + proposal.id
    const confirmed = await request(path + '/confirm', 'POST', { approved: true })
    expect(await confirmed.json()).toMatchObject({ proposal: { state: 'applied', undoable: true } })
    const exported = await request('/memory/export')
    expect(exported.headers.get('Content-Disposition')).toContain('attachment')
    expect(await exported.json()).toMatchObject({ entries: [{ text: 'جلسات قصيرة', visibility: 'private' }] })
    expect(await (await request('/memory', 'GET', undefined, 'owner-b')).json()).toMatchObject({ entries: [] })
    expect((await request(path + '/undo', 'POST', { approved: true })).status).toBe(200)
    expect((await request(path + '/undo', 'POST', { approved: true })).status).toBe(200)
    expect(await (await request('/memory')).json()).toMatchObject({ entries: [] })
    expect(sqlite.prepare('SELECT payload FROM ai_proposals').get()).toMatchObject({ payload: '{}' })
  })

  it('tests the configured Gemini model and charges its retries to the app budget', async () => {
    const fetchMock = mockGemini({ text: JSON.stringify({ reply: 'OK' }) })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }))
    const response = await request('/test', 'POST', {})
    expect(await response.json()).toMatchObject({ status: 'connected', model: 'gemini-test-model', usage: { used: 2 } })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent')
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('x-goog-api-key')).toBe('mock-key')
  })

  it('uses the local fallback when the provider quota is exhausted', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 429 }))
    vi.stubGlobal('fetch', fetchMock)
    for (let count = 0; count < 2; count++) {
      const result = await request('/chat', 'POST', { message: 'Plan my workweek', shareWithGemini: true })
      expect(await result.json()).toMatchObject({ source: 'local', providerStatus: 'quota_exhausted' })
    }
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const status = await request('/status')
    expect(await status.json()).toMatchObject({ status: 'quota_exhausted', usage: { used: 1, limit: 10 } })
  })
})
