import React from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export const WEEKDAYS_AR = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const

export const SURAHS_AR: readonly string[] = [
  'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'الأنفال', 'التوبة', 'يونس',
  'هود', 'يوسف', 'الرعد', 'إبراهيم', 'الحجر', 'النحل', 'الإسراء', 'الكهف', 'مريم', 'طه',
  'الأنبياء', 'الحج', 'المؤمنون', 'النور', 'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم',
  'لقمان', 'السجدة', 'الأحزاب', 'سبأ', 'فاطر', 'يس', 'الصافات', 'ص', 'الزمر', 'غافر',
  'فصلت', 'الشورى', 'الزخرف', 'الدخان', 'الجاثية', 'الأحقاف', 'محمد', 'الفتح', 'الحجرات', 'ق',
  'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة', 'الحديد', 'المجادلة', 'الحشر', 'الممتحنة',
  'الصف', 'الجمعة', 'المنافقون', 'التغابن', 'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة', 'المعارج',
  'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات', 'النبأ', 'النازعات', 'عبس',
  'التكوير', 'الانفطار', 'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الأعلى', 'الغاشية', 'الفجر', 'البلد',
  'الشمس', 'الليل', 'الضحى', 'الشرح', 'التين', 'العلق', 'القدر', 'البينة', 'الزلزلة', 'العاديات',
  'القارعة', 'التكاثر', 'العصر', 'الهمزة', 'الفيل', 'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر',
  'المسد', 'الإخلاص', 'الفلق', 'الناس',
]

export type SemanticTone =
  | 'positive'
  | 'unwanted'
  | 'schedule'
  | 'learning'
  | 'reminder'
  | 'neutral'
  | 'danger'

const TONE_STYLES: Record<SemanticTone, { bg: string; text: string; border: string }> = {
  positive: {
    bg: 'var(--sem-positive-surface)',
    text: 'var(--sem-positive-text)',
    border: 'var(--sem-positive-border)',
  },
  unwanted: {
    bg: 'var(--sem-unwanted-surface)',
    text: 'var(--sem-unwanted-text)',
    border: 'var(--sem-unwanted-border)',
  },
  schedule: {
    bg: 'var(--sem-schedule-surface)',
    text: 'var(--sem-schedule-text)',
    border: 'var(--sem-schedule-border)',
  },
  learning: {
    bg: 'var(--sem-learning-surface)',
    text: 'var(--sem-learning-text)',
    border: 'var(--sem-learning-border)',
  },
  reminder: {
    bg: 'var(--sem-reminder-surface)',
    text: 'var(--sem-reminder-text)',
    border: 'var(--sem-reminder-border)',
  },
  neutral: {
    bg: 'var(--sem-neutral-surface)',
    text: 'var(--sem-neutral-text)',
    border: 'var(--sem-neutral-border)',
  },
  danger: {
    bg: 'var(--sem-danger-surface)',
    text: 'var(--sem-danger-text)',
    border: 'var(--sem-danger-border)',
  },
}

export function SemanticBadge({
  tone,
  children,
  className = '',
}: {
  tone: SemanticTone
  children: React.ReactNode
  className?: string
}) {
  const s = TONE_STYLES[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${className}`}
      style={{ backgroundColor: s.bg, color: s.text, borderColor: s.border }}
    >
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
}) {
  return (
    <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`etzan-card p-4 sm:p-5 ${className}`}>
      {children}
    </section>
  )
}

export function FeedbackBanner({
  tone,
  message,
  onClose,
}: {
  tone: 'error' | 'success' | 'info'
  message: string
  onClose?: () => void
}) {
  const map = {
    error: {
      style: TONE_STYLES.danger,
      Icon: AlertCircle,
    },
    success: {
      style: TONE_STYLES.positive,
      Icon: CheckCircle2,
    },
    info: {
      style: TONE_STYLES.schedule,
      Icon: Info,
    },
  }[tone]
  const Icon = map.Icon
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live="polite"
      className="mb-4 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm"
      style={{
        backgroundColor: map.style.bg,
        color: map.style.text,
        borderColor: map.style.border,
      }}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق الرسالة"
          className="rounded-lg p-1 opacity-75 transition hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center">
      <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  )
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message
  return 'تعذّر تنفيذ الطلب'
}

export function formatShortArabicDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number)
    const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
    return new Intl.DateTimeFormat('ar-EG', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(utc)
  } catch {
    return dateStr
  }
}

export function formatEpochDateTime(ms: number, timezone = 'Africa/Cairo'): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleString('ar-EG')
  }
}

export function localDateClockToEpochMs(
  dateStr: string,
  clock: string,
  timezone = 'Africa/Cairo'
): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const [hh, mm] = clock.split(':').map(Number)
  // Find approximate UTC then refine using Intl parts in target timezone (DST safe)
  let utcGuess = Date.UTC(y, m - 1, d, hh, mm, 0)
  for (let i = 0; i < 2; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(utcGuess))
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
    const hVal = get('hour') === 24 ? 0 : get('hour')
    const renderedUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hVal, get('minute'), 0)
    const targetUtc = Date.UTC(y, m - 1, d, hh, mm, 0)
    utcGuess += targetUtc - renderedUtc
  }
  return utcGuess
}

export function epochMsToLocalParts(
  ms: number,
  timezone = 'Africa/Cairo'
): { date: string; clock: string } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(ms))
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
    const hh = get('hour') === '24' ? '00' : get('hour')
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      clock: `${hh}:${get('minute')}`,
    }
  } catch {
    const d = new Date(ms)
    return {
      date: d.toISOString().slice(0, 10),
      clock: d.toISOString().slice(11, 16),
    }
  }
}

export function getWeekDates(anchorDate: string): string[] {
  const [y, m, d] = anchorDate.split('-').map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  // Week starts Saturday (6) in Egypt/Arab calendar: offset from Saturday
  const dow = utc.getUTCDay()
  const diffToSaturday = (dow + 1) % 7
  const list: string[] = []
  for (let i = 0; i < 7; i++) {
    const day = new Date(Date.UTC(y, m - 1, d - diffToSaturday + i, 12, 0, 0))
    list.push(day.toISOString().slice(0, 10))
  }
  return list
}

export const INPUT_CLASS =
  'w-full rounded-xl border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--sem-schedule-strong)] focus:outline-none'

export const LABEL_CLASS = 'mb-1 block text-xs font-medium text-[var(--text-secondary)]'

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#164a39] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#113b2d] disabled:cursor-not-allowed disabled:opacity-50'

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-white px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-50'

export const BTN_DANGER =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--sem-danger-border)] bg-[var(--sem-danger-surface)] px-3.5 py-2 text-sm font-medium text-[var(--sem-danger-text)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'
