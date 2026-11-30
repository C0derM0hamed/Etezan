import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  BookOpen,
  Check,
  Code2,
  HeartPulse,
  Plus,
  Target,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type { GoalRecord, Habit, QuranRecord } from '../dashboard/types'
import { formatQuranLabel } from '../dashboard/utils'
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
  SURAHS_AR,
  SemanticBadge,
  getErrorMessage,
} from './shared'

interface AreaRecord {
  id: string
  title: string
}

interface ExtendedGoal extends GoalRecord {
  milestones?: Array<{ id: string; title: string; done: boolean }>
  habitIds?: string[]
  taskIds?: string[]
}

interface StudyRecord {
  id: string
  date: string
  topic: string
  minutes: number
  goalId?: string
  kind?: string
  independent?: boolean
  skillGap?: string
  checkpoint?: string
}

interface HealthRecord {
  id: string
  date: string
  kind: 'gym' | 'activity' | 'sleep' | 'weight'
  minutes?: number
  sleepAt?: string
  wakeAt?: string
  energy?: number
  focus?: number
  weight?: number
}

const RECALL_LABELS = [
  { value: 0, label: '0 — إعادة (غدًا)', tone: 'unwanted' as const },
  { value: 1, label: '1 — صعب', tone: 'reminder' as const },
  { value: 2, label: '2 — جيد', tone: 'schedule' as const },
  { value: 3, label: '3 — متقن', tone: 'positive' as const },
]

export default function GoalsPage({ date }: { date: string }) {
  const [tab, setTab] = useState<'goals' | 'quran' | 'study' | 'health'>('goals')
  const [areas, setAreas] = useState<AreaRecord[]>([])
  const [goals, setGoals] = useState<ExtendedGoal[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [quranAll, setQuranAll] = useState<QuranRecord[]>([])
  const [quranDue, setQuranDue] = useState<QuranRecord[]>([])
  const [studyLogs, setStudyLogs] = useState<StudyRecord[]>([])
  const [healthLogs, setHealthLogs] = useState<HealthRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Area & Goal forms
  const [areaTitle, setAreaTitle] = useState('')
  const [goalTitle, setGoalTitle] = useState('')
  const [goalAreaId, setGoalAreaId] = useState('')
  const [goalTarget, setGoalTarget] = useState('100')
  const [goalValue, setGoalValue] = useState('0')
  const [goalUnit, setGoalUnit] = useState('')
  const [goalDeadline, setGoalDeadline] = useState('')
  const [goalMilestonesText, setGoalMilestonesText] = useState('')
  const [goalHabitIds, setGoalHabitIds] = useState<string[]>([])

  // Quran form
  const [qKind, setQKind] = useState<'memorization' | 'revision'>('memorization')
  const [qUnit, setQUnit] = useState<'ayah' | 'page' | 'duration'>('ayah')
  const [qSurah, setQSurah] = useState(1)
  const [qStartAyah, setQStartAyah] = useState(1)
  const [qEndAyah, setQEndAyah] = useState(7)
  const [qEdition, setQEdition] = useState('مصحف المدينة')
  const [qStartPage, setQStartPage] = useState(1)
  const [qEndPage, setQEndPage] = useState(2)
  const [qMinutes, setQMinutes] = useState(20)
  const [qIntervals, setQIntervals] = useState('1, 3, 7, 14, 30')
  const [revNotes, setRevNotes] = useState<Record<string, string>>({})
  const [revMinutes, setRevMinutes] = useState<Record<string, string>>({})

  // Study form
  const [sTopic, setSTopic] = useState('')
  const [sMinutes, setSMinutes] = useState(45)
  const [sKind, setSKind] = useState('independent_coding')
  const [sGoalId, setSGoalId] = useState('')
  const [sIndependent, setSIndependent] = useState(true)
  const [sSkillGap, setSSkillGap] = useState('')
  const [sCheckpoint, setSCheckpoint] = useState('')

  // Health form
  const [hKind, setHKind] = useState<HealthRecord['kind']>('gym')
  const [hMinutes, setHMinutes] = useState('45')
  const [hSleepAt, setHSleepAt] = useState('22:30')
  const [hWakeAt, setHWakeAt] = useState('05:15')
  const [hWeight, setHWeight] = useState('')
  const [hEnergy, setHEnergy] = useState(3)
  const [hFocus, setHFocus] = useState(3)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [areasRes, goalsRes, habitsRes, quranRes, dueRes, studyRes, healthRes] =
        await Promise.all([
          api<{ data: AreaRecord[] }>('/api/domain/areas'),
          api<{ data: ExtendedGoal[] }>('/api/domain/goals'),
          api<{ data: Habit[] }>('/api/domain/habits'),
          api<{ data: QuranRecord[] }>('/api/domain/quran'),
          api<{ data: QuranRecord[] }>(`/api/domain/quran/due?date=${encodeURIComponent(date)}`),
          api<{ data: StudyRecord[] }>('/api/domain/study'),
          api<{ data: HealthRecord[] }>('/api/domain/health'),
        ])
      setAreas(areasRes.data)
      setGoals(goalsRes.data)
      setHabits(habitsRes.data)
      setQuranAll(quranRes.data)
      setQuranDue(dueRes.data)
      setStudyLogs(studyRes.data)
      setHealthLogs(healthRes.data)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function handleAddArea(e: React.FormEvent) {
    e.preventDefault()
    if (!areaTitle.trim()) return
    try {
      await api('/api/domain/areas', 'POST', { title: areaTitle.trim() })
      setAreaTitle('')
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddGoal(e: React.FormEvent) {
    e.preventDefault()
    if (!goalTitle.trim()) return
    setBanner(null)
    try {
      const milestones = goalMilestonesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((title) => ({ id: crypto.randomUUID(), title, done: false }))
      await api('/api/domain/goals', 'POST', {
        title: goalTitle.trim(),
        ...(goalAreaId ? { areaId: goalAreaId } : {}),
        ...(goalTarget ? { target: Number(goalTarget) } : {}),
        ...(goalValue ? { value: Number(goalValue) } : {}),
        ...(goalUnit.trim() ? { unit: goalUnit.trim() } : {}),
        ...(goalDeadline ? { deadline: goalDeadline } : {}),
        ...(milestones.length ? { milestones } : {}),
        ...(goalHabitIds.length ? { habitIds: goalHabitIds } : {}),
      })
      setGoalTitle('')
      setGoalMilestonesText('')
      setGoalHabitIds([])
      setBanner({ tone: 'success', message: 'تم حفظ الهدف بنجاح' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleToggleMilestone(g: ExtendedGoal, milestoneId: string) {
    const nextMilestones = (g.milestones ?? []).map((m) =>
      m.id === milestoneId ? { ...m, done: !m.done } : m
    )
    try {
      await api(`/api/domain/goals/${g.id}`, 'PATCH', { milestones: nextMilestones })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleGoalStepValue(g: ExtendedGoal, delta: number) {
    const next = Math.max(0, (g.value ?? 0) + delta)
    try {
      await api(`/api/domain/goals/${g.id}`, 'PATCH', { value: next })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDeleteResource(resource: string, id: string) {
    try {
      await api(`/api/domain/${resource}/${id}?confirm=true`, 'DELETE')
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddQuran(e: React.FormEvent) {
    e.preventDefault()
    setBanner(null)
    try {
      const intervals = qIntervals
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
      const payload: Record<string, unknown> = {
        date,
        kind: qKind,
        unit: qUnit,
        ...(intervals.length ? { intervals } : {}),
      }
      if (qUnit === 'ayah') {
        payload.surah = Number(qSurah)
        payload.startAyah = Number(qStartAyah)
        payload.endAyah = Number(qEndAyah)
      } else if (qUnit === 'page') {
        payload.edition = qEdition.trim() || 'مصحف المدينة'
        payload.startPage = Number(qStartPage)
        payload.endPage = Number(qEndPage)
      } else {
        payload.minutes = Number(qMinutes)
      }
      await api('/api/domain/quran', 'POST', payload)
      setBanner({ tone: 'success', message: 'تمت إضافة سجل القرآن وجدولة المراجعة المتباعدة' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleQuranRevision(item: QuranRecord, recall: number) {
    setBanner(null)
    try {
      const mins = revMinutes[item.id]
      const notes = revNotes[item.id]
      await api(`/api/domain/quran/${item.id}/revisions`, 'POST', {
        date,
        recall,
        ...(mins ? { minutes: Number(mins) } : {}),
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
      })
      setBanner({ tone: 'success', message: 'تم تسجيل المراجعة وتحديث موعد المراجعة القادم' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDeleteQuranRevision(quranId: string, revId: string) {
    try {
      await api(`/api/domain/quran/${quranId}/revisions/${revId}?confirm=true`, 'DELETE')
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddStudy(e: React.FormEvent) {
    e.preventDefault()
    if (!sTopic.trim()) return
    setBanner(null)
    try {
      await api('/api/domain/study', 'POST', {
        date,
        topic: sTopic.trim(),
        minutes: Number(sMinutes),
        kind: sKind,
        independent: sIndependent,
        ...(sGoalId ? { goalId: sGoalId } : {}),
        ...(sSkillGap.trim() ? { skillGap: sSkillGap.trim() } : {}),
        ...(sCheckpoint.trim() ? { checkpoint: sCheckpoint.trim() } : {}),
      })
      setSTopic('')
      setSSkillGap('')
      setSCheckpoint('')
      setBanner({ tone: 'success', message: 'تم تسجيل جلسة التعلّم البرمجي' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddHealth(e: React.FormEvent) {
    e.preventDefault()
    setBanner(null)
    try {
      await api('/api/domain/health', 'POST', {
        date,
        kind: hKind,
        ...(hMinutes && hKind !== 'weight' ? { minutes: Number(hMinutes) } : {}),
        ...(hKind === 'sleep' ? { sleepAt: hSleepAt, wakeAt: hWakeAt } : {}),
        ...(hKind === 'weight' && hWeight ? { weight: Number(hWeight) } : {}),
        energy: Number(hEnergy),
        focus: Number(hFocus),
      })
      setBanner({ tone: 'success', message: 'تم حفظ السجل الصحي محليًا في قاعدة التطبيق' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  const studyTotals = useMemo(() => {
    let independent = 0
    let assisted = 0
    for (const s of studyLogs) {
      if (s.independent === false) assisted += s.minutes || 0
      else independent += s.minutes || 0
    }
    return { independent, assisted }
  }, [studyLogs])

  return (
    <div className="space-y-5">
      <PageHeader
        title="الأهداف ومجالات الحياة"
        subtitle="اربط أهدافك اليومية بمجالات حياتك، وتابع حفظ القرآن بالمراجعة المتباعدة، والتعلّم المستقل، والصحة والنوم."
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['goals', 'الأهداف والمجالات', Target],
            ['quran', `القرآن والمراجعة (${quranDue.length} مستحق)`, BookOpen],
            ['study', 'البرمجة والتطوير المهني', Code2],
            ['health', 'الصحة والنوم والنشاط', HeartPulse],
          ] as const
        ).map(([k, lbl, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-2 text-sm font-medium transition ${
              tab === k
                ? 'border-[#164a39] bg-[#164a39] text-white shadow-sm'
                : 'border-[var(--border-subtle)] bg-white text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <Icon className="h-4 w-4" />
            {lbl}
          </button>
        ))}
      </div>

      {/* Tab 1: Areas & Goals */}
      {tab === 'goals' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <Card>
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
                مجالات الحياة ({areas.length})
              </h2>
              <form onSubmit={handleAddArea} className="mb-3 flex gap-2">
                <input
                  value={areaTitle}
                  onChange={(e) => setAreaTitle(e.target.value)}
                  placeholder="مجال جديد (مثال: المسار المهني، الأسرة)"
                  className={INPUT_CLASS}
                />
                <button type="submit" className={BTN_PRIMARY}>
                  إضافة
                </button>
              </form>
              <div className="flex flex-wrap gap-2">
                {areas.map((a) => (
                  <span
                    key={a.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-white px-3 py-1 text-xs"
                  >
                    {a.title}
                    <button
                      type="button"
                      onClick={() => handleDeleteResource('areas', a.id)}
                      aria-label={`حذف مجال ${a.title}`}
                      className="text-[var(--text-muted)] hover:text-[var(--sem-danger-text)]"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </Card>

            <Card>
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">هدف جديد</h2>
              <form onSubmit={handleAddGoal} className="space-y-3">
                <div>
                  <label className={LABEL_CLASS} htmlFor="goal-title">
                    عنوان الهدف
                  </label>
                  <input
                    id="goal-title"
                    required
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="مثال: إتقان بناء تطبيقات الويب والمقابلات"
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="goal-area">
                      المجال
                    </label>
                    <select
                      id="goal-area"
                      value={goalAreaId}
                      onChange={(e) => setGoalAreaId(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">عام</option>
                      {areas.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="goal-deadline">
                      الموعد المستهدف
                    </label>
                    <input
                      id="goal-deadline"
                      type="date"
                      value={goalDeadline}
                      onChange={(e) => setGoalDeadline(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="goal-value">
                      الحالي
                    </label>
                    <input
                      id="goal-value"
                      type="number"
                      min={0}
                      value={goalValue}
                      onChange={(e) => setGoalValue(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="goal-target">
                      المستهدف
                    </label>
                    <input
                      id="goal-target"
                      type="number"
                      min={1}
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="goal-unit">
                      الوحدة
                    </label>
                    <input
                      id="goal-unit"
                      value={goalUnit}
                      onChange={(e) => setGoalUnit(e.target.value)}
                      placeholder="ساعة / مسألة"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="goal-milestones">
                    محطات رئيسية (سطر لكل محطة)
                  </label>
                  <textarea
                    id="goal-milestones"
                    rows={2}
                    value={goalMilestonesText}
                    onChange={(e) => setGoalMilestonesText(e.target.value)}
                    placeholder="إنهاء الأساسيات&#10;حل 20 مسألة مستقلة"
                    className={INPUT_CLASS}
                  />
                </div>
                {habits.length > 0 && (
                  <div>
                    <span className={LABEL_CLASS}>عادات مرتبطة</span>
                    <div className="flex flex-wrap gap-1.5">
                      {habits.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() =>
                            setGoalHabitIds((prev) =>
                              prev.includes(h.id) ? prev.filter((x) => x !== h.id) : [...prev, h.id]
                            )
                          }
                          className={`rounded-xl border px-2.5 py-1 text-xs ${
                            goalHabitIds.includes(h.id)
                              ? 'border-[#164a39] bg-[#164a39] text-white'
                              : 'border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]'
                          }`}
                        >
                          {h.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button type="submit" className={BTN_PRIMARY}>
                  <Plus className="h-4 w-4" /> حفظ الهدف
                </button>
              </form>
            </Card>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <Card>
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
                الأهداف النشطة ({goals.length})
              </h2>
              {loading ? (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">جارٍ التحميل...</p>
              ) : goals.length === 0 ? (
                <EmptyState
                  title="لا توجد أهداف بعد"
                  description="أضف هدفًا واحدًا قابلاً للقياس في البرمجة أو القرآن أو الصحة."
                />
              ) : (
                <div className="space-y-3">
                  {goals.map((g) => {
                    const pct =
                      g.target && g.target > 0
                        ? Math.min(100, Math.round(((g.value ?? 0) / g.target) * 100))
                        : null
                    const area = areas.find((a) => a.id === g.areaId)
                    return (
                      <div
                        key={g.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-white p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                                {g.title}
                              </h3>
                              {area && <SemanticBadge tone="schedule">{area.title}</SemanticBadge>}
                              {g.deadline && (
                                <SemanticBadge tone="reminder">حتى {g.deadline}</SemanticBadge>
                              )}
                            </div>
                            {g.target != null && (
                              <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                                التقدّم: {g.value ?? 0} / {g.target} {g.unit ?? ''} ({pct}%)
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleGoalStepValue(g, 1)}
                              className="rounded-xl border border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] px-2.5 py-1 text-xs font-medium text-[var(--sem-positive-text)]"
                            >
                              +1
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteResource('goals', g.id)}
                              aria-label={`حذف هدف ${g.title}`}
                              className="rounded-xl border border-[var(--sem-danger-border)] bg-white p-1.5 text-[var(--sem-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {pct !== null && (
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                            <div
                              className="h-full rounded-full bg-[#548268] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}

                        {g.milestones && g.milestones.length > 0 && (
                          <ul className="mt-3 space-y-1.5">
                            {g.milestones.map((m) => (
                              <li key={m.id}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleMilestone(g, m.id)}
                                  className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"
                                >
                                  <span
                                    className={`flex h-4 w-4 items-center justify-center rounded border ${
                                      m.done
                                        ? 'border-[#548268] bg-[#548268] text-white'
                                        : 'border-[var(--border-strong)] bg-white'
                                    }`}
                                  >
                                    {m.done && <Check className="h-3 w-3" />}
                                  </span>
                                  <span className={m.done ? 'line-through opacity-65' : ''}>
                                    {m.title}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Tab 2: Quran Memorization & Adaptive Spaced Revision */}
      {tab === 'quran' && (
        <div className="space-y-5">
          <Card className="border-[var(--sem-positive-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  المراجعات المستحقة اليوم ({quranDue.length})
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  تعتمد المراجعة على الاسترجاع النشط والتكرار المتباعد القابل للتعديل. لا يولّد النظام آيات قرآنية بالذكاء الاصطناعي.
                </p>
              </div>
              <SemanticBadge tone="positive">سجل مراجع موثوق</SemanticBadge>
            </div>

            {quranDue.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                لا توجد مراجعات مستحقة حتى {date}.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {quranDue.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-[var(--sem-positive-border)] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {formatQuranLabel(q)}
                        </span>
                        <span className="mr-2 text-xs text-[var(--text-muted)]">
                          ({q.kind === 'memorization' ? 'حفظ جديد' : 'مراجعة قديم'} · مستحق: {q.dueDate})
                        </span>
                      </div>
                    </div>
                    <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      <input
                        type="number"
                        min={0}
                        placeholder="دقائق المراجعة (اختياري)"
                        value={revMinutes[q.id] ?? ''}
                        onChange={(e) =>
                          setRevMinutes((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className={INPUT_CLASS}
                      />
                      <input
                        placeholder="ملاحظة عن مواضع التثبيت (اختياري)"
                        value={revNotes[q.id] ?? ''}
                        onChange={(e) =>
                          setRevNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {RECALL_LABELS.map((r) => (
                        <button
                          key={r.value}
                          type="button"
                          onClick={() => handleQuranRevision(q, r.value)}
                          className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-white"
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
                تسجيل وحدة حفظ أو مراجعة
              </h2>
              <form onSubmit={handleAddQuran} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="q-kind">
                      النوع
                    </label>
                    <select
                      id="q-kind"
                      value={qKind}
                      onChange={(e) => setQKind(e.target.value as 'memorization' | 'revision')}
                      className={INPUT_CLASS}
                    >
                      <option value="memorization">حفظ جديد</option>
                      <option value="revision">مراجعة محفوظ سابق</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="q-unit">
                      وحدة القياس
                    </label>
                    <select
                      id="q-unit"
                      value={qUnit}
                      onChange={(e) => setQUnit(e.target.value as 'ayah' | 'page' | 'duration')}
                      className={INPUT_CLASS}
                    >
                      <option value="ayah">سورة وآيات</option>
                      <option value="page">صفحات ومصحف</option>
                      <option value="duration">مدة زمنية</option>
                    </select>
                  </div>
                </div>

                {qUnit === 'ayah' && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-3">
                      <label className={LABEL_CLASS} htmlFor="q-surah">
                        السورة
                      </label>
                      <select
                        id="q-surah"
                        value={qSurah}
                        onChange={(e) => setQSurah(Number(e.target.value))}
                        className={INPUT_CLASS}
                      >
                        {SURAHS_AR.map((name, idx) => (
                          <option key={idx + 1} value={idx + 1}>
                            {idx + 1}. {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLASS} htmlFor="q-start-ayah">
                        من آية
                      </label>
                      <input
                        id="q-start-ayah"
                        type="number"
                        min={1}
                        value={qStartAyah}
                        onChange={(e) => setQStartAyah(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS} htmlFor="q-end-ayah">
                        إلى آية
                      </label>
                      <input
                        id="q-end-ayah"
                        type="number"
                        min={1}
                        max={286}
                        value={qEndAyah}
                        onChange={(e) => setQEndAyah(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                )}

                {qUnit === 'page' && (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-3">
                      <label className={LABEL_CLASS} htmlFor="q-edition">
                        طبعة المصحف
                      </label>
                      <input
                        id="q-edition"
                        value={qEdition}
                        onChange={(e) => setQEdition(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS} htmlFor="q-start-page">
                        من صفحة
                      </label>
                      <input
                        id="q-start-page"
                        type="number"
                        min={1}
                        value={qStartPage}
                        onChange={(e) => setQStartPage(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS} htmlFor="q-end-page">
                        إلى صفحة
                      </label>
                      <input
                        id="q-end-page"
                        type="number"
                        min={1}
                        value={qEndPage}
                        onChange={(e) => setQEndPage(Number(e.target.value))}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                )}

                {qUnit === 'duration' && (
                  <div>
                    <label className={LABEL_CLASS} htmlFor="q-minutes">
                      المدة بالدقائق
                    </label>
                    <input
                      id="q-minutes"
                      type="number"
                      min={1}
                      value={qMinutes}
                      onChange={(e) => setQMinutes(Number(e.target.value))}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                <div>
                  <label className={LABEL_CLASS} htmlFor="q-intervals">
                    فترات التكرار المتباعد بالأيام (افتراضي عملي قابل للتعديل)
                  </label>
                  <input
                    id="q-intervals"
                    value={qIntervals}
                    onChange={(e) => setQIntervals(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <button type="submit" className={BTN_PRIMARY}>
                  <Plus className="h-4 w-4" /> حفظ وحدة القرآن
                </button>
              </form>
            </Card>

            <Card className="lg:col-span-7">
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
                جميع سجلات القرآن ({quranAll.length})
              </h2>
              {quranAll.length === 0 ? (
                <EmptyState
                  title="لا توجد سجلات قرآن بعد"
                  description="سجّل وردك أو حفظك ليتم جدولة مراجعاته تلقائيًا حسب جودة الاسترجاع."
                />
              ) : (
                <div className="space-y-3">
                  {quranAll.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[var(--text-primary)]">
                            {formatQuranLabel(item)}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">
                            تاريخ التسجيل: {item.date} · المراجعة القادمة: {item.dueDate}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteResource('quran', item.id)}
                          className="rounded-xl border border-[var(--sem-danger-border)] p-1.5 text-[var(--sem-danger-text)]"
                          aria-label={`حذف سجل ${formatQuranLabel(item)}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {item.revisions && item.revisions.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-secondary)]">
                          {item.revisions.map((rev) => (
                            <li key={rev.id} className="flex items-center justify-between">
                              <span>
                                {rev.date}: تقييم {rev.recall}/3
                                {rev.minutes ? ` (${rev.minutes} د)` : ''}
                                {rev.notes ? ` — ${rev.notes}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuranRevision(item.id, rev.id)}
                                className="text-[var(--sem-danger-text)] hover:underline"
                              >
                                حذف
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* Tab 3: Programming & Career */}
      {tab === 'study' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
              تسجيل جلسة برمجة أو تحضير مهني
            </h2>
            <form onSubmit={handleAddStudy} className="space-y-3">
              <div>
                <label className={LABEL_CLASS} htmlFor="s-topic">
                  الموضوع أو المشروع
                </label>
                <input
                  id="s-topic"
                  required
                  value={sTopic}
                  onChange={(e) => setSTopic(e.target.value)}
                  placeholder="مثال: بناء REST API أو حل مسائل خوارزميات"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLASS} htmlFor="s-minutes">
                    المدة (دقيقة)
                  </label>
                  <input
                    id="s-minutes"
                    type="number"
                    min={1}
                    value={sMinutes}
                    onChange={(e) => setSMinutes(Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="s-kind">
                    المسار
                  </label>
                  <select
                    id="s-kind"
                    value={sKind}
                    onChange={(e) => setSKind(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="independent_coding">برمجة مستقلة</option>
                    <option value="problem_solving">حل مشكلات</option>
                    <option value="interview_prep">تحضير مقابلات</option>
                    <option value="roadmap">خارطة تعلم</option>
                    <option value="freelance">عمل حر (Freelance)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="s-goal">
                  الهدف المرتبط (اختياري)
                </label>
                <select
                  id="s-goal"
                  value={sGoalId}
                  onChange={(e) => setSGoalId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">بدون ربط</option>
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="s-indep"
                  type="checkbox"
                  checked={sIndependent}
                  onChange={(e) => setSIndependent(e.target.checked)}
                  className="h-4 w-4 accent-[#164a39]"
                />
                <label htmlFor="s-indep" className="text-xs text-[var(--text-primary)]">
                  عمل مستقل بدون الاعتماد على الذكاء الاصطناعي في كتابة الحل
                </label>
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="s-gap">
                  فجوة مهارية مكتشفة (اختياري)
                </label>
                <input
                  id="s-gap"
                  value={sSkillGap}
                  onChange={(e) => setSSkillGap(e.target.value)}
                  placeholder="مثال: إدارة الذاكرة أو فهارس SQL"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="s-check">
                  نقطة تحقق (Checkpoint)
                </label>
                <input
                  id="s-check"
                  value={sCheckpoint}
                  onChange={(e) => setSCheckpoint(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <button type="submit" className={BTN_PRIMARY}>
                <Plus className="h-4 w-4" /> حفظ الجلسة
              </button>
            </form>
          </Card>

          <Card className="lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                سجل التعلم والمهارات ({studyLogs.length})
              </h2>
              <div className="flex gap-2">
                <SemanticBadge tone="positive">عمل مستقل: {studyTotals.independent} د</SemanticBadge>
                <SemanticBadge tone="learning">بمساعدة AI: {studyTotals.assisted} د</SemanticBadge>
              </div>
            </div>
            {studyLogs.length === 0 ? (
              <EmptyState
                title="لا توجد جلسات دراسة مسجلة"
                description="سجّل جلساتك البرمجية مع التفريق بين الممارسة المستقلة والعمل بمساعدة الأدوات."
              />
            ) : (
              <ul className="space-y-2.5">
                {studyLogs.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {s.topic}
                        </span>
                        <SemanticBadge tone={s.independent !== false ? 'positive' : 'learning'}>
                          {s.independent !== false ? 'مستقل' : 'بمساعدة AI'}
                        </SemanticBadge>
                        <SemanticBadge tone="neutral">{s.minutes} د</SemanticBadge>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">
                        {s.date} {s.skillGap ? `· فجوة: ${s.skillGap}` : ''}
                        {s.checkpoint ? ` · إنجاز: ${s.checkpoint}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteResource('study', s.id)}
                      className="rounded-lg p-1 text-[var(--sem-danger-text)]"
                      aria-label={`حذف جلسة ${s.topic}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* Tab 4: Health, Gym, Sleep */}
      {tab === 'health' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <h2 className="mb-2 text-base font-semibold text-[var(--text-primary)]">
              تسجيل الصحة والنوم والنشاط
            </h2>
            <p className="mb-3 rounded-xl bg-[var(--sem-positive-surface)] px-3 py-2 text-xs text-[var(--sem-positive-text)]">
              خصوصية: جميع السجلات الصحية والنوم تُحفظ في التطبيق ولا تُرسل إلى Google Gemini.
            </p>
            <form onSubmit={handleAddHealth} className="space-y-3">
              <div>
                <label className={LABEL_CLASS} htmlFor="h-kind">
                  النوع
                </label>
                <select
                  id="h-kind"
                  value={hKind}
                  onChange={(e) => setHKind(e.target.value as HealthRecord['kind'])}
                  className={INPUT_CLASS}
                >
                  <option value="gym">تمرين / جيم</option>
                  <option value="activity">نشاط بدني / مشي</option>
                  <option value="sleep">ساعات النوم</option>
                  <option value="weight">الوزن (اختياري)</option>
                </select>
              </div>
              {hKind !== 'weight' && (
                <div>
                  <label className={LABEL_CLASS} htmlFor="h-mins">
                    المدة بالدقائق
                  </label>
                  <input
                    id="h-mins"
                    type="number"
                    min={0}
                    value={hMinutes}
                    onChange={(e) => setHMinutes(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              )}
              {hKind === 'sleep' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="h-sleep-at">
                      وقت النوم
                    </label>
                    <input
                      id="h-sleep-at"
                      type="time"
                      value={hSleepAt}
                      onChange={(e) => setHSleepAt(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="h-wake-at">
                      وقت الاستيقاظ
                    </label>
                    <input
                      id="h-wake-at"
                      type="time"
                      value={hWakeAt}
                      onChange={(e) => setHWakeAt(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              )}
              {hKind === 'weight' && (
                <div>
                  <label className={LABEL_CLASS} htmlFor="h-weight">
                    الوزن (كجم)
                  </label>
                  <input
                    id="h-weight"
                    type="number"
                    step="0.1"
                    min={20}
                    value={hWeight}
                    onChange={(e) => setHWeight(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLASS} htmlFor="h-energy">
                    الطاقة الذاتية (1–5)
                  </label>
                  <input
                    id="h-energy"
                    type="number"
                    min={1}
                    max={5}
                    value={hEnergy}
                    onChange={(e) => setHEnergy(Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="h-focus">
                    التركيز الذاتي (1–5)
                  </label>
                  <input
                    id="h-focus"
                    type="number"
                    min={1}
                    max={5}
                    value={hFocus}
                    onChange={(e) => setHFocus(Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <button type="submit" className={BTN_PRIMARY}>
                <Activity className="h-4 w-4" /> حفظ السجل
              </button>
            </form>
          </Card>

          <Card className="lg:col-span-7">
            <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
              السجل الصحي والنشاط ({healthLogs.length})
            </h2>
            {healthLogs.length === 0 ? (
              <EmptyState
                title="لا توجد سجلات صحية بعد"
                description="سجّل حصص الجيم أو النوم لتتبع انتظامك دون ضغط أو مبالغة."
              />
            ) : (
              <ul className="space-y-2">
                {healthLogs.map((h) => (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {h.kind === 'gym'
                          ? 'تمرين جيم'
                          : h.kind === 'activity'
                            ? 'نشاط بدني'
                            : h.kind === 'sleep'
                              ? 'نوم'
                              : 'وزن'}
                      </span>
                      <span className="mr-2 text-[var(--text-muted)]">
                        {h.date}
                        {h.minutes != null ? ` · ${h.minutes} د` : ''}
                        {h.sleepAt && h.wakeAt ? ` · ${h.sleepAt} → ${h.wakeAt}` : ''}
                        {h.weight != null ? ` · ${h.weight} كجم` : ''}
                        {h.energy != null ? ` · طاقة ${h.energy}/5` : ''}
                        {h.focus != null ? ` · تركيز ${h.focus}/5` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteResource('health', h.id)}
                      className="rounded-lg p-1 text-[var(--sem-danger-text)]"
                      aria-label={`حذف سجل ${h.date}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
