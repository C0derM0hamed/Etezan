import type { Locale } from './ai-intent'
import type { ProfessionalTopic, ProviderRequest } from './ai-provider'

const coaching: [ProfessionalTopic, RegExp][] = [
  ['programming', /^(?:help me learn programming|teach me programming|help me practice coding|ساعدني في تعلم البرمجة|علمني البرمجة)$/iu],
  ['interview', /^(?:help me prepare for (?:a|my) (?:technical |job )?interview|practice a job interview|ساعدني في التحضير لمقابلة عمل|دربني على مقابلة عمل)$/iu],
  ['freelancing', /^(?:help me (?:start freelancing|scope a freelance project)|ساعدني في بدء العمل الحر|ساعدني في تحديد نطاق مشروع عمل حر)$/iu],
  ['work-planning', /^(?:plan my work(?:day| ?week)|help me prioritize my work|خطط لأسبوع العمل|ساعدني في ترتيب أولويات العمل)$/iu],
]

const professionalTask = /^(?:review (?:code|a pull request)|write unit tests|prepare for (?:a |my )?(?:technical |job )interview|draft a freelance proposal|مراجعة الكود|كتابة اختبارات الوحدة|التحضير لمقابلة عمل|كتابة عرض عمل حر)$/iu

// Whole-phrase matches keep mixed requests and arbitrary descriptions local.
export function professionalRequest(
  message: string, locale: Locale, draft?: { action: string; title: string },
): ProviderRequest | undefined {
  if (draft) {
    return draft.action === 'create_task' && professionalTask.test(draft.title)
      ? { kind: 'professional', task: 'create_task', locale }
      : undefined
  }
  const phrase = message.replace(/[.!?؟]$/u, '').trim()
  const match = coaching.find(([, pattern]) => pattern.test(phrase))
  if (match) return { kind: 'professional', task: 'coaching', topic: match[0], locale }
}
