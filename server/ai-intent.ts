import type { Intent } from './ai-provider'

export type Locale = 'ar' | 'en'
export type Action = Extract<Intent, `create_${string}` | 'propose_memory_update' | 'start_focus_session'>
type Draft = { action: Action; title: string; date?: string; time?: string; repeat?: 'daily' }

const commands: { action: Action; pattern: RegExp }[] = [
  { action: 'create_task', pattern: /^(?:create (?:a )?task|add (?:a )?task|أنشئ مهمة|انشئ مهمة|أضف مهمة|اضف مهمة)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'create_goal', pattern: /^(?:create (?:a )?goal|add (?:a )?goal|أنشئ هدف(?:ًا|ا)?|انشئ هدفا?|أضف هدف(?:ًا|ا)?|اضف هدفا?)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'create_habit', pattern: /^(?:create (?:a )?habit|add (?:a )?habit|أنشئ عادة|انشئ عادة|أضف عادة|اضف عادة)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'create_reminder', pattern: /^(?:remind me to|ذكرني بـ?|ذكّرني بـ?|create (?:a )?reminder|أضف تذكير(?:ًا|ا)?)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'create_challenge', pattern: /^(?:create (?:a )?challenge|add (?:a )?challenge|أنشئ تحدي(?:ًا|ا)?|انشئ تحديا?|أضف تحدي(?:ًا|ا)?|اضف تحديا?)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'start_focus_session', pattern: /^(?:start (?:a )?focus (?:session|timer)|ابدأ جلسة تركيز|ابدأ مؤقت التركيز)(?:\s*[:：]\s*|\s+)(.+)$/iu },
  { action: 'propose_memory_update', pattern: /^(?:remember that|remember|تذكّر|تذكر|افتكر)(?:\s*[:：]\s*|\s+)(.+)$/iu },
]

export function classify(message: string): { intent?: Intent; draft?: Draft } {
  const digits = (value: string) => value.replace(/[٠-٩۰-۹]/gu, digit => String(digit.charCodeAt(0) % 16))
  for (const { action, pattern } of commands) {
    const match = message.match(pattern)
    if (!match) continue
    const daily = action === 'create_reminder' && /(?: every evening| كل مساء)$/iu.test(match[1])
    const input = daily ? match[1].replace(/(?: every evening| كل مساء)$/iu, '') : match[1]
    const timing = action === 'propose_memory_update' || action === 'start_focus_session'
      ? null
      : digits(input).match(/\s+(?:(?:on|في)\s+)?(\d{4}-\d{2}-\d{2}|tomorrow|today|غدًا|غداً|غدا|اليوم)(?:\s+(?:(?:at|الساعة)\s+)?(\d{2}:\d{2}))?$/iu)
    const title = (timing ? input.slice(0, timing.index) : input).trim()
    if (!title || title.length > (action === 'propose_memory_update' ? 1_000 : 160)) return {}
    const date = timing?.[1]?.toLowerCase()
    const time = timing?.[2] ?? (daily ? '19:00' : undefined)
    return {
      intent: action, draft: { action, title, date, time, repeat: daily ? 'daily' : undefined },
    }
  }
  if (/\b(?:study|interview|learn|roadmap)\b|(?:دراسة|مذاكرة|تعلّم|تعلم|مقابلة)/iu.test(message)) return { intent: 'study' }
  if (/\b(?:progress|review|how did)\b|(?:تقدم|تقدّم|مراجعة)/iu.test(message)) return { intent: 'progress' }
  if (/\b(?:plan|prioriti[sz]\w*|schedule|tired|free time)\b|(?:خطّ?ط|خطّ?ة|جدول|أولويات|متعب|وقت فراغ)/iu.test(message)) return { intent: 'plan' }
  return {}
}

export function localReply(intent: Intent | undefined, locale: Locale, hasProposal: boolean, message = '') {
  if (hasProposal) return locale === 'ar' ? 'راجع التغيير أدناه، ثم أكّده إذا كان مناسبًا.' : 'Review the change below and confirm it if it looks right.'
  if (/\b(?:quran|koran)\b|قرآن/iu.test(message)) return locale === 'ar'
    ? 'اختر مقطعًا قصيرًا للمراجعة وحدد وقتًا له. يمكنك إضافة جلسة من قسم القرآن في صفحة الجدول.'
    : 'Choose a short passage to review and set aside time for it. You can add a session from the Quran section in Schedule.'
  if (/\b(?:fitness|workout\w*|exercise|gym)\b|(?:اللياقة|التمرين|تمارين|النادي)/iu.test(message)) return locale === 'ar'
    ? 'اختر نشاطًا مألوفًا وحدد له موعدًا قصيرًا. سجّل ما أنجزته في صفحة الأهداف لتراجع تقدمك.'
    : 'Pick a familiar activity and schedule a short block. Log what you completed in Goals so you can review your progress.'
  if (/\b(?:habit|routine)\b|(?:عادة|روتين)/iu.test(message)) return locale === 'ar'
    ? 'اربط خطوة صغيرة بروتين ثابت، مثل المشي بعد الغداء. سجّل المحاولة في صفحة العادات.'
    : 'Attach one small step to a routine, such as walking after lunch. Track each attempt in Habits.'
  if (intent === 'plan') return locale === 'ar'
    ? 'اختر مهمة أساسية واحدة، واحجز لها وقتًا قصيرًا. ضع استراحة قبل الموعد التالي، وأجّل ما يمكن تأجيله.'
    : 'Pick one essential task and put a short block on the calendar. Leave a break before the next commitment and defer optional work.'
  if (intent === 'study') return locale === 'ar'
    ? 'اختر موضوعًا واحدًا، جرّب تمرينًا قصيرًا من الذاكرة، ثم راجع أخطاءك وحدّد موعد المراجعة التالية.'
    : 'Choose one topic, attempt a short exercise from memory, then review mistakes and schedule the next practice.'
  if (intent === 'progress') return locale === 'ar'
    ? 'افتح صفحة التقدم لمراجعة سجلاتك. اختر مقياسًا واحدًا لتتبعه هذا الأسبوع.'
    : 'Open Progress to review your records and pick one measure to track this week.'
  return locale === 'ar'
    ? 'يمكنك استخدام صفحات التطبيق مباشرة، أو كتابة «أضف مهمة: قراءة اليوم». للتذكير حدّد التاريخ والوقت، مثل 2026-12-01 19:00.'
    : 'Use the app directly, or try “create task: Read today”. For a reminder, include a date and time, such as 2026-12-01 19:00.'
}
