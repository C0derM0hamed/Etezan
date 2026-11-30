import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Flame,
  History,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type {
  Habit,
  HabitHistory,
  HabitMode,
  HabitType,
  ResistResult,
  TimeEntry,
  TimeResponse,
} from '../dashboard/types'
import { habitUnitLabel, isUnwantedHabit, shiftDate } from '../dashboard/utils'
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  Card,
  EmptyState,
  FeedbackBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  PageHeader,
  SemanticBadge,
  WEEKDAYS_AR,
  getErrorMessage,
} from './shared'

interface KnowledgeItem {
  id: string
  title: string
  purpose: string
  appliesTo: string
  steps: string[]
  sources: Array<{ title: string; year: number; doi: string; url: string; limitation: string }>
}

interface IncidentRecord {
  id: string
  habitId: string
  date: string
  frequency?: number
  minutes?: number
  context?: string
  notes?: string
  occurredAt?: string
  recoveredAt?: string
}

interface AutomaticityRecord {
  id: string
  habitId: string
  date: string
  rating?: number
  notes?: string
}

const HABIT_TYPE_LABELS: Record<HabitType, string> = {
  build: 'بناء عادة إيجابية',
  maintain: 'الحفاظ على عادة',
  challenge: 'تحدٍّ مؤقت',
  reduce: 'تقليل سلوك',
  abstain: 'الامتناع عن سلوك',
}

const MODE_LABELS: Record<HabitMode, string> = {
  boolean: 'نعم / لا',
  minutes: 'دقائق',
  hours: 'ساعات',
  quantity: 'كمية',
  frequency: 'عدد مرات',
  upper: 'حد أقصى (أقل أو يساوي)',
  lower: 'حد أدنى (أكثر أو يساوي)',
  abstinence: 'امتناع كامل',
}

const TRIGGER_LABELS: Record<'boredom' | 'stress' | 'fatigue' | 'avoidance' | 'other', string> = {
  boredom: 'ملل',
  stress: 'توتر أو ضغط',
  fatigue: 'إرهاق',
  avoidance: 'تهرب من مهمة',
  other: 'سبب آخر',
}

const PERIOD_STATUS_STYLE: Record<string, { label: string; bg: string; text: string }> = {
  success: { label: 'منجز', bg: 'var(--sem-positive-surface)', text: 'var(--sem-positive-text)' },
  partial: { label: 'جزئي', bg: 'var(--sem-reminder-surface)', text: 'var(--sem-reminder-text)' },
  failed: { label: 'غير محقق', bg: 'var(--sem-unwanted-surface)', text: 'var(--sem-unwanted-text)' },
  skipped: { label: 'تخطي بعذر', bg: 'var(--sem-schedule-surface)', text: 'var(--sem-schedule-text)' },
  rest: { label: 'راحة مجدولة', bg: 'var(--sem-neutral-surface)', text: 'var(--sem-neutral-text)' },
  missing: { label: 'غير مسجّل', bg: '#ffffff', text: 'var(--text-muted)' },
  upcoming: { label: 'قادم', bg: '#ffffff', text: 'var(--text-muted)' },
}

export default function HabitsPage({ date }: { date: string }) {
  const [selectedDate, setSelectedDate] = useState(date)
  const [habits, setHabits] = useState<Habit[]>([])
  const [histories, setHistories] = useState<Record<string, HabitHistory>>({})
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([])
  const [stoppedEntries, setStoppedEntries] = useState<TimeEntry[]>([])
  const [stateFilter, setStateFilter] = useState<'active' | 'paused' | 'archived' | 'all'>('active')
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Check-in numeric inputs per habit
  const [numericValues, setNumericValues] = useState<Record<string, string>>({})
  const [linkedTimeIds, setLinkedTimeIds] = useState<Record<string, string>>({})

  // Create / Edit Habit Form
  const [showForm, setShowForm] = useState(false)
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null)
  const [title, setTitle] = useState('')
  const [type, setType] = useState<HabitType>('build')
  const [frequency, setFrequency] = useState<Habit['frequency']>('daily')
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4])
  const [restDays, setRestDays] = useState<number[]>([])
  const [mode, setMode] = useState<HabitMode>('boolean')
  const [target, setTarget] = useState(1)
  const [unit, setUnit] = useState('')
  const [minimum, setMinimum] = useState('')
  const [startDate, setStartDate] = useState(date)
  const [endDate, setEndDate] = useState('')
  const [cue, setCue] = useState('')
  const [replacement, setReplacement] = useState('')
  const [reward, setReward] = useState('')
  const [ifThenPlan, setIfThenPlan] = useState('')
  const [effectiveDate, setEffectiveDate] = useState('')
  const [saving, setSaving] = useState(false)

  // Resist urge modal ("ساعدني أقاوم العادة")
  const [showResist, setShowResist] = useState(false)
  const [resistTrigger, setResistTrigger] = useState<keyof typeof TRIGGER_LABELS>('boredom')
  const [resistHabitId, setResistHabitId] = useState('')
  const [resistIntensity, setResistIntensity] = useState(5)
  const [resistResult, setResistResult] = useState<ResistResult | null>(null)
  const [resistSecondsLeft, setResistSecondsLeft] = useState(0)

  // Habit Detail Drawer (history / incidents / automaticity)
  const [detailHabit, setDetailHabit] = useState<Habit | null>(null)
  const [detailTab, setDetailTab] = useState<'history' | 'incidents' | 'automaticity'>('history')
  const [incidents, setIncidents] = useState<IncidentRecord[]>([])
  const [autoLogs, setAutoLogs] = useState<AutomaticityRecord[]>([])
  const [incContext, setIncContext] = useState('')
  const [incMinutes, setIncMinutes] = useState('')
  const [incNotes, setIncNotes] = useState('')
  const [autoRating, setAutoRating] = useState(3)
  const [autoNotes, setAutoNotes] = useState('')

  // Expandable Knowledge Base
  const [showKnowledge, setShowKnowledge] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    setSelectedDate(date)
  }, [date])

  useEffect(() => {
    if (resistSecondsLeft <= 0) return
    const id = window.setInterval(() => setResistSecondsLeft((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(id)
  }, [resistSecondsLeft])

  const loadHabits = useCallback(async () => {
    setLoading(true)
    try {
      const from = shiftDate(selectedDate, -29)
      const [habitsRes, knowledgeRes, timeRes] = await Promise.all([
        api<{ data: Habit[]; histories: Record<string, HabitHistory> }>(`/api/domain/habits?from=${from}&to=${selectedDate}`),
        api<{ data: KnowledgeItem[] }>('/api/domain/knowledge').catch(() => ({ data: [] })),
        api<TimeResponse>(`/api/time?date=${encodeURIComponent(selectedDate)}`).catch(() => ({
          entries: [],
          timer: null,
          dayMinutes: 1440,
        })),
      ])
      setHabits(habitsRes.data)
      setKnowledge(knowledgeRes.data)
      setStoppedEntries(timeRes.entries.filter((e) => e.status === 'stopped'))

      setHistories(habitsRes.histories)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  useEffect(() => {
    void loadHabits()
  }, [loadHabits])

  const loadHabitDetails = useCallback(async (habitId: string) => {
    try {
      const [incRes, autoRes] = await Promise.all([
        api<{ data: IncidentRecord[] }>(`/api/domain/incidents?habitId=${encodeURIComponent(habitId)}`),
        api<{ data: AutomaticityRecord[] }>(`/api/domain/automaticity?habitId=${encodeURIComponent(habitId)}`),
      ])
      setIncidents(incRes.data)
      setAutoLogs(autoRes.data)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }, [])

  function openCreateForm(preset?: Partial<Habit> & { challengeDays?: number }) {
    setEditingHabit(null)
    setTitle(preset?.title ?? '')
    setType(preset?.type ?? 'build')
    setFrequency(preset?.frequency ?? 'daily')
    setWeekdays(preset?.weekdays ?? [0, 1, 2, 3, 4])
    setRestDays(preset?.restDays ?? [])
    setMode(preset?.mode ?? 'boolean')
    setTarget(preset?.target ?? (preset?.type === 'abstain' ? 0 : 1))
    setUnit(preset?.unit ?? '')
    setMinimum(preset?.minimum != null ? String(preset.minimum) : '')
    setStartDate(selectedDate)
    setEndDate(preset?.challengeDays ? shiftDate(selectedDate, preset.challengeDays - 1) : '')
    setCue(preset?.cue ?? '')
    setReplacement(preset?.replacement ?? '')
    setReward(preset?.reward ?? '')
    setIfThenPlan('')
    setEffectiveDate('')
    setShowForm(true)
  }

  function openEditForm(h: Habit) {
    setEditingHabit(h)
    setTitle(h.title)
    setType(h.type)
    setFrequency(h.frequency)
    setWeekdays(h.weekdays ?? [0, 1, 2, 3, 4])
    setRestDays(h.restDays ?? [])
    setMode(h.mode)
    setTarget(h.target)
    setUnit(h.unit ?? '')
    setMinimum(h.minimum != null ? String(h.minimum) : '')
    setStartDate(h.startDate)
    setEndDate(h.endDate ?? '')
    setCue(h.cue ?? '')
    setReplacement(h.replacement ?? '')
    setReward(h.reward ?? '')
    setIfThenPlan(String(h.behaviorPlan?.ifThen ?? ''))
    setEffectiveDate(shiftDate(selectedDate, 1))
    setShowForm(true)
  }

  async function handleSaveHabit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) {
      setBanner({ tone: 'error', message: 'أدخل اسم العادة أو التحدي' })
      return
    }
    setSaving(true)
    setBanner(null)
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        type,
        frequency,
        weekdays: frequency === 'weekdays' ? weekdays : [],
        restDays,
        mode: type === 'abstain' ? 'abstinence' : mode,
        target: type === 'abstain' ? 0 : Number(target),
        unit: unit.trim() || undefined,
        minimum: minimum.trim() !== '' ? Number(minimum) : undefined,
        startDate,
        endDate: endDate.trim() ? endDate.trim() : null,
        cue: cue.trim() || undefined,
        replacement: replacement.trim() || undefined,
        reward: reward.trim() || undefined,
        behaviorPlan: ifThenPlan.trim() ? { ifThen: ifThenPlan.trim() } : undefined,
      }
      if (editingHabit) {
        if (effectiveDate) payload.effectiveDate = effectiveDate
        await api(`/api/domain/habits/${editingHabit.id}`, 'PATCH', payload)
        setBanner({
          tone: 'success',
          message: 'تم جدولة تحديث العادة من التاريخ المحدد دون تغيير السجل التاريخي السابق.',
        })
      } else {
        await api('/api/domain/habits', 'POST', payload)
        setBanner({ tone: 'success', message: 'تمت إضافة العادة بنجاح' })
      }
      setShowForm(false)
      await loadHabits()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setSaving(false)
    }
  }

  async function handleStateChange(h: Habit, nextState: Habit['state']) {
    setBanner(null)
    try {
      await api(`/api/domain/habits/${h.id}`, 'PATCH', { state: nextState })
      setBanner({
        tone: 'info',
        message:
          nextState === 'paused'
            ? `سيبدأ إيقاف «${h.title}» مؤقتًا من الفترة القادمة`
            : nextState === 'archived'
              ? `ستتم أرشفة «${h.title}» من الفترة القادمة`
              : `سيتم استئناف «${h.title}» من الفترة القادمة`,
      })
      await loadHabits()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDeleteHabit(id: string) {
    setBanner(null)
    try {
      await api(`/api/domain/habits/${id}?confirm=true`, 'DELETE')
      setConfirmDeleteId(null)
      if (detailHabit?.id === id) setDetailHabit(null)
      setBanner({ tone: 'info', message: 'تم حذف العادة وسجلاتها نهائيًا' })
      await loadHabits()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleCheckIn(
    h: Habit,
    targetDate: string,
    payload: { value?: number; status?: 'success' | 'partial' | 'failed' | 'skipped'; timeEntryId?: string }
  ) {
    setBanner(null)
    try {
      await api(`/api/domain/habits/${h.id}/entries/${targetDate}`, 'PUT', payload)
      await loadHabits()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleClearEntry(h: Habit, targetDate: string) {
    setBanner(null)
    try {
      await api(`/api/domain/habits/${h.id}/entries/${targetDate}`, 'DELETE')
      await loadHabits()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleResistSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBanner(null)
    try {
      const res = await api<{ data: ResistResult }>('/api/domain/resist', 'POST', {
        trigger: resistTrigger,
        ...(resistHabitId ? { habitId: resistHabitId } : {}),
        intensity: resistIntensity,
      })
      setResistResult(res.data)
      setResistSecondsLeft((res.data.checkInMinutes || 5) * 60)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddIncident(e: React.FormEvent) {
    e.preventDefault()
    if (!detailHabit) return
    setBanner(null)
    try {
      await api('/api/domain/incidents', 'POST', {
        habitId: detailHabit.id,
        date: selectedDate,
        ...(incMinutes ? { minutes: Number(incMinutes) } : {}),
        ...(incContext.trim() ? { context: incContext.trim() } : {}),
        ...(incNotes.trim() ? { notes: incNotes.trim() } : {}),
        occurredAt: new Date().toISOString(),
      })
      setIncContext('')
      setIncMinutes('')
      setIncNotes('')
      await loadHabitDetails(detailHabit.id)
      setBanner({ tone: 'info', message: 'تم تسجيل الحادثة دون مسح أي إنجاز سابق. ركّز على الخطوة الصغيرة القادمة.' })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleMarkRecovered(inc: IncidentRecord) {
    if (!detailHabit) return
    try {
      await api(`/api/domain/incidents/${inc.id}`, 'PATCH', {
        recoveredAt: new Date().toISOString(),
      })
      await loadHabitDetails(detailHabit.id)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddAutomaticity(e: React.FormEvent) {
    e.preventDefault()
    if (!detailHabit) return
    try {
      await api('/api/domain/automaticity', 'POST', {
        habitId: detailHabit.id,
        date: selectedDate,
        rating: autoRating,
        ...(autoNotes.trim() ? { notes: autoNotes.trim() } : {}),
      })
      setAutoNotes('')
      await loadHabitDetails(detailHabit.id)
      setBanner({ tone: 'success', message: 'تم حفظ التأمل الذاتي للتلقائية' })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  const filteredHabits = useMemo(
    () => habits.filter((h) => (stateFilter === 'all' ? true : h.state === stateFilter)),
    [habits, stateFilter]
  )

  const positiveHabits = useMemo(
    () => filteredHabits.filter((h) => !isUnwantedHabit(h)),
    [filteredHabits]
  )
  const unwantedHabits = useMemo(
    () => filteredHabits.filter((h) => isUnwantedHabit(h)),
    [filteredHabits]
  )

  function toggleDay(list: number[], setList: (v: number[]) => void, day: number) {
    setList(list.includes(day) ? list.filter((d) => d !== day) : [...list, day].sort())
  }

  function renderHabitCard(h: Habit) {
    const hist = histories[h.id]
    const period = hist?.periods.at(-1)
    const status = period?.status ?? 'missing'
    const unwanted = isUnwantedHabit(h)
    const unitText = habitUnitLabel(h)
    const needsNumeric = !['boolean', 'abstinence'].includes(h.mode)
    const canLinkTime = h.mode === 'minutes' || h.mode === 'hours'

    return (
      <div
        key={h.id}
        className="rounded-2xl border p-4 transition"
        style={{
          borderColor: unwanted ? 'var(--sem-unwanted-border)' : 'var(--sem-positive-border)',
          backgroundColor: 'rgba(255,255,255,0.92)',
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">{h.title}</h3>
              <SemanticBadge tone={unwanted ? 'unwanted' : h.type === 'challenge' ? 'reminder' : 'positive'}>
                {HABIT_TYPE_LABELS[h.type]}
              </SemanticBadge>
              {h.state !== 'active' && (
                <SemanticBadge tone="neutral">
                  {h.state === 'paused' ? 'متوقف مؤقتًا' : 'مؤرشف'}
                </SemanticBadge>
              )}
              <SemanticBadge tone={status === 'success' ? 'positive' : status === 'failed' ? 'unwanted' : 'neutral'}>
                {PERIOD_STATUS_STYLE[status]?.label ?? status}
              </SemanticBadge>
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              الوضع: {MODE_LABELS[h.mode]} · الهدف: {h.target} {unitText}
              {h.minimum != null ? ` · الحد الأدنى: ${h.minimum} ${unitText}` : ''}
              {h.type === 'challenge' && hist?.elapsed != null && hist?.scheduled != null
                ? ` · التحدي: فترة ${hist.elapsed} من ${hist.scheduled}`
                : ''}
            </p>
            {(h.cue || h.replacement || h.reward) && (
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {h.cue && `الإشارة: ${h.cue} · `}
                {h.replacement && `البديل: ${h.replacement} · `}
                {h.reward && `المكافأة: ${h.reward}`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDetailHabit(h)
                setDetailTab('history')
                void loadHabitDetails(h.id)
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
            >
              <History className="inline h-3.5 w-3.5" /> السجل والأدوات
            </button>
            <button
              type="button"
              onClick={() => openEditForm(h)}
              aria-label={`تعديل ${h.title}`}
              className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            {h.state === 'active' ? (
              <button
                type="button"
                title="إيقاف مؤقت"
                onClick={() => handleStateChange(h, 'paused')}
                className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                title="استئناف"
                onClick={() => handleStateChange(h, 'active')}
                className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--sem-positive-text)] hover:bg-[var(--sem-positive-surface)]"
              >
                <Play className="h-3.5 w-3.5" />
              </button>
            )}
            {h.state !== 'archived' && (
              <button
                type="button"
                title="أرشفة"
                onClick={() => handleStateChange(h, 'archived')}
                className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="حذف"
              aria-label={`حذف ${h.title}`}
              onClick={() => setConfirmDeleteId(h.id)}
              className="rounded-xl border border-[var(--sem-danger-border)] bg-white p-1.5 text-[var(--sem-danger-text)] hover:bg-[var(--sem-danger-surface)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {confirmDeleteId === h.id && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--sem-danger-border)] bg-[var(--sem-danger-surface)] p-2.5 text-xs text-[var(--sem-danger-text)]">
            <span>تأكيد حذف «{h.title}» وجميع سجلاتها؟</span>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className={BTN_SECONDARY}>
                تراجع
              </button>
              <button type="button" onClick={() => handleDeleteHabit(h.id)} className={BTN_DANGER}>
                حذف نهائي
              </button>
            </div>
          </div>
        )}

        {/* Quick Check-in Controls */}
        {h.state === 'active' && status !== 'rest' && status !== 'upcoming' && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
            {!needsNumeric ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handleCheckIn(h, selectedDate, {
                      value: h.mode === 'abstinence' ? 0 : 1,
                      status: 'success',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sem-positive-text)] hover:opacity-90"
                >
                  <Check className="h-3.5 w-3.5" />
                  {h.mode === 'abstinence' ? 'التزمت بالامتناع' : 'تم الإنجاز'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCheckIn(h, selectedDate, {
                      value: h.mode === 'abstinence' ? 1 : 0,
                      status: 'failed',
                    })
                  }
                  className="rounded-xl border border-[var(--sem-unwanted-border)] bg-[var(--sem-unwanted-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sem-unwanted-text)] hover:opacity-90"
                >
                  {h.mode === 'abstinence' ? 'حدث تعثر' : 'لم يُنجز'}
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="any"
                  aria-label={`قيمة ${h.title}`}
                  placeholder={`القيمة (${unitText || h.target})`}
                  value={numericValues[h.id] ?? (period?.entry?.value != null ? String(period.entry.value) : '')}
                  onChange={(e) =>
                    setNumericValues((prev) => ({ ...prev, [h.id]: e.target.value }))
                  }
                  className="w-28 rounded-xl border border-[var(--border-strong)] bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const raw = numericValues[h.id]
                    if (raw === undefined || raw === '') return
                    handleCheckIn(h, selectedDate, { value: Number(raw) })
                  }}
                  className="rounded-xl border border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sem-positive-text)]"
                >
                  تسجيل القيمة
                </button>
                {canLinkTime && stoppedEntries.length > 0 && (
                  <div className="flex items-center gap-1">
                    <select
                      aria-label={`ربط جلسة وقت لـ ${h.title}`}
                      value={linkedTimeIds[h.id] ?? ''}
                      onChange={(e) =>
                        setLinkedTimeIds((prev) => ({ ...prev, [h.id]: e.target.value }))
                      }
                      className="rounded-xl border border-[var(--border-strong)] bg-white px-2 py-1.5 text-xs"
                    >
                      <option value="">من سجل الوقت...</option>
                      {stoppedEntries.map((te) => (
                        <option key={te.id} value={te.id}>
                          {te.title} ({Math.round(te.minutes)} د)
                        </option>
                      ))}
                    </select>
                    {linkedTimeIds[h.id] && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCheckIn(h, selectedDate, { timeEntryId: linkedTimeIds[h.id] })
                        }
                        className="rounded-xl bg-[#164a39] px-2.5 py-1.5 text-xs text-white"
                      >
                        اعتماد
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => handleCheckIn(h, selectedDate, { status: 'skipped' })}
              className="rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs text-[var(--text-secondary)]"
            >
              تخطي بعذر
            </button>

            {period?.entry && (
              <button
                type="button"
                onClick={() => handleClearEntry(h, selectedDate)}
                className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]"
              >
                <RotateCcw className="h-3 w-3" /> مسح تسجيل اليوم
              </button>
            )}

            <div className="mr-auto flex items-center gap-3 text-xs text-[var(--text-muted)] tabular-nums">
              <span>
                الالتزام المسجّل:{' '}
                {hist?.completionRate != null ? `${Math.round(hist.completionRate * 100)}%` : '—'}
              </span>
              {hist && hist.streak > 0 && (
                <span className="inline-flex items-center gap-1 text-[var(--sem-reminder-text)]">
                  <Flame className="h-3.5 w-3.5" /> {hist.streak}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="العادات والتحديات والدعم السلوكي"
        subtitle="ابنِ عاداتك الإيجابية، وقلّل السلوكيات غير المرغوبة دون فقدان تقدمك التاريخي عند أي تعثّر."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setResistResult(null)
                setShowResist(true)
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--sem-unwanted-border)] bg-[var(--sem-unwanted-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--sem-unwanted-text)] shadow-sm transition hover:opacity-90"
            >
              <ShieldAlert className="h-4 w-4" />
              ساعدني أقاوم العادة
            </button>
            <button
              type="button"
              onClick={() => setShowKnowledge((v) => !v)}
              className={BTN_SECONDARY}
            >
              <BookOpen className="h-4 w-4 text-[var(--sem-learning-strong)]" />
              المعرفة السلوكية
            </button>
            <button type="button" onClick={() => openCreateForm()} className={BTN_PRIMARY}>
              <Plus className="h-4 w-4" />
              عادة أو تحدٍّ جديد
            </button>
          </>
        }
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {/* Quick Starter Presets + Filter */}
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['active', 'paused', 'archived', 'all'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStateFilter(st)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                stateFilter === st
                  ? 'bg-[#164a39] text-white'
                  : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-white'
              }`}
            >
              {st === 'active'
                ? 'النشطة'
                : st === 'paused'
                  ? 'المتوقفة مؤقتًا'
                  : st === 'archived'
                    ? 'المؤرشفة'
                    : 'الكل'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--text-muted)]">قوالب سريعة:</span>
          <button
            type="button"
            onClick={() =>
              openCreateForm({
                title: 'تقليل استخدام الهاتف غير الضروري',
                type: 'challenge',
                mode: 'upper',
                target: 30,
                unit: 'دقيقة',
                challengeDays: 7,
                replacement: 'المشي 5 دقائق أو قراءة صفحتين',
              })
            }
            className="rounded-full border border-[var(--sem-unwanted-border)] bg-[var(--sem-unwanted-surface)] px-2.5 py-1 text-[var(--sem-unwanted-text)]"
          >
            تحدي الهاتف 7 أيام
          </button>
          <button
            type="button"
            onClick={() =>
              openCreateForm({
                title: 'النوم قبل 10:30 مساءً',
                type: 'build',
                mode: 'boolean',
                target: 1,
                cue: 'وضع الهاتف خارج الغرفة 10:00 م',
              })
            }
            className="rounded-full border border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] px-2.5 py-1 text-[var(--sem-positive-text)]"
          >
            انتظام النوم
          </button>
        </div>
      </Card>

      {/* Emergency Coping Modal ("ساعدني أقاوم العادة") */}
      {showResist && (
        <Card className="border-[var(--sem-unwanted-border)] bg-white">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                دعم فوري لمقاومة الرغبة (يعمل محليًا بدون إنترنت أو ذكاء اصطناعي)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                اختر المحفّز الحالي لتحصل على خطوة عملية فورية وتأجيل مؤقت لمدة 5 دقائق.
              </p>
            </div>
            <button type="button" onClick={() => setShowResist(false)} className={BTN_SECONDARY}>
              إغلاق
            </button>
          </div>
          <form onSubmit={handleResistSubmit} className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className={LABEL_CLASS} htmlFor="resist-trigger">
                المحفّز الآن
              </label>
              <select
                id="resist-trigger"
                value={resistTrigger}
                onChange={(e) => setResistTrigger(e.target.value as keyof typeof TRIGGER_LABELS)}
                className={INPUT_CLASS}
              >
                {(Object.keys(TRIGGER_LABELS) as Array<keyof typeof TRIGGER_LABELS>).map((k) => (
                  <option key={k} value={k}>
                    {TRIGGER_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="resist-habit">
                العادة المرتبطة (اختياري)
              </label>
              <select
                id="resist-habit"
                value={resistHabitId}
                onChange={(e) => setResistHabitId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">— عام —</option>
                {habits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="resist-intensity">
                شدة الرغبة ({resistIntensity}/10)
              </label>
              <input
                id="resist-intensity"
                type="range"
                min={0}
                max={10}
                value={resistIntensity}
                onChange={(e) => setResistIntensity(Number(e.target.value))}
                className="mt-2 w-full accent-[#b87565]"
              />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <button type="submit" className={BTN_PRIMARY}>
                <Sparkles className="h-4 w-4" />
                اقترح خطة فورية
              </button>
            </div>
          </form>
          {resistResult && (
            <div className="mt-4 rounded-2xl border border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] p-4">
              <p className="text-sm font-semibold text-[var(--sem-positive-text)]">
                الخطوة المقترحة الآن:
              </p>
              <p className="mt-1 text-sm text-[var(--text-primary)]">{resistResult.strategy}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sem-positive-text)]">
                <span className="tabular-nums">
                  مؤقت التأجيل: {Math.floor(resistSecondsLeft / 60)}:
                  {String(resistSecondsLeft % 60).padStart(2, '0')}
                </span>
                <span>بعد انتهاء 5 دقائق، قيّم هل زالت الرغبة أم تحتاج بديلاً آخر.</span>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Expandable Knowledge Base */}
      {showKnowledge && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                الاستراتيجيات السلوكية المبنية على الدليل العلمي
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                مصادر محققة ومخزّنة محليًا مع حدود كل دراسة دون مبالغة.
              </p>
            </div>
            <button type="button" onClick={() => setShowKnowledge(false)} className={BTN_SECONDARY}>
              إخفاء
            </button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {knowledge.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</h3>
                  <SemanticBadge tone="learning">{item.appliesTo}</SemanticBadge>
                </div>
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{item.steps.join(' ')}</p>
                <div className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                  {item.sources.map((src) => (
                    <div key={src.doi}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[var(--sem-schedule-text)] hover:underline"
                      >
                        {src.title} ({src.year}) <ExternalLink className="h-3 w-3" />
                      </a>
                      <p className="text-[11px] text-[var(--text-muted)]">محدودية: {src.limitation}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Create / Edit Habit Form */}
      {showForm && (
        <Card>
          <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
            {editingHabit ? `تعديل العادة: ${editingHabit.title}` : 'إنشاء عادة أو تحدٍّ جديد'}
          </h2>
          {editingHabit && (
            <p className="mb-3 rounded-xl bg-[var(--sem-schedule-surface)] px-3 py-2 text-xs text-[var(--sem-schedule-text)]">
              تعديل الجدول أو الهدف يسري على المستقبل فقط ولا يغيّر نتائج الأيام السابقة.
            </p>
          )}
          <form onSubmit={handleSaveHabit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className={LABEL_CLASS} htmlFor="habit-title">
                اسم العادة
              </label>
              <input
                id="habit-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: ورد القرآن أو تجنب السوشيال ميديا"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="habit-type">
                نوع العادة
              </label>
              <select
                id="habit-type"
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as HabitType
                  setType(nextType)
                  if (nextType === 'abstain') {
                    setMode('abstinence')
                    setTarget(0)
                  }
                }}
                className={INPUT_CLASS}
              >
                {(Object.keys(HABIT_TYPE_LABELS) as HabitType[]).map((k) => (
                  <option key={k} value={k}>
                    {HABIT_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-mode">
                نمط القياس
              </label>
              <select
                id="habit-mode"
                value={type === 'abstain' ? 'abstinence' : mode}
                disabled={type === 'abstain'}
                onChange={(e) => setMode(e.target.value as HabitMode)}
                className={INPUT_CLASS}
              >
                {(Object.keys(MODE_LABELS) as HabitMode[]).map((k) => (
                  <option key={k} value={k}>
                    {MODE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-target">
                الهدف الرقمي
              </label>
              <input
                id="habit-target"
                type="number"
                min={0}
                step="any"
                value={target}
                disabled={type === 'abstain'}
                onChange={(e) => setTarget(Number(e.target.value))}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-unit">
                الوحدة (صفحات، دقائق، مرات...)
              </label>
              <input
                id="habit-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="اختياري"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-freq">
                التكرار
              </label>
              <select
                id="habit-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as Habit['frequency'])}
                className={INPUT_CLASS}
              >
                <option value="daily">يومي</option>
                <option value="weekly">هدف أسبوعي</option>
                <option value="weekdays">أيام محددة في الأسبوع</option>
              </select>
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-start">
                تاريخ البدء
              </label>
              <input
                id="habit-start"
                type="date"
                value={startDate}
                disabled={Boolean(editingHabit)}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-end">
                تاريخ الانتهاء (اختياري)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="habit-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {[7, 30, 66, 90].map((daysCount) => (
                  <button
                    key={daysCount}
                    type="button"
                    onClick={() => setEndDate(shiftDate(startDate, daysCount - 1))}
                    className="rounded-lg bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-white"
                  >
                    {daysCount} يوم
                  </button>
                ))}
              </div>
            </div>

            {frequency === 'weekdays' && (
              <div className="sm:col-span-2 lg:col-span-3">
                <span className={LABEL_CLASS}>الأيام المطلوبة</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS_AR.map((name, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleDay(weekdays, setWeekdays, idx)}
                      className={`rounded-xl border px-3 py-1 text-xs ${
                        weekdays.includes(idx)
                          ? 'border-[#164a39] bg-[#164a39] text-white'
                          : 'border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {frequency !== 'weekly' && (
              <div className="sm:col-span-2 lg:col-span-3">
                <span className={LABEL_CLASS}>أيام الراحة المجدولة (لا تُحسب كفشل)</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS_AR.map((name, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleDay(restDays, setRestDays, idx)}
                      className={`rounded-xl border px-3 py-1 text-xs ${
                        restDays.includes(idx)
                          ? 'border-[var(--sem-schedule-strong)] bg-[var(--sem-schedule-surface)] text-[var(--sem-schedule-text)]'
                          : 'border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-min">
                الحد الأدنى المرن (اختياري)
              </label>
              <input
                id="habit-min"
                type="number"
                min={0}
                max={target}
                value={minimum}
                onChange={(e) => setMinimum(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-cue">
                الإشارة / الروتين المرتبط (Cue)
              </label>
              <input
                id="habit-cue"
                value={cue}
                onChange={(e) => setCue(e.target.value)}
                placeholder="مثال: بعد صلاة الفجر مباشرة"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-replacement">
                السلوك البديل (لتقليل عادة)
              </label>
              <input
                id="habit-replacement"
                value={replacement}
                onChange={(e) => setReplacement(e.target.value)}
                placeholder="مثال: قراءة صفحة بدل التصفح"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className={LABEL_CLASS} htmlFor="habit-reward">
                المكافأة الشخصية
              </label>
              <input
                id="habit-reward"
                value={reward}
                onChange={(e) => setReward(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={LABEL_CLASS} htmlFor="habit-ifthen">
                خطة «إذا حدث كذا... فسأفعل كذا»
              </label>
              <input
                id="habit-ifthen"
                value={ifThenPlan}
                onChange={(e) => setIfThenPlan(e.target.value)}
                placeholder="مثال: إذا شعرت بالملل أثناء العمل، سأمشي 3 دقائق"
                className={INPUT_CLASS}
              />
            </div>

            {editingHabit && (
              <div>
                <label className={LABEL_CLASS} htmlFor="habit-effective">
                  تاريخ بدء سريان التعديل
                </label>
                <input
                  id="habit-effective"
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            )}

            <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <button type="button" onClick={() => setShowForm(false)} className={BTN_SECONDARY}>
                إلغاء
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY}>
                {saving ? 'جارٍ الحفظ...' : editingHabit ? 'حفظ التعديل المستقبلي' : 'إنشاء العادة'}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Detail Panel (History, Incidents, Automaticity) */}
      {detailHabit && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                تفاصيل وسجل: {detailHabit.title}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                معدل الالتزام يحسب الأيام المسجّلة فقط (المكتمل ÷ المسجّل) ولا يعاقبك على الأيام غير المسجلة أو أيام الراحة.
              </p>
            </div>
            <button type="button" onClick={() => setDetailHabit(null)} className={BTN_SECONDARY}>
              إغلاق التفاصيل
            </button>
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                ['history', 'التاريخ والخريطة الحرارية'],
                ['incidents', 'سجل التعثّر والتعافي'],
                ['automaticity', 'تأمل التلقائية (غير معياري)'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDetailTab(k)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                  detailTab === k
                    ? 'bg-[#164a39] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {detailTab === 'history' && (
            <div className="space-y-3">
              {histories[detailHabit.id] ? (
                <>
                  <div className="flex flex-wrap gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
                    <span>المسجّل: {histories[detailHabit.id].recorded}</span>
                    <span>الناجح: {histories[detailHabit.id].counts.success ?? 0}</span>
                    <span>أفضل سلسلة: {histories[detailHabit.id].bestStreak}</span>
                    <span>
                      النسبة:{' '}
                      {histories[detailHabit.id].completionRate != null
                        ? `${Math.round((histories[detailHabit.id].completionRate ?? 0) * 100)}%`
                        : 'لا توجد بيانات مسجلة'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                    {histories[detailHabit.id].periods.map((p) => {
                      const st = PERIOD_STATUS_STYLE[p.status] ?? PERIOD_STATUS_STYLE.missing
                      return (
                        <div
                          key={p.date}
                          className="rounded-xl border border-[var(--border-subtle)] p-2 text-center text-[11px]"
                          style={{ backgroundColor: st.bg, color: st.text }}
                        >
                          <div className="font-medium tabular-nums">{p.date.slice(5)}</div>
                          <div className="mt-0.5 text-[10px]">{st.label}</div>
                          {p.status !== 'rest' && p.status !== 'upcoming' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCheckIn(detailHabit, p.date, {
                                  status: p.status === 'success' ? 'failed' : 'success',
                                  value:
                                    p.status === 'success'
                                      ? detailHabit.mode === 'abstinence'
                                        ? 1
                                        : 0
                                      : detailHabit.mode === 'abstinence'
                                        ? 0
                                        : detailHabit.target,
                                })
                              }
                              className="mt-1 underline opacity-80 hover:opacity-100"
                            >
                              تبديل
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">لا يوجد سجل في هذه الفترة.</p>
              )}
            </div>
          )}

          {detailTab === 'incidents' && (
            <div className="space-y-4">
              <form onSubmit={handleAddIncident} className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className={LABEL_CLASS} htmlFor="inc-ctx">
                    السياق / السبب
                  </label>
                  <input
                    id="inc-ctx"
                    value={incContext}
                    onChange={(e) => setIncContext(e.target.value)}
                    placeholder="مثال: بعد العمل مساءً"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="inc-min">
                    المدة بالدقائق (اختياري)
                  </label>
                  <input
                    id="inc-min"
                    type="number"
                    min={0}
                    value={incMinutes}
                    onChange={(e) => setIncMinutes(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="inc-notes">
                    ملاحظة للعودة
                  </label>
                  <input
                    id="inc-notes"
                    value={incNotes}
                    onChange={(e) => setIncNotes(e.target.value)}
                    placeholder="ماذا سأغير المرة القادمة؟"
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button type="submit" className={BTN_PRIMARY}>
                    تسجيل حادثة
                  </button>
                </div>
              </form>
              {incidents.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">لم تُسجّل حوادث لهذه العادة.</p>
              ) : (
                <ul className="space-y-2">
                  {incidents.map((inc) => (
                    <li
                      key={inc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white p-3 text-xs"
                    >
                      <div>
                        <span className="font-medium text-[var(--text-primary)]">{inc.date}</span>
                        {inc.context && ` · ${inc.context}`}
                        {inc.minutes != null && ` · ${inc.minutes} د`}
                        {inc.notes && <p className="mt-0.5 text-[var(--text-secondary)]">{inc.notes}</p>}
                      </div>
                      {inc.recoveredAt ? (
                        <SemanticBadge tone="positive">تم التعافي والعودة</SemanticBadge>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleMarkRecovered(inc)}
                          className={BTN_SECONDARY}
                        >
                          سجّل العودة الآن
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {detailTab === 'automaticity' && (
            <div className="space-y-4">
              <p className="rounded-xl bg-[var(--sem-reminder-surface)] px-3 py-2 text-xs text-[var(--sem-reminder-text)]">
                ملاحظة: هذا التقييم تأمل ذاتي مخصّص (غير معياري) ولا يُستنتج تلقائيًا من طول السلسلة.
              </p>
              <form onSubmit={handleAddAutomaticity} className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className={LABEL_CLASS} htmlFor="auto-rating">
                    مدى التلقائية (1: يتطلب جهدًا وتذكيرًا — 5: يبدأ تلقائيًا)
                  </label>
                  <select
                    id="auto-rating"
                    value={autoRating}
                    onChange={(e) => setAutoRating(Number(e.target.value))}
                    className={INPUT_CLASS}
                  >
                    <option value={1}>1 — يعتمد على التذكير والجهد</option>
                    <option value={2}>2 — يتطلب دفعًا مقصودًا</option>
                    <option value={3}>3 — متوسط السهولة</option>
                    <option value={4}>4 — شبه تلقائي</option>
                    <option value={5}>5 — يبدأ تلقائيًا مع الإشارة</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLASS} htmlFor="auto-notes">
                    ملاحظات حول الإشارة أو الصعوبة
                  </label>
                  <input
                    id="auto-notes"
                    value={autoNotes}
                    onChange={(e) => setAutoNotes(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button type="submit" className={BTN_PRIMARY}>
                    حفظ التقييم الذاتي
                  </button>
                </div>
              </form>
              {autoLogs.length > 0 && (
                <ul className="space-y-1.5 text-xs">
                  {autoLogs.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2"
                    >
                      <span>
                        {a.date}: التقييم {a.rating}/5 {a.notes ? `— ${a.notes}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Habits Lists */}
      {loading ? (
        <Card>
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">جارٍ تحميل العادات...</p>
        </Card>
      ) : filteredHabits.length === 0 ? (
        <Card>
          <EmptyState
            title="لا توجد عادات في هذا التصنيف"
            description="ابدأ بعادة واحدة أو اثنتين فقط لتجنب الإرهاق، ويمكنك تعديلها لاحقًا في أي وقت."
            action={
              <button type="button" onClick={() => openCreateForm()} className={BTN_PRIMARY}>
                <Plus className="h-4 w-4" />
                إضافة عادة جديدة
              </button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {positiveHabits.length > 0 && (
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--sem-positive-text)]">
                  العادات الإيجابية والتحديات ({positiveHabits.length})
                </h2>
              </div>
              <div className="space-y-3">{positiveHabits.map(renderHabitCard)}</div>
            </Card>
          )}
          {unwantedHabits.length > 0 && (
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--sem-unwanted-text)]">
                  عادات التقليل والامتناع ({unwantedHabits.length})
                </h2>
              </div>
              <div className="space-y-3">{unwantedHabits.map(renderHabitCard)}</div>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
