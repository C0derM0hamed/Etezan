import { geminiProvider } from './ai-gemini'
import type { AppEnv } from './types'

export type ProviderStatus = 'not_configured' | 'unverified' | 'connected' | 'quota_exhausted' | 'error'
export type Intent = 'create_task' | 'create_goal' | 'create_habit' | 'create_reminder' | 'propose_memory_update'
  | 'create_challenge' | 'start_focus_session' | 'plan' | 'study' | 'progress'
export type ProfessionalTopic = 'programming' | 'interview' | 'freelancing' | 'work-planning'
export type ProviderRequest = { kind: 'test' } | ({
  kind: 'professional'
  locale: 'ar' | 'en'
} & ({ task: 'coaching'; topic: ProfessionalTopic } | { task: 'create_task' }))
export type ProviderResult = { status: ProviderStatus; reply?: string; action?: 'create_task'; invalidOutput?: boolean }
type Bindings = AppEnv['Bindings']

export interface AIProvider {
  id: string
  supports(request: ProviderRequest): boolean
  status(env: Bindings): Promise<{
    model: string | null; status: ProviderStatus; usage: { used: number; limit: number; resetsAt: string }
  }>
  respond(env: Bindings, request: ProviderRequest): Promise<ProviderResult>
}

const provider: AIProvider = geminiProvider

export function providerStatus(env: Bindings) {
  return provider.status(env)
}

export async function runProvider(env: Bindings, request: ProviderRequest): Promise<ProviderResult & { source?: string }> {
  if (!provider.supports(request)) return { status: (await provider.status(env)).status }
  return { ...(await provider.respond(env, request)), source: provider.id }
}
