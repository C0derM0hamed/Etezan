import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  FlaskConical,
  NotebookPen,
  Plus,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type { ProgressResponse, ReviewRecord } from '../dashboard/types'
import { formatDurationAr, shiftDate } from '../dashboard/utils'
import {
  BTN_PRIMARY,
  Card,
  EmptyState,
  FeedbackBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  PageHeader,
  SemanticBadge,
  getErrorMessage,
} from './shared'

interface KnowledgeItem {
  id: string
  title: string
  steps: string[]
}

interface ExtendedProgress extends ProgressResponse {
  incidents?: Array<{ id: string; habitId: string; date: string; minutes?: number; recoveryMinutes?: number | null }>
  urges?: Array<{ id: string; date: string; trigger: string; intensity?: number }>
  automaticity?: Array<{ id: string; habitId: string; date: string; rating?: number }>
  study?: Array<{ id: string; date: string; topic: string; minutes: number; independent?: boolean }>
  health?: Array<{ id: string; date: string; kind: string; minutes?: number; energy?: number; focus?: number }>
  timeDistribution?: Array<{ date: string; category: string; goalId?: string | null; minutes: number }>
}

interface ExperimentRecord {
  id: string
  title: string
  question: string
  change: string
  metric: string
  startDate: string
  endDate: string
  baseline: number[]
  comparison: number[]
}

interface ExperimentResult {
  baseline: { count: number; mean: number | null }
  comparison: { count: number; mean: number | null }
  limitation: string
  nextStep: string
}

export default function ProgressPage({ date }: { date: string }) {
  const [from, setFrom] = useState(() => shiftDate(date, -29))
  const [to, setTo] = useState(date)
  const [progress, setProgress] = useState<ExtendedProgress | null>(null)
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([])
  const [reviews, setReviews] = useState<Array<ReviewRecord & { completedWork?: string; setbacks?: string; tomorrowPriority?: string; adjustments?: string }>>([])
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([])
  const [expResults, setExpResults] = useState<Record<string, ExperimentResult>>({})
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Review form
  const [revPeriod, setRevPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [revWork, setRevWork] = useState('')
  const [revSleep, setRevSleep] = useState('')
  const [revEnergy, setRevEnergy] = useState(3)
  const [revFocus, setRevFocus] = useState(3)
  const [revSetbacks, setRevSetbacks] = useState('')
  const [revPriority, setRevPriority] = useState('')
  const [revAdjustments, setRevAdjustments] = useState('')

  // Experiment form
  const [expTitle, setExpTitle] = useState('')
  const [expQuestion, setExpQuestion] = useState('')
  const [expChange, setExpChange] = useState('')
  const [expMetric, setExpMetric] = useState('')
  const [expSampleInputs, setExpSampleInputs] = useState<Record<string, { bucket: 'baseline' | 'comparison'; val: string }>>({})

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [progRes, knowRes, revRes, expRes] = await Promise.all([
        api<{ data: ExtendedProgress }>(`/api/domain/progress?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
        api<{ data: KnowledgeItem[] }>('/api/domain/knowledge').catch(() => ({ data: [] })),
        api<{ data: typeof reviews }>(`/api/domain/reviews?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
        api<{ data: ExperimentRecord[] }>('/api/domain/experiments'),
      ])
      setProgress(progRes.data)
      setKnowledge(knowRes.data)
      setReviews(revRes.data)
      setExperiments(expRes.data)

      const resultsEntries = await Promise.all(
        expRes.data.map(async (ex) => {
          const r = await api<{ data: ExperimentResult }>(`/api/domain/experiments/${ex.id}/results`)
          return [ex.id, r.data] as const
        })
      )
      setExpResults(Object.fromEntries(resultsEntries))
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault()
    setBanner(null)
    try {
      await api('/api/domain/reviews', 'POST', {
        date: to,
        period: revPeriod,
        ...(revWork.trim() ? { completedWork: revWork.trim() } : {}),
        ...(revSleep ? { sleepMinutes: Number(revSleep) } : {}),
        energy: Number(revEnergy),
        focus: Number(revFocus),
        ...(revSetbacks.trim() ? { setbacks: revSetbacks.trim() } : {}),
        ...(revPriority.trim() ? { tomorrowPriority: revPriority.trim() } : {}),
        ...(revAdjustments.trim() ? { adjustments: revAdjustments.trim() } : {}),
      })
      setRevWork('')
      setRevSetbacks('')
      setRevPriority('')
      setRevAdjustments('')
      setBanner({ tone: 'success', message: 'تم حفظ المراجعة' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleCreateExperiment(e: React.FormEvent) {
    e.preventDefault()
    if (!expTitle.trim() || !expQuestion.trim() || !expChange.trim() || !expMetric.trim()) return
    setBanner(null)
    try {
      await api('/api/domain/experiments', 'POST', {
        title: expTitle.trim(),
        question: expQuestion.trim(),
        change: expChange.trim(),
        metric: expMetric.trim(),
        startDate: from,
        endDate: to,
        baseline: [],
        comparison: [],
      })
      setExpTitle('')
      setExpQuestion('')
      setExpChange('')
      setExpMetric('')
      setBanner({ tone: 'success', message: 'تمت إضافة التجربة الشخصية' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddSample(exp: ExperimentRecord) {
    const entry = expSampleInputs[exp.id] ?? { bucket: 'baseline', val: '' }
    const num = Number(entry.val)
    if (!entry.val.trim() || !Number.isFinite(num)) return
    try {
      const updated =
        entry.bucket === 'baseline'
          ? { baseline: [...(exp.baseline ?? []), num] }
          : { comparison: [...(exp.comparison ?? []), num] }
      await api(`/api/domain/experiments/${exp.id}`, 'PATCH', updated)
      setExpSampleInputs((prev) => ({ ...prev, [exp.id]: { ...entry, val: '' } }))
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDelete(resource: 'reviews' | 'experiments', id: string) {
    try {
      await api(`/api/domain/${resource}/${id}?confirm=true`, 'DELETE')
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  const timeByCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of progress?.timeDistribution ?? []) {
      map.set(row.category, (map.get(row.category) ?? 0) + row.minutes)
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [progress?.timeDistribution])

  const studyTotalMinutes = useMemo(
    () => (progress?.study ?? []).reduce((sum, s) => sum + (s.minutes || 0), 0),
    [progress?.study]
  )

  const gymSessions = useMemo(
    () => (progress?.health ?? []).filter((h) => h.kind === 'gym' || h.kind === 'activity').length,
    [progress?.health]
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="التطوّر والتقارير والمراجعات"
        subtitle="قياسات فعلية من سجلاتك فقط — دون أرقام مصطنعة أو استنتاجات سببية متسرعة."
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {/* Date Range Filter */}
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                setTo(date)
                setFrom(shiftDate(date, -(d - 1)))
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
            >
              آخر {d} أيام
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="prog-from">من:</label>
          <input
            id="prog-from"
            type="date"
            value={from}
            onChange={(e) => e.target.value && setFrom(e.target.value)}
            className="rounded-xl border border-[var(--border-strong)] bg-white px-2.5 py-1.5"
          />
          <label htmlFor="prog-to">إلى:</label>
          <input
            id="prog-to"
            type="date"
            value={to}
            onChange={(e) => e.target.value && setTo(e.target.value)}
            className="rounded-xl border border-[var(--border-strong)] bg-white px-2.5 py-1.5"
          />
        </div>
      </Card>

      {loading || !progress ? (
        <Card>
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">جارٍ تجميع السجلات...</p>
        </Card>
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="etzan-metric-green">
              <p className="text-xs text-[var(--text-secondary)]">العادات النشطة</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {progress.habits.length}
              </p>
            </Card>
            <Card className="etzan-metric-blue">
              <p className="text-xs text-[var(--text-secondary)]">ساعات الدراسة والبرمجة</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {formatDurationAr(studyTotalMinutes)}
              </p>
            </Card>
            <Card className="etzan-metric-amber">
              <p className="text-xs text-[var(--text-secondary)]">حصص النشاط والجيم</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {gymSessions}
              </p>
            </Card>
            <Card className="etzan-metric-lavender">
              <p className="text-xs text-[var(--text-secondary)]">مراجعات القرآن المستحقة</p>
              <p className="mt-1 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {progress.quranDue.length}
              </p>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Habit Adherence */}
            <Card className="lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                  <BarChart3 className="h-4 w-4 text-[var(--sem-positive-text)]" />
                  التزام العادات (الأيام المسجّلة فقط)
                </h2>
              </div>
              {progress.habits.length === 0 ? (
                <EmptyState
                  title="لا توجد عادات مسجّلة في هذه الفترة"
                  description="عند إضافة العادات وتسجيلها ستظهر نسب الالتزام الدقيقة هنا."
                />
              ) : (
                <div className="space-y-3">
                  {progress.habits.map((h) => {
                    const pct = h.completionRate != null ? Math.round(h.completionRate * 100) : null
                    const suggestion = h.suggestedStrategyId
                      ? knowledge.find((k) => k.id === h.suggestedStrategyId)
                      : null
                    return (
                      <div
                        key={h.habit.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {h.habit.title}
                          </span>
                          <span className="text-xs font-semibold text-[var(--sem-positive-text)] tabular-nums">
                            {pct != null ? `${pct}% (${h.counts.success ?? 0}/${h.recorded} مسجّل)` : 'لا يوجد تسجيل بعد'}
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                          <div
                            className="h-full rounded-full bg-[#548268]"
                            style={{ width: `${pct ?? 0}%` }}
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                          <span>ناجح: {h.counts.success ?? 0}</span>
                          <span>جزئي: {h.counts.partial ?? 0}</span>
                          <span>غير محقق: {h.counts.failed ?? 0}</span>
                          <span>راحة: {h.counts.rest ?? 0}</span>
                          <span>غير مسجّل: {h.counts.missing ?? 0}</span>
                          <span>أفضل سلسلة: {h.bestStreak}</span>
                        </div>
                        {suggestion && (
                          <div className="mt-2 rounded-xl bg-[var(--sem-learning-surface)] px-3 py-2 text-xs text-[var(--sem-learning-text)]">
                            <BookOpen className="inline h-3.5 w-3.5" /> اقتراح سلوكي: <strong>{suggestion.title}</strong> — {suggestion.steps[0]}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>

            {/* Time Distribution & Behavioral Signals */}
            <Card className="space-y-4 lg:col-span-5">
              <div>
                <h2 className="mb-2 text-base font-semibold text-[var(--text-primary)]">
                  توزيع الوقت المسجّل حسب الفئة
                </h2>
                {timeByCategory.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    لا توجد جلسات وقت مكتملة في هذه الفترة.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {timeByCategory.map(([cat, mins]) => (
                      <li
                        key={cat}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-[var(--text-primary)]">{cat}</span>
                        <span className="font-semibold text-[var(--sem-schedule-text)] tabular-nums">
                          {formatDurationAr(mins)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">
                  التعثّر والتعافي والمؤشرات الذاتية
                </h3>
                <div className="flex flex-wrap gap-2 text-xs">
                  <SemanticBadge tone="unwanted">
                    الحوادث المسجلة: {progress.incidents?.length ?? 0}
                  </SemanticBadge>
                  <SemanticBadge tone="reminder">
                    نوبات الرغبة المسجلة: {progress.urges?.length ?? 0}
                  </SemanticBadge>
                  <SemanticBadge tone="neutral">
                    تقييمات التلقائية (ذاتي): {progress.automaticity?.length ?? 0}
                  </SemanticBadge>
                </div>
                {progress.incidents && progress.incidents.some((i) => i.recoveryMinutes != null) && (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    متوسط زمن التعافي المسجّل يعكس سرعة عودتك بعد أي تعثّر دون مسح إنجازك.
                  </p>
                )}
              </div>
            </Card>
          </div>

          {/* Reviews & Personal Experiments */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Daily / Weekly / Monthly Reviews */}
            <Card className="lg:col-span-6">
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <NotebookPen className="h-4 w-4 text-[var(--sem-schedule-text)]" />
                المراجعة السريعة (يومية / أسبوعية / شهرية)
              </h2>
              <form onSubmit={handleSaveReview} className="mb-4 grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-period">
                    الفترة
                  </label>
                  <select
                    id="rev-period"
                    value={revPeriod}
                    onChange={(e) => setRevPeriod(e.target.value as 'daily' | 'weekly' | 'monthly')}
                    className={INPUT_CLASS}
                  >
                    <option value="daily">مراجعة يومية</option>
                    <option value="weekly">مراجعة أسبوعية</option>
                    <option value="monthly">مراجعة شهرية</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-sleep">
                    مدة النوم (دقائق، اختياري)
                  </label>
                  <input
                    id="rev-sleep"
                    type="number"
                    min={0}
                    value={revSleep}
                    onChange={(e) => setRevSleep(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-energy">
                    الطاقة (تقييم ذاتي 1–5)
                  </label>
                  <input
                    id="rev-energy"
                    type="number"
                    min={1}
                    max={5}
                    value={revEnergy}
                    onChange={(e) => setRevEnergy(Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-focus">
                    التركيز (تقييم ذاتي 1–5)
                  </label>
                  <input
                    id="rev-focus"
                    type="number"
                    min={1}
                    max={5}
                    value={revFocus}
                    onChange={(e) => setRevFocus(Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLASS} htmlFor="rev-work">
                    ما الذي تم إنجازه؟
                  </label>
                  <input
                    id="rev-work"
                    value={revWork}
                    onChange={(e) => setRevWork(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-setbacks">
                    التحديات أو العوائق
                  </label>
                  <input
                    id="rev-setbacks"
                    value={revSetbacks}
                    onChange={(e) => setRevSetbacks(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="rev-prio">
                    أولوية الغد الواحدة
                  </label>
                  <input
                    id="rev-prio"
                    value={revPriority}
                    onChange={(e) => setRevPriority(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLASS} htmlFor="rev-adj">
                    تعديل عملي مقترح
                  </label>
                  <input
                    id="rev-adj"
                    value={revAdjustments}
                    onChange={(e) => setRevAdjustments(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button type="submit" className={BTN_PRIMARY}>
                    حفظ المراجعة
                  </button>
                </div>
              </form>

              {reviews.length > 0 && (
                <ul className="space-y-2">
                  {reviews.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-start justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white p-3 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {r.date} ({r.period === 'weekly' ? 'أسبوعية' : r.period === 'monthly' ? 'شهرية' : 'يومية'})
                        </span>
                        <p className="mt-0.5 text-[var(--text-secondary)]">
                          {r.completedWork || '—'} {r.tomorrowPriority ? `· أولوية الغد: ${r.tomorrowPriority}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete('reviews', r.id)}
                        className="text-[var(--sem-danger-text)]"
                        aria-label={`حذف مراجعة ${r.date}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Personal Experiments */}
            <Card className="lg:col-span-6">
              <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <FlaskConical className="h-4 w-4 text-[var(--sem-learning-text)]" />
                التجارب الشخصية
              </h2>
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                قارن خط الأساس بالتغيير المختار بأرقام وصفية مع التحذير من صغر العينة والعوامل المتداخلة.
              </p>

              <form onSubmit={handleCreateExperiment} className="mb-4 grid gap-2 sm:grid-cols-2">
                <input
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="عنوان التجربة (مثال: المذاكرة صباحًا)"
                  className={INPUT_CLASS}
                />
                <input
                  required
                  value={expMetric}
                  onChange={(e) => setExpMetric(e.target.value)}
                  placeholder="المقياس (مثال: دقائق التركيز)"
                  className={INPUT_CLASS}
                />
                <input
                  required
                  value={expQuestion}
                  onChange={(e) => setExpQuestion(e.target.value)}
                  placeholder="السؤال"
                  className={INPUT_CLASS}
                />
                <input
                  required
                  value={expChange}
                  onChange={(e) => setExpChange(e.target.value)}
                  placeholder="التغيير المطلوب تجربته"
                  className={INPUT_CLASS}
                />
                <div className="sm:col-span-2 flex justify-end">
                  <button type="submit" className={BTN_PRIMARY}>
                    <Plus className="h-4 w-4" /> تجربة جديدة
                  </button>
                </div>
              </form>

              {experiments.length === 0 ? (
                <EmptyState
                  title="لا توجد تجارب شخصية"
                  description="جرّب سؤالاً بسيطًا مثل: هل يزيد تركيزي عند إبعاد الهاتف خارج الغرفة؟"
                />
              ) : (
                <div className="space-y-3">
                  {experiments.map((ex) => {
                    const res = expResults[ex.id]
                    const sampleState = expSampleInputs[ex.id] ?? { bucket: 'baseline', val: '' }
                    return (
                      <div
                        key={ex.id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                              {ex.title}
                            </h3>
                            <p className="text-[var(--text-muted)]">
                              {ex.question} · التغيير: {ex.change} · المقياس: {ex.metric}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDelete('experiments', ex.id)}
                            className="text-[var(--sem-danger-text)]"
                            aria-label={`حذف تجربة ${ex.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {res && (
                          <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-[var(--surface-subtle)] p-2.5 tabular-nums">
                            <div>
                              <span className="text-[var(--text-muted)]">خط الأساس: </span>
                              <strong>
                                {res.baseline.mean != null ? res.baseline.mean.toFixed(1) : '—'}
                              </strong>{' '}
                              ({res.baseline.count} قياس)
                            </div>
                            <div>
                              <span className="text-[var(--text-muted)]">المقارنة: </span>
                              <strong>
                                {res.comparison.mean != null ? res.comparison.mean.toFixed(1) : '—'}
                              </strong>{' '}
                              ({res.comparison.count} قياس)
                            </div>
                            <p className="col-span-2 text-[11px] text-[var(--sem-reminder-text)]">
                              {res.limitation} {res.nextStep}
                            </p>
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <select
                            value={sampleState.bucket}
                            onChange={(e) =>
                              setExpSampleInputs((prev) => ({
                                ...prev,
                                [ex.id]: {
                                  ...sampleState,
                                  bucket: e.target.value as 'baseline' | 'comparison',
                                },
                              }))
                            }
                            className="rounded-xl border border-[var(--border-strong)] bg-white px-2 py-1"
                          >
                            <option value="baseline">خط الأساس</option>
                            <option value="comparison">فترة المقارنة</option>
                          </select>
                          <input
                            type="number"
                            step="any"
                            placeholder="قيمة رقمية"
                            value={sampleState.val}
                            onChange={(e) =>
                              setExpSampleInputs((prev) => ({
                                ...prev,
                                [ex.id]: { ...sampleState, val: e.target.value },
                              }))
                            }
                            className="w-28 rounded-xl border border-[var(--border-strong)] bg-white px-2.5 py-1"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddSample(ex)}
                            className="rounded-xl bg-[#164a39] px-3 py-1 font-medium text-white"
                          >
                            إضافة قياس
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
