import type { AIProvider, ProfessionalTopic, ProviderRequest, ProviderResult, ProviderStatus } from './ai-provider'
import type { AppEnv } from './types'

type Bindings = AppEnv['Bindings']
function configuredModel(env: Bindings) {
  const model = env.GEMINI_MODEL?.trim()
  return env.GEMINI_SCOPE === 'professional' && env.GEMINI_API_KEY && model && /^gemini-[a-z0-9.-]{1,75}$/.test(model) ? model : null
}

function budget(env: Bindings) {
  const value = Number(('GEMINI_DAILY_LIMIT' in env && env.GEMINI_DAILY_LIMIT) || 10)
  return Number.isInteger(value) && value >= 1 && value <= 15 ? value : 10
}

async function providerStatus(env: Bindings) {
  const model = configuredModel(env)
  const day = new Date().toISOString().slice(0, 10)
  const limit = budget(env)
  const used = await env.DB.prepare('SELECT used FROM ai_usage WHERE day = ?').bind(day).first<number>('used') ?? 0
  const stored = model
    ? await env.DB.prepare('SELECT status, checked_at FROM ai_provider_status WHERE model = ?').bind(model)
      .first<{ status: ProviderStatus; checked_at: number }>()
    : null
  const recent = stored && Date.now() - stored.checked_at < (stored.status === 'quota_exhausted' ? 60_000 : 86_400_000)
  const status: ProviderStatus = !model ? 'not_configured' : used >= limit ? 'quota_exhausted' : recent ? stored.status : 'unverified'
  return { model, status, usage: { used, limit, resetsAt: new Date(Date.parse(day) + 86_400_000).toISOString() } }
}

const coachingPrompts: Record<ProfessionalTopic, string> = {
  programming: 'Teach software development with a practical debugging exercise and a way to check the answer.',
  interview: 'Coach the user for a job interview. Give a realistic practice question, an answer outline, and a self-check.',
  freelancing: 'Coach the user on freelancing. Give an actionable step for defining project scope and an example client question.',
  'work-planning': 'Help the user prioritize professional work. Give a method for ranking deliverables and a concrete example.',
}

async function respond(env: Bindings, request: ProviderRequest): Promise<ProviderResult> {
  const current = await providerStatus(env)
  if (!current.model || current.status === 'quota_exhausted') return { status: current.status }
  const model = current.model
  const action = request.kind === 'professional' && request.task === 'create_task'
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent'
  const text = request.kind === 'test' ? 'Return {"reply":"OK"}.'
    : request.task === 'create_task' ? 'Recommend a preview for creating a professional task.'
    : coachingPrompts[request.topic]
  const language = request.kind === 'professional' && request.locale === 'ar' ? 'Arabic' : 'English'
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: action
      ? 'Call the declared function to recommend a preview. The application supplies and validates its arguments locally.'
      : `Answer briefly in ${language}. Stay on the specified professional topic and give specific, practical guidance. Follow the exact response requested for a connection test.` }] },
    contents: [{ role: 'user', parts: [{ text }] }],
    ...(action ? {
      tools: [{ functionDeclarations: [{
        name: 'create_task',
        description: 'Recommend a preview for the action explicitly selected by the application.',
      }] }],
      toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['create_task'] } },
      generationConfig: { maxOutputTokens: 512 },
    } : {
      generationConfig: {
        maxOutputTokens: 512,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT', properties: { reply: { type: 'STRING' } }, required: ['reply'],
        },
      },
    }),
  })
  const save = async (status: ProviderStatus) => {
    await env.DB.prepare(`INSERT INTO ai_provider_status VALUES (?, ?, ?)
      ON CONFLICT(model) DO UPDATE SET status = excluded.status, checked_at = excluded.checked_at`)
      .bind(model, status, Date.now()).run()
    return status
  }
  const invalid = async () => ({ status: await save('error'), invalidOutput: true })
  for (let attempt = 0; attempt < 2; attempt++) {
    const reservation = await env.DB.prepare(`INSERT INTO ai_usage VALUES (?, 1)
      ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < ? RETURNING used`)
      .bind(new Date().toISOString().slice(0, 10), current.usage.limit).first<number>('used')
    if (reservation === null) return { status: 'quota_exhausted' }
    const timeout = AbortSignal.timeout(5_000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
        body, redirect: 'error', signal: timeout,
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 429) return { status: await save('quota_exhausted') }
        if (response.status !== 503 || attempt === 1) break
      } else {
        type Part = { text?: string; thought?: boolean; functionCall?: { name: string; args?: unknown } }
        const result = await response.json<{ candidates?: { finishReason?: string; content?: { parts?: Part[] } }[] }>()
        const candidate = result.candidates?.[0]
        if (candidate?.finishReason !== 'STOP' || !Array.isArray(candidate.content?.parts)) return invalid()
        const parts = candidate.content.parts.filter(part => !part.thought)
        const calls = parts.flatMap(part => part.functionCall ? [part.functionCall] : [])
        if (action) {
          const args = calls[0]?.args
          const validArgs = args === undefined || Boolean(args && typeof args === 'object' && !Array.isArray(args) && !Object.keys(args).length)
          if (calls.length !== 1 || calls[0].name !== 'create_task' || !validArgs) return invalid()
          return { status: await save('connected'), action: 'create_task' }
        }
        const output = parts.map(part => part.text ?? '').join('')
        if (calls.length || !output || output.length > 4_000) return invalid()
        let parsed: unknown
        try { parsed = JSON.parse(output) } catch { return invalid() }
        if (!parsed || typeof parsed !== 'object' || !('reply' in parsed) || Object.keys(parsed).length !== 1
          || typeof parsed.reply !== 'string' || !parsed.reply.trim() || parsed.reply.length > 1_200
          || (request.kind === 'test' && parsed.reply.trim() !== 'OK')) return invalid()
        return { status: await save('connected'), reply: parsed.reply.trim() }
      }
    } catch {
      if (attempt === 1) break
    }
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return { status: await save('error') }
}

export const geminiProvider: AIProvider = {
  id: 'gemini',
  supports: request => request.kind === 'professional' || request.kind === 'test',
  status: providerStatus,
  respond,
}
