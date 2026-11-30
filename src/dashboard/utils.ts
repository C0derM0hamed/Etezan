import type { Habit, Task } from './types'

export function getLocalToday(timezone = 'Africa/Cairo'): string {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(new Date())
  } catch {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo' }).format(new Date())
  }
}

export function getNowMinutesInZone(timezone = 'Africa/Cairo'): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date())
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
    return (h === 24 ? 0 : h) * 60 + m
  } catch {
    const d = new Date()
    return d.getHours() * 60 + d.getMinutes()
  }
}

export function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return utc.toISOString().slice(0, 10)
}

export function daysBetween(startDate: string, endDate: string): number {
  const a = Date.parse(startDate + 'T00:00:00Z')
  const b = Date.parse(endDate + 'T00:00:00Z')
  return Math.round((b - a) / 86400000)
}

export function formatArabicDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split('-').map(Number)
    const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
    return new Intl.DateTimeFormat('ar-EG', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(utc)
  } catch {
    return dateStr
  }
}

export function formatArabicTime(hhmm: string | null | undefined): string {
  if (!hhmm || !/^\d{2}:\d{2}/.test(hhmm)) return ''
  const [hRaw, mRaw] = hhmm.split(':').map(Number)
  const suffix = hRaw < 12 ? 'ص' : 'م'
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${suffix}`
}

export function addMinutesToClock(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const total = Math.min(1439, h * 60 + m + minutes)
  const nh = Math.floor(total / 60)
  const nm = total % 60
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`
}

export function formatEpochTime(ms: number, timezone = 'Africa/Cairo'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(new Date(ms))
    const h = parts.find((p) => p.type === 'hour')?.value ?? '12'
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00'
    const dayPeriod = parts.find((p) => p.type === 'dayPeriod')?.value ?? 'AM'
    return `${h}:${m} ${dayPeriod === 'AM' ? 'ص' : 'م'}`
  } catch {
    return new Date(ms).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
  }
}

export function formatDurationAr(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes))
  if (rounded === 0) return '0 د'
  if (rounded < 60) return `${rounded} د`
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  if (m === 0) {
    if (h === 1) return 'ساعة'
    if (h === 2) return 'ساعتان'
    return `${h} س`
  }
  return `${h} س ${m} د`
}

export function formatTimerClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export type TaskVisualState =
  | 'complete'
  | 'skipped'
  | 'postponed'
  | 'overdue'
  | 'now'
  | 'upcoming'
  | 'unscheduled'

export function computeTaskVisualState(
  task: Task,
  selectedDate: string,
  todayDate: string,
  nowMinutes: number
): TaskVisualState {
  if (task.status === 'complete') return 'complete'
  if (task.status === 'skipped') return 'skipped'
  if (task.status === 'postponed') return 'postponed'
  if (!task.time) {
    if (selectedDate < todayDate) return 'overdue'
    return 'unscheduled'
  }
  const [h, m] = task.time.split(':').map(Number)
  const start = h * 60 + m
  const end = start + Math.max(1, task.duration || 30)
  if (selectedDate < todayDate) return 'overdue'
  if (selectedDate > todayDate) return 'upcoming'
  if (nowMinutes >= start && nowMinutes < end) return 'now'
  if (nowMinutes >= end) return 'overdue'
  return 'upcoming'
}

export function isUnwantedHabit(habit: Habit): boolean {
  return habit.type === 'reduce' || habit.type === 'abstain'
}

export function habitUnitLabel(habit: Habit): string {
  if (habit.unit && habit.unit.trim()) return habit.unit.trim()
  switch (habit.mode) {
    case 'minutes':
      return 'دقيقة'
    case 'hours':
      return 'ساعة'
    case 'frequency':
      return 'مرات'
    case 'upper':
      return 'حد أقصى'
    default:
      return ''
  }
}

export function parseSetupTokenFromHash(): string | null {
  if (typeof window === 'undefined') return null
  const hash = window.location.hash || ''
  const match = hash.match(/setup=([a-f0-9]{64})/i)
  return match ? match[1].toLowerCase() : null
}

export function clearUrlHash(): void {
  if (typeof window === 'undefined') return
  if (window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
}

export const SURAH_NAMES: Record<number, string> = {
  1: 'الفاتحة', 2: 'البقرة', 3: 'آل عمران', 4: 'النساء', 5: 'المائدة',
  6: 'الأنعام', 7: 'الأعراف', 8: 'الأنفال', 9: 'التوبة', 10: 'يونس',
  11: 'هود', 12: 'يوسف', 13: 'الرعد', 14: 'إبراهيم', 15: 'الحجر',
  16: 'النحل', 17: 'الإسراء', 18: 'الكهف', 19: 'مريم', 20: 'طه',
  36: 'يس', 55: 'الرحمن', 56: 'الواقعة', 67: 'الملك', 78: 'النبأ',
  112: 'الإخلاص', 113: 'الفلق', 114: 'الناس',
}

export function formatQuranLabel(item: {
  unit: 'ayah' | 'page' | 'duration'
  surah?: number
  startAyah?: number
  endAyah?: number
  edition?: string
  startPage?: number
  endPage?: number
  minutes?: number
}): string {
  if (item.unit === 'ayah' && item.surah) {
    const surahName = SURAH_NAMES[item.surah] ?? `سورة ${item.surah}`
    return `${surahName} (${item.startAyah ?? 1}–${item.endAyah ?? 1})`
  }
  if (item.unit === 'page') {
    const range =
      item.startPage === item.endPage
        ? `صفحة ${item.startPage}`
        : `صفحات ${item.startPage}–${item.endPage}`
    return item.edition ? `${range} (${item.edition})` : range
  }
  return `مراجعة ${item.minutes ?? 15} دقيقة`
}
