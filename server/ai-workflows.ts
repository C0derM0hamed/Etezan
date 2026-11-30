import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import { coping } from './domain-knowledge'
import type { Locale } from './ai-intent'
import { dayTasks } from './tasks'

const title = z.string().trim().min(1).max(160)
export const studyItems = z.array(z.strictObject({
  title, date: z.iso.date(), duration: z.int().min(5).max(180),
})).min(1).max(7)

const advancedActions = ['reschedule_task', 'generate_study_plan', 'schedule_quran_review',
  'log_behavior_incident', 'log_urge', 'record_checkin'] as const
export type AdvancedAction = typeof advancedActions[number]
export type PlanItem = z.infer<typeof studyItems>[number]

const digit = '[0-9٠-٩۰-۹]'
const dateText = '(' + digit + '{4}-' + digit + '{2}-' + digit + '{2}|today|tomorrow|next week|اليوم|غد[ًاا]*|الأسبوع القادم)'
const move = new RegExp('^(?:move|reschedule|انقل|أجّل|أجل)\\s+(.+?)(?:\\s+(?:from|من)\\s+' + dateText + ')?\\s+(?:to|إلى|الى)\\s+' + dateText + '$', 'iu')
const quran = new RegExp('^(?:schedule (?:a )?quran (?:review|revision)|(?:جدول|حدّد|حدد) مراجعة القرآن)(?:\\s+(' + digit + '{1,3})\\s*(?:minutes|دقيقة))?(?:\\s+(?:on|for|في)\\s+' + dateText + ')?$', 'iu')
const study = /^(?:(?:create|make|build|generate) (?:me )?(?:an? )?(.+?) (?:study plan|roadmap)|(?:create |make )?(?:a )?study plan\s*[:：]\s*(.+)|(?:أنشئ|انشئ|ضع|أعد) خطة (?:دراسة|مذاكرة|لتعلّم|لتعلم)\s*[:：]?\s*(.+))$/iu
const behavior = /^(?:log (?:an? )?(incident|urge)|record (?:a )?(check-in)|سجّل (حادثة|رغبة|متابعة)|سجل (حادثة|رغبة|متابعة))\s*[:：]\s*(.+)$/iu
const triggers = {
  boredom: /\bbored(?:om)?\b|ملل/iu,
  stress: /\bstress(?:ed)?\b|توتر|ضغط/iu,
  fatigue: /\b(?:fatigue|tired)\b|إرهاق|تعب/iu,
  avoidance: /\b(?:avoidance|procrastinat\w*)\b|تسويف|تجنّب/iu,
}
type Trigger = keyof typeof coping
const copingEnglish: Record<Trigger, string> = {
  boredom: 'Delay for five minutes and try a short walk or read one page.',
  stress: 'Step away from the trigger, find a quieter place, and choose one small next step.',
  fatigue: 'Take a short break and put the distraction away until the break ends.',
  avoidance: 'Spend two minutes on the smallest part of the task, then reassess the urge.',
  other: 'Move the trigger out of reach and try an alternative for five minutes.',
}

const asciiDigits = (value: string) => value.replace(/[٠-٩۰-۹]/gu, char => String(char.charCodeAt(0) % 16))

export function advancedCommand(message: string) {
  const task = message.match(move)
  const review = message.match(quran)
  const learning = message.match(study)
  const event = message.match(behavior)
  const trigger: Trigger = (Object.keys(triggers) as (keyof typeof triggers)[]).find(key => triggers[key].test(message)) ?? 'other'
  if (task) return { type: 'move' as const, title: task[1], from: task[2], to: task[3] }
  if (review) return { type: 'quran' as const, duration: Number(asciiDigits(review[1] ?? '20')), date: review[2] }
  if (event) {
    const kind = (event[1] ?? event[2] ?? event[3] ?? event[4]).toLowerCase()
    return { type: 'behavior' as const, kind, value: event[5], trigger }
  }
  if (/\b(?:coping|urge|resist|relapse|setback)\b|قاوم|أقاوم|انتكاس|تعثّر|رغبة/iu.test(message)) {
    return { type: 'coping' as const, trigger }
  }
  if (/quran|koran|قرآن/iu.test(message)) return { type: 'quranHelp' as const }
  if (learning) return { type: 'study' as const, topic: learning[1] ?? learning[2] ?? learning[3] }
}

type Command = NonNullable<ReturnType<typeof advancedCommand>>
type Draft = { action: AdvancedAction; preview: string; payload: Record<string, unknown> }

export function studyPreview(items: PlanItem[]) {
  return items.map(item => `${item.date} · ${item.title} (${item.duration} min)`).join('\n')
}

export async function prepareAdvanced(db: D1Database, command: Command, locale: Locale): Promise<{ reply?: string; draft?: Draft }> {
  const ar = locale === 'ar'
  if (command.type === 'coping') {
    return { reply: (ar ? coping[command.trigger] : copingEnglish[command.trigger]) + (ar
      ? ' بعد خمس دقائق، قيّم رغبتك مجددًا وسجّل ما ساعدك.'
      : ' In five minutes, check the intensity again and note what helped.') }
  }
  if (command.type === 'quranHelp') return { reply: ar ? 'جرّب: جدول مراجعة القرآن 20 دقيقة في غدًا.' : 'Try “schedule Quran revision 20 minutes for tomorrow”.' }
  const zone = await db.prepare('SELECT timezone FROM settings WHERE id = 1').first<string>('timezone')
  if (!zone) return { reply: ar ? 'حدّد المنطقة الزمنية في الإعدادات.' : 'Set your timezone in Settings.' }
  const today = Temporal.Now.zonedDateTimeISO(zone).toPlainDate()
  const resolve = (value?: string) => {
    const date = value && asciiDigits(value).toLowerCase()
    if (!date || date === 'today' || date === 'اليوم') return today.toString()
    if (date === 'tomorrow' || date.startsWith('غد')) return today.add({ days: 1 }).toString()
    if (date === 'next week' || date === 'الأسبوع القادم') return today.add({ days: 7 }).toString()
    return z.iso.date().safeParse(date).success ? date : null
  }
  if (command.type === 'study') {
    const phases = ar ? ['حدّد المهارات وقيّم مستواك', 'حلّ تمرينًا مستقلًا', 'اختبر الاسترجاع وراجع الأخطاء']
      : ['Map the skills and assess your baseline', 'Complete an independent exercise', 'Practice recall and review mistakes']
    const items = phases.map((phase, index) => ({
      title: `${command.topic.slice(0, 100)} — ${phase}`, date: today.add({ days: index }).toString(), duration: 25,
    }))
    return { draft: { action: 'generate_study_plan', preview: studyPreview(items), payload: { items } } }
  }
  if (command.type === 'quran') {
    const dueDate = resolve(command.date)
    if (!dueDate || dueDate < today.toString() || command.duration < 1 || command.duration > 180) {
      return { reply: ar ? 'اختر تاريخًا قادمًا ومدة من دقيقة إلى 180 دقيقة.' : 'Choose today or a future date and a duration from 1 to 180 minutes.' }
    }
    return { draft: {
      action: 'schedule_quran_review', preview: `${ar ? 'مراجعة القرآن' : 'Quran revision'} · ${dueDate} · ${command.duration} min`,
      payload: { kind: 'revision', unit: 'duration', date: dueDate, dueDate, minutes: command.duration },
    } }
  }
  if (command.type === 'move') {
    const from = resolve(command.from)
    const to = resolve(command.to)
    if (!from || !to || from === to) return { reply: ar ? 'اختر تاريخين مختلفين وصالحين.' : 'Choose two different, valid dates.' }
    const exact = command.title.replace(/^["“]|["”]$/gu, '').trim().toLowerCase()
    const tasks = await dayTasks(db, from)
    const exactMatches = tasks.filter(task => task.title.toLowerCase() === exact)
    const matches = exactMatches.length ? exactMatches
      : tasks.filter(task => task.title.toLowerCase() === exact.replace(/^(?:my|the)\s+/iu, ''))
    if (matches.length !== 1 || matches[0].status !== 'open') {
      return { reply: ar ? 'اكتب الاسم الكامل لمهمة مفتوحة وتاريخها الحالي.' : 'Use the exact name of one open task and include its current date if it is outside today.' }
    }
    const task = matches[0]
    return { draft: {
      action: 'reschedule_task', preview: `${task.title} · ${from} → ${to}${task.time ? ' ' + task.time : ''} (${zone})`,
      payload: { id: task.id, occurrenceDate: task.occurrenceDate, date: from, newDate: to, title: task.title,
        time: task.time, duration: task.duration },
    } }
  }
  const separator = command.value.indexOf('|')
  const name = (separator < 0 ? command.value : command.value.slice(0, separator)).trim()
  const detail = separator < 0 ? '' : command.value.slice(separator + 1).trim()
  const habits = await db.prepare("SELECT id FROM domain_records WHERE resource = 'habits' AND lower(json_extract(payload, '$.title')) = lower(?) LIMIT 2")
    .bind(name).all<{ id: string }>()
  if (habits.results.length !== 1) return { reply: ar ? 'اكتب الاسم الكامل لعادة واحدة.' : 'Use the exact name of one habit.' }
  const habit = habits.results[0]
  const payload = { habitId: habit.id, date: today.toString() }
  if (['urge', 'رغبة'].includes(command.kind)) {
    const intensity = z.string().regex(/^(?:10|[0-9])$/u).safeParse(asciiDigits(detail))
    if (detail && !intensity.success) return { reply: ar ? 'أدخل شدة من صفر إلى 10 بعد |.' : 'Enter an intensity from 0 to 10 after |.' }
    return { draft: { action: 'log_urge', preview: `${ar ? 'رغبة' : 'Urge'} · ${name} · ${payload.date} · ${detail || '—'}`, payload: {
      ...payload, trigger: command.trigger, ...(intensity.success && { intensity: Number(intensity.data) }),
    } } }
  }
  if (['incident', 'حادثة'].includes(command.kind)) {
    return { draft: { action: 'log_behavior_incident', preview: `${ar ? 'حادثة' : 'Incident'} · ${name} · ${payload.date}${detail ? ' · ' + detail : ''}`,
      payload: { ...payload, ...(detail && { notes: detail }), occurredAt: new Date().toISOString() } } }
  }
  const statuses: Record<string, string> = { success: 'success', partial: 'partial', failed: 'failed', skipped: 'skipped',
    'نجاح': 'success', 'جزئي': 'partial', 'تعثر': 'failed', 'تخطي': 'skipped' }
  const status = Object.hasOwn(statuses, detail.toLowerCase()) ? statuses[detail.toLowerCase()] : undefined
  if (!status) return { reply: ar ? 'بعد | اختر نجاح أو جزئي أو تعثر أو تخطي.' : 'After |, choose success, partial, failed or skipped.' }
  return { draft: { action: 'record_checkin', preview: `${ar ? 'متابعة' : 'Check-in'} · ${name} · ${payload.date} · ${detail}`,
    payload: { ...payload, status } } }
}
