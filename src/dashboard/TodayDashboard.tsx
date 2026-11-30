import { useState, useMemo } from 'react'
import {
  Check,
  Plus,
  Play,
  Pause,
  Square,
  Calendar,
  Target,
  Bell,
  RefreshCw,
  Flame,
  Brain,
  CalendarCheck2,
  Leaf,
  Ban,
  ShieldAlert,
  Clock,
  ArrowLeft,
  BookOpen,
  SkipForward,
  CalendarArrowUp,
  Pencil,
  Sparkles,
  AlertTriangle,
} from 'lucide-react'
import { api } from '../api'
import type {
  Habit,
  HabitPeriod,
  HabitProgressSummary,
  PageKey,
  ProgressResponse,
  QuranRecord,
  Reminder,
  Task,
  TimeEntry,
} from './types'
import {
  addMinutesToClock,
  computeTaskVisualState,
  daysBetween,
  formatArabicTime,
  formatDurationAr,
  formatEpochTime,
  formatQuranLabel,
  formatTimerClock,
  getNowMinutesInZone,
  habitUnitLabel,
  isUnwantedHabit,
  shiftDate,
} from './utils'

interface TodayDashboardProps {
  date: string
  today: string
  timezone: string
  loading: boolean
  error: string | null
  tasks: Task[]
  reminders: Reminder[]
  habits: Habit[]
  progress: ProgressResponse | null
  timeEntries: TimeEntry[]
  timer: TimeEntry | null
  timerSeconds: number
  onReload: () => Promise<void>
  onOpenQuickAdd: (tab: 'task' | 'habit' | 'reminder') => void
  onOpenResist: () => void
  onOpenTemplates: () => void
  onNavigate: (page: PageKey) => void
  onTimerAction: (action: 'pause' | 'resume' | 'stop') => void
  onStartTimer: (payload: {
    title: string
    category?: string
    taskId?: string | null
    habitId?: string | null
    goalId?: string | null
  }) => Promise<void>
  onSnoozeReminder: (r: Reminder, minutes: number) => Promise<void>
  onDismissReminder: (r: Reminder) => Promise<void>
  onToast: (msg: string, isError?: boolean) => void
}

function CircularProgressRing({ percent }: { percent: number | null }) {
  const radius = 29
  const circumference = 2 * Math.PI * radius
  const safePercent = percent === null ? 0 : Math.max(0, Math.min(100, percent))
  const offset = circumference - (safePercent / 100) * circumference

  return (
    <div className="relative w-[72px] h-[72px] shrink-0 flex items-center justify-center">
      <svg className="w-[72px] h-[72px] -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="#d7e6db"
          strokeWidth="7"
        />
        {percent !== null && (
          <circle
            cx="36"
            cy="36"
            r={radius}
            fill="none"
            stroke="#2d7a4f"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        )}
      </svg>
      <span className="absolute text-sm font-bold text-[#172822] tabular-nums">
        {percent === null ? '—' : `${Math.round(percent)}%`}
      </span>
    </div>
  )
}

export function TodayDashboard({
  date,
  today,
  timezone,
  loading,
  error,
  tasks,
  reminders,
  habits,
  progress,
  timeEntries,
  timer,
  timerSeconds,
  onReload,
  onOpenQuickAdd,
  onOpenResist,
  onOpenTemplates,
  onNavigate,
  onTimerAction,
  onStartTimer,
  onSnoozeReminder,
  onDismissReminder,
  onToast,
}: TodayDashboardProps) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingPriorityId, setEditingPriorityId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [newPriorityTitle, setNewPriorityTitle] = useState('')
  const [addingPriority, setAddingPriority] = useState(false)
  const [valueInputHabitId, setValueInputHabitId] = useState<string | null>(null)
  const [valueDraft, setValueDraft] = useState('')
  const [dismissedStarterBanner, setDismissedStarterBanner] = useState(false)

  const isFutureDate = date > today
  const nowMinutes = getNowMinutesInZone(timezone)

  // Map habitId -> summary & selected-date period from progress
  const habitSummaryMap = useMemo(() => {
    const map = new Map<string, HabitProgressSummary>()
    for (const item of progress?.habits ?? []) {
      map.set(item.habit.id, item)
    }
    return map
  }, [progress])

  const getPeriodForDate = (habitId: string): HabitPeriod | null => {
    const summary = habitSummaryMap.get(habitId)
    if (!summary) return null
    return (
      summary.periods.find((p) => date >= p.date && date <= p.through) ??
      summary.periods.at(-1) ??
      null
    )
  }

  const activeHabits = useMemo(
    () => habits.filter((h) => h.state === 'active'),
    [habits]
  )

  const positiveHabits = useMemo(
    () => activeHabits.filter((h) => !isUnwantedHabit(h)),
    [activeHabits]
  )
  const unwantedHabits = useMemo(
    () => activeHabits.filter((h) => isUnwantedHabit(h)),
    [activeHabits]
  )

  const activeChallenges = useMemo(
    () =>
      activeHabits.filter(
        (h) => h.type === 'challenge' || (h.endDate && h.endDate >= date && h.startDate <= date)
      ),
    [activeHabits, date]
  )

  // Scheduled habits today (excluding rest days / outside start-end)
  const habitStats = useMemo(() => {
    let dueToday = 0
    let doneToday = 0
    let posDue = 0
    let posDone = 0
    let unwDue = 0
    let unwDone = 0
    let bestCurrentStreak = 0

    for (const h of activeHabits) {
      const summary = habitSummaryMap.get(h.id)
      if (summary && summary.streak > bestCurrentStreak) {
        bestCurrentStreak = summary.streak
      }
      const period = getPeriodForDate(h.id)
      const isRest = period?.status === 'rest'
      const inRange = date >= h.startDate && (!h.endDate || date <= h.endDate)
      if (!inRange || isRest) continue

      dueToday++
      const succeeded = period?.status === 'success'
      if (succeeded) doneToday++

      if (isUnwantedHabit(h)) {
        unwDue++
        if (succeeded) unwDone++
      } else {
        posDue++
        if (succeeded) posDone++
      }
    }

    return {
      dueToday,
      doneToday,
      posDue,
      posDone,
      unwDue,
      unwDone,
      percent: dueToday > 0 ? (doneToday / dueToday) * 100 : null,
      bestCurrentStreak,
    }
  }, [activeHabits, habitSummaryMap, date])

  // Tasks breakdown
  const scheduledTasks = useMemo(
    () =>
      tasks
        .filter((t) => Boolean(t.time))
        .sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')),
    [tasks]
  )
  const unscheduledTasks = useMemo(
    () => tasks.filter((t) => !t.time),
    [tasks]
  )

  const topPriorities = useMemo(
    () =>
      tasks
        .filter((t) => t.priority >= 1 && t.priority <= 3)
        .sort((a, b) => b.priority - a.priority)
        .slice(0, 3),
    [tasks]
  )

  const taskStats = useMemo(() => {
    const total = tasks.length
    const completed = tasks.filter((t) => t.status === 'complete').length
    const overdue = tasks.filter(
      (t) => computeTaskVisualState(t, date, today, nowMinutes) === 'overdue'
    ).length
    return {
      total,
      completed,
      overdue,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    }
  }, [tasks, date, today, nowMinutes])

  // Current & Next scheduled activity
  const { currentActivity, nextActivity } = useMemo(() => {
    let current: Task | null = null
    let next: Task | null = null
    for (const t of scheduledTasks) {
      const state = computeTaskVisualState(t, date, today, nowMinutes)
      if (!current && state === 'now') current = t
      if (!next && state === 'upcoming') next = t
    }
    return { currentActivity: current, nextActivity: next }
  }, [scheduledTasks, date, today, nowMinutes])

  // Total recorded minutes today (completed + active timer)
  const recordedMinutesToday = useMemo(() => {
    const base = timeEntries.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0)
    return Math.round(base)
  }, [timeEntries])

  const todaySelfFocus = useMemo(() => {
    const review = progress?.reviews?.find((r) => r.date === date && typeof r.focus === 'number')
    return review?.focus ?? null
  }, [progress, date])

  // Upcoming reminders & task deadlines
  const activeReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.status === 'active')
        .sort((a, b) => a.due - b.due),
    [reminders]
  )

  const dueDeadlines = useMemo(
    () =>
      tasks.filter(
        (t) => t.deadline && t.status === 'open' && t.deadline >= date && t.deadline <= shiftDate(date, 3)
      ),
    [tasks, date]
  )

  // Weekly progress summary (100% derived from real recorded periods)
  const weeklySummary = useMemo(() => {
    const summaries = (progress?.habits ?? []).filter((s) => s.habit.state === 'active')
    let totalRecorded = 0
    let totalSuccess = 0
    for (const s of summaries) {
      totalRecorded += s.recorded
      totalSuccess += s.counts.success ?? 0
    }
    const percent = totalRecorded > 0 ? Math.round((totalSuccess / totalRecorded) * 100) : null
    const highlights = summaries.slice(0, 4).map((s) => {
      const dueCount = s.periods.filter((p) => p.status !== 'rest' && p.status !== 'upcoming').length
      const doneCount = s.counts.success ?? 0
      return {
        id: s.habit.id,
        title: s.habit.title,
        done: doneCount,
        total: dueCount || s.periods.length,
        unwanted: isUnwantedHabit(s.habit),
        type: s.habit.type,
      }
    })
    return { percent, totalRecorded, totalSuccess, highlights }
  }, [progress])

  const quranDue = progress?.quranDue ?? []

  // Actions
  async function toggleTaskComplete(task: Task) {
    const nextStatus = task.status === 'complete' ? 'open' : 'complete'
    setBusyId(`task:${task.id}`)
    try {
      await api(`/api/tasks/${task.id}`, 'PATCH', {
        date,
        status: nextStatus,
      })
      // Sync linked habit without creating duplicates (Spec §6)
      if (task.habitId && !isFutureDate) {
        const linkedHabit = habits.find((h) => h.id === task.habitId)
        if (linkedHabit) {
          if (nextStatus === 'complete') {
            await api(`/api/domain/habits/${task.habitId}/entries/${date}`, 'PUT', {
              value: linkedHabit.mode === 'abstinence' ? 0 : linkedHabit.target || 1,
              status: 'success',
            })
          } else {
            await api(`/api/domain/habits/${task.habitId}/entries/${date}`, 'DELETE')
          }
        }
      }
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تحديث حالة المهمة', true)
    } finally {
      setBusyId(null)
    }
  }

  async function postponeTaskToTomorrow(task: Task) {
    setBusyId(`task:${task.id}`)
    try {
      await api(`/api/tasks/${task.id}`, 'PATCH', {
        date,
        newDate: shiftDate(date, 1),
        status: 'postponed',
      })
      onToast(`تم تأجيل "${task.title}" إلى الغد`)
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تأجيل المهمة', true)
    } finally {
      setBusyId(null)
    }
  }

  async function skipTask(task: Task) {
    setBusyId(`task:${task.id}`)
    try {
      await api(`/api/tasks/${task.id}`, 'PATCH', {
        date,
        status: task.status === 'skipped' ? 'open' : 'skipped',
      })
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تخطي المهمة', true)
    } finally {
      setBusyId(null)
    }
  }

  async function savePriorityTitle(task: Task) {
    const trimmed = editingTitle.trim()
    if (!trimmed || trimmed === task.title) {
      setEditingPriorityId(null)
      return
    }
    setBusyId(`task:${task.id}`)
    try {
      await api(`/api/tasks/${task.id}`, 'PATCH', { date, title: trimmed })
      setEditingPriorityId(null)
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تعديل العنوان', true)
    } finally {
      setBusyId(null)
    }
  }

  async function createTopPriority() {
    const title = newPriorityTitle.trim()
    if (!title) return
    setAddingPriority(true)
    try {
      const nextPriority = Math.max(1, 3 - topPriorities.length)
      await api('/api/tasks', 'POST', {
        title,
        date,
        priority: nextPriority,
        kind: 'task',
      })
      setNewPriorityTitle('')
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّرت إضافة الأولوية', true)
    } finally {
      setAddingPriority(false)
    }
  }

  async function toggleBooleanHabit(habit: Habit, period: HabitPeriod | null) {
    if (isFutureDate) {
      onToast('لا يمكن تسجيل عادة ليوم مستقبلي مسبقًا.', true)
      return
    }
    setBusyId(`habit:${habit.id}`)
    try {
      if (period?.status === 'success') {
        await api(`/api/domain/habits/${habit.id}/entries/${date}`, 'DELETE')
      } else {
        const value = habit.mode === 'abstinence' ? 0 : habit.target || 1
        await api(`/api/domain/habits/${habit.id}/entries/${date}`, 'PUT', {
          value,
          status: 'success',
        })
      }
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تسجيل العادة', true)
    } finally {
      setBusyId(null)
    }
  }

  async function submitHabitNumericValue(habit: Habit) {
    if (isFutureDate) return
    const num = Number(valueDraft)
    if (!Number.isFinite(num) || num < 0) {
      onToast('أدخل قيمة رقمية صحيحة (0 أو أكثر).', true)
      return
    }
    setBusyId(`habit:${habit.id}`)
    try {
      await api(`/api/domain/habits/${habit.id}/entries/${date}`, 'PUT', { value: num })
      setValueInputHabitId(null)
      setValueDraft('')
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر حفظ القيمة', true)
    } finally {
      setBusyId(null)
    }
  }

  async function logQuranRecall(record: QuranRecord, recall: number) {
    if (isFutureDate) return
    setBusyId(`quran:${record.id}`)
    try {
      await api(`/api/domain/quran/${record.id}/revisions`, 'POST', {
        date,
        recall,
      })
      onToast('تم تسجيل مراجعة القرآن وتحديث موعد المراجعة القادمة')
      await onReload()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تسجيل المراجعة', true)
    } finally {
      setBusyId(null)
    }
  }

  const isBrandNewAccount =
    !loading && !error && tasks.length === 0 && habits.length === 0 && reminders.length === 0

  const primaryChallenge = activeChallenges[0] ?? null
  const primaryChallengeDay =
    primaryChallenge && primaryChallenge.endDate
      ? {
          current: Math.max(1, daysBetween(primaryChallenge.startDate, date) + 1),
          total: Math.max(1, daysBetween(primaryChallenge.startDate, primaryChallenge.endDate) + 1),
        }
      : null

  return (
    <div className="space-y-5 pb-20 md:pb-8">
      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[#f1c3be] bg-[#fdeceb] px-4 py-3 text-sm text-[#8b2017] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void onReload()}
            className="px-3 py-1 rounded-lg bg-white border border-[#f1c3be] text-xs font-semibold hover:bg-[#fdf6f5]"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Calm New-Account Onboarding Banner (Spec §6 & §15 — no hero banner, only actionable empty-account helper) */}
      {isBrandNewAccount && !dismissedStarterBanner && (
        <section
          aria-label="إعداد البداية السريعة"
          className="etzan-card px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[#c5e0cd]"
        >
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#ebf5ee] text-[#1c4a32] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#172822]">
                مساحتك الخاصة جاهزة — ابدأ ببساطة
              </h2>
              <p className="text-xs text-[#435750] mt-0.5">
                أضف أول مهمة أو عادة بنفسك، أو اختر من قوالب البداية القابلة للتعديل بدون أي بيانات تاريخية وهمية.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenTemplates}
              className="px-3.5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] text-white text-xs font-semibold transition"
            >
              قوالب البداية
            </button>
            <button
              type="button"
              onClick={() => setDismissedStarterBanner(true)}
              className="px-3 py-2 rounded-xl border border-[#d5ddd8] text-xs font-semibold text-[#435750] hover:bg-white"
            >
              إخفاء
            </button>
          </div>
        </section>
      )}

      {/* Top 4 Summary Cards — matching ETZAN-UI-REFERENCE.png geometry with 100% real metrics */}
      <section aria-label="ملخص اليوم" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* Card 1: Habit Progress with Circular Ring */}
        <div className="etzan-card etzan-metric-green px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#435750]">تقدم العادات</p>
            <p className="text-sm font-bold text-[#172822] mt-1">
              {habitStats.dueToday > 0
                ? `${habitStats.doneToday} من ${habitStats.dueToday} عادات`
                : 'لا عادات مجدولة'}
            </p>
            <p className="text-[11px] text-[#60726b] mt-0.5">
              {habitStats.dueToday > 0 ? 'من إجمالي عادات اليوم' : 'أضف أول عادة للبدء'}
            </p>
          </div>
          <CircularProgressRing percent={habitStats.percent} />
        </div>

        {/* Card 2: Today's Tasks */}
        <div className="etzan-card etzan-metric-blue px-5 py-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#435750]">مهام اليوم</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold text-[#172822] tabular-nums" dir="ltr">
                  {taskStats.total > 0 ? `${taskStats.completed} / ${taskStats.total}` : '0'}
                </span>
                {taskStats.total === 0 && (
                  <span className="text-sm font-semibold text-[#60726b]">مهام</span>
                )}
                {taskStats.overdue > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#faefec] border border-[#e8cdc5] px-2 py-0.5 text-[10px] font-bold text-[#743427]">
                    {taskStats.overdue} متأخرة
                  </span>
                )}
              </div>
            </div>
            <span className="w-11 h-11 rounded-2xl bg-[#dcebf8] text-[#1f486b] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" aria-hidden="true" />
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#d7e5f2] overflow-hidden" aria-hidden="true">
            <div
              className="h-full rounded-full bg-[#3b71a1] transition-all duration-500"
              style={{ width: `${taskStats.percent}%` }}
            />
          </div>
        </div>

        {/* Card 3: Active Challenge OR Real Habit Streak */}
        <div className="etzan-card etzan-metric-amber px-5 py-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#435750]">
                {primaryChallengeDay ? 'التحدي الحالي' : 'أطول سلسلة نشطة'}
              </p>
              {primaryChallengeDay && primaryChallenge ? (
                <>
                  <p className="text-xl font-bold text-[#694513] tabular-nums mt-0.5">
                    اليوم {Math.min(primaryChallengeDay.current, primaryChallengeDay.total)} من{' '}
                    {primaryChallengeDay.total}
                  </p>
                  <p className="text-[11px] text-[#60726b] truncate">{primaryChallenge.title}</p>
                </>
              ) : (
                <>
                  <p className="text-2xl font-bold text-[#694513] tabular-nums mt-0.5">
                    {habitStats.bestCurrentStreak > 0
                      ? `${habitStats.bestCurrentStreak} ${habitStats.bestCurrentStreak === 1 ? 'يوم' : 'أيام'}`
                      : '—'}
                  </p>
                  <p className="text-[11px] text-[#60726b]">
                    {habitStats.bestCurrentStreak > 0 ? 'مبنية على سجلاتك الفعلية' : 'تظهر بعد أول تسجيل'}
                  </p>
                </>
              )}
            </div>
            <span className="w-11 h-11 rounded-2xl bg-[#f7e5c6] text-[#a6742e] flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5" aria-hidden="true" />
            </span>
          </div>
          {primaryChallengeDay && (
            <div className="h-2 rounded-full bg-[#eedec2] overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full bg-[#b68a4d] transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.round((primaryChallengeDay.current / primaryChallengeDay.total) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>

        {/* Card 4: Focus & Recorded Time Today (Honest — never fabricated concentration score) */}
        <div className="etzan-card etzan-metric-lavender px-5 py-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#435750]">التركيز والوقت المسجّل</p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl font-bold text-[#172822] tabular-nums">
                  {timer ? formatTimerClock(timerSeconds) : formatDurationAr(recordedMinutesToday)}
                </span>
                {todaySelfFocus !== null && (
                  <span className="text-[11px] font-semibold text-[#453366]">
                    تقييم ذاتي: {todaySelfFocus}/5
                  </span>
                )}
              </div>
            </div>
            <span className="w-11 h-11 rounded-2xl bg-[#e6def5] text-[#453366] flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" aria-hidden="true" />
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            {timer ? (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => onTimerAction(timer.status === 'running' ? 'pause' : 'resume')}
                  className="px-2.5 py-1 rounded-lg bg-[#735ba0] hover:bg-[#5e4887] text-white font-semibold flex items-center gap-1"
                >
                  {timer.status === 'running' ? (
                    <>
                      <Pause className="w-3 h-3" aria-hidden="true" /> إيقاف مؤقت
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" aria-hidden="true" /> استئناف
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onTimerAction('stop')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#d7cbeb] text-[#453366] hover:bg-[#f2eef9] font-semibold flex items-center gap-1"
                >
                  <Square className="w-3 h-3" aria-hidden="true" /> حفظ
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void onStartTimer({
                    title: currentActivity?.title ?? topPriorities[0]?.title ?? 'جلسة تركيز',
                    category: 'تركيز',
                    taskId: currentActivity?.id ?? topPriorities[0]?.id ?? null,
                  })
                }
                className="w-full py-1.5 px-3 rounded-xl bg-[#735ba0] hover:bg-[#5f4989] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>بدء جلسة تركيز الآن</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main 3-Column Bento Grid matching ETZAN-UI-REFERENCE.png (RTL: Right=Habits, Center=Priorities+Reminders, Left=Schedule) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* COLUMN 1 (Right in RTL): Today's Habits + Help Me Resist */}
        <section
          aria-label="عادات اليوم"
          className="etzan-card p-4 sm:p-5 xl:col-span-4 flex flex-col gap-4 min-w-0"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-[#2d7a4f]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#172822]">عادات اليوم</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenResist}
                className="px-2.5 py-1.5 rounded-xl bg-[#faefec] hover:bg-[#f5e1db] border border-[#e8cdc5] text-[#743427] text-xs font-semibold flex items-center gap-1 transition"
              >
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ساعدني أقاوم</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('habit')}
                aria-label="إضافة عادة جديدة"
                title="إضافة عادة"
                className="w-8 h-8 rounded-xl bg-[#ebf5ee] hover:bg-[#d8ecde] text-[#1c4a32] flex items-center justify-center transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-11 rounded-xl bg-[#e7efe9]" />
              ))}
            </div>
          ) : activeHabits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c5e0cd] bg-[#f4f9f5] p-5 text-center space-y-2.5">
              <p className="text-sm font-semibold text-[#172822]">لم تضف عادات بعد</p>
              <p className="text-xs text-[#60726b]">
                ابدأ بعادتين أو ثلاث فقط لتحافظ على البساطة والاستمرارية.
              </p>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('habit')}
                className="px-4 py-2 rounded-xl bg-[#2d7a4f] hover:bg-[#23633f] text-white text-xs font-semibold"
              >
                + إضافة أول عادة
              </button>
            </div>
          ) : (
            <>
              {/* Positive Habits Group */}
              <div className="rounded-2xl bg-[#f3f9f5] border border-[#d6e8dc] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#1c4a32]">
                    <Leaf className="w-4 h-4 text-[#2d7a4f]" aria-hidden="true" />
                    <span>عادات أبنيها</span>
                  </div>
                  <span className="rounded-full bg-[#dceee1] px-2.5 py-0.5 text-xs font-bold text-[#1c4a32] tabular-nums" dir="ltr">
                    {habitStats.posDone} / {habitStats.posDue}
                  </span>
                </div>

                {positiveHabits.length === 0 ? (
                  <p className="text-xs text-[#60726b] py-1">لا توجد عادات إيجابية نشطة.</p>
                ) : (
                  <ul className="space-y-2">
                    {positiveHabits.map((h) => {
                      const period = getPeriodForDate(h.id)
                      const status = period?.status ?? (isFutureDate ? 'upcoming' : 'missing')
                      const isDone = status === 'success'
                      const isRest = status === 'rest'
                      const isNumeric = h.mode !== 'boolean'
                      const recordedVal = period?.entry?.value
                      const isEditingValue = valueInputHabitId === h.id

                      return (
                        <li
                          key={h.id}
                          className={`rounded-xl border px-3 py-2.5 transition ${
                            isDone
                              ? 'bg-[#e3f3e8] border-[#b7dcc3]'
                              : 'bg-white/90 border-[#dfebe2]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-[#172822] truncate">
                                  {h.title}
                                </span>
                                {h.type === 'challenge' && h.endDate && (
                                  <span className="rounded-full bg-[#faf3e6] border border-[#e7d4b0] px-2 py-0.5 text-[10px] font-bold text-[#694513] shrink-0">
                                    تحدٍ
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-[#60726b] mt-0.5">
                                {isNumeric && (
                                  <span className="tabular-nums">
                                    {recordedVal !== undefined ? `${recordedVal} / ` : 'الهدف: '}
                                    {h.target} {habitUnitLabel(h)}
                                  </span>
                                )}
                                {isRest && (
                                  <span className="text-[#424b50] font-semibold">يوم راحة مجدول</span>
                                )}
                                {status === 'partial' && (
                                  <span className="text-[#694513] font-semibold">إنجاز جزئي</span>
                                )}
                                {status === 'upcoming' && (
                                  <span className="text-[#424b50]">يوم مستقبلي</span>
                                )}
                              </div>
                            </div>

                            {!isRest && !isFutureDate && (
                              isNumeric ? (
                                <button
                                  type="button"
                                  disabled={busyId === `habit:${h.id}`}
                                  onClick={() => {
                                    if (isEditingValue) {
                                      setValueInputHabitId(null)
                                    } else {
                                      setValueInputHabitId(h.id)
                                      setValueDraft(
                                        recordedVal !== undefined ? String(recordedVal) : String(h.target)
                                      )
                                    }
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
                                    isDone
                                      ? 'bg-[#2d7a4f] text-white'
                                      : 'bg-[#ebf5ee] text-[#1c4a32] hover:bg-[#d8ecde]'
                                  }`}
                                >
                                  {isDone ? 'مكتمل ✓' : 'تسجيل'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isDone}
                                  aria-label={`تسجيل عادة ${h.title}`}
                                  disabled={busyId === `habit:${h.id}`}
                                  onClick={() => void toggleBooleanHabit(h, period)}
                                  className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                                    isDone
                                      ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                                      : 'bg-white border-[#9cb5a5] hover:border-[#2d7a4f]'
                                  }`}
                                >
                                  {isDone && <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />}
                                </button>
                              )
                            )}
                          </div>

                          {isEditingValue && (
                            <div className="mt-2.5 pt-2.5 border-t border-[#d6e8dc] flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                value={valueDraft}
                                onChange={(e) => setValueDraft(e.target.value)}
                                aria-label={`قيمة ${h.title}`}
                                className="w-24 rounded-lg border border-[#174b3b]/20 bg-white px-2.5 py-1 text-xs text-[#172822] tabular-nums"
                              />
                              <span className="text-xs text-[#60726b]">{habitUnitLabel(h)}</span>
                              <button
                                type="button"
                                onClick={() => void submitHabitNumericValue(h)}
                                className="mr-auto px-3 py-1 rounded-lg bg-[#2d7a4f] text-white text-xs font-semibold"
                              >
                                حفظ
                              </button>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {/* Unwanted Habits Group (Terracotta accent; avoidance success = green success!) */}
              <div className="rounded-2xl bg-[#fbf2ef] border border-[#edd5cd] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#743427]">
                    <Ban className="w-4 h-4 text-[#b87565]" aria-hidden="true" />
                    <span>عادات أتجنبها</span>
                  </div>
                  <span className="rounded-full bg-[#f4ddd5] px-2.5 py-0.5 text-xs font-bold text-[#743427] tabular-nums" dir="ltr">
                    {habitStats.unwDone} / {habitStats.unwDue}
                  </span>
                </div>

                {unwantedHabits.length === 0 ? (
                  <p className="text-xs text-[#60726b] py-1">
                    لا توجد سلوكيات مسجّلة للتقليل أو الامتناع حاليًا.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {unwantedHabits.map((h) => {
                      const period = getPeriodForDate(h.id)
                      const status = period?.status ?? (isFutureDate ? 'upcoming' : 'missing')
                      const isSuccess = status === 'success'
                      const isFailed = status === 'failed'
                      const isRest = status === 'rest'
                      const isNumeric = h.mode !== 'boolean' && h.mode !== 'abstinence'
                      const recordedVal = period?.entry?.value
                      const isEditingValue = valueInputHabitId === h.id

                      return (
                        <li
                          key={h.id}
                          className={`rounded-xl border px-3 py-2.5 transition ${
                            isSuccess
                              ? 'bg-[#ebf5ee] border-[#c5e0cd]'
                              : 'bg-white/90 border-[#eed9d2]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#172822] truncate">
                                {h.title}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] mt-0.5">
                                {isSuccess ? (
                                  <span className="text-[#1c4a32] font-semibold">
                                    تم الالتزام بنجاح
                                  </span>
                                ) : isFailed ? (
                                  <span className="text-[#743427] font-semibold">
                                    تجاوز الحد — يمكنك المتابعة غدًا بدون خسارة تاريخك
                                  </span>
                                ) : isFutureDate ? (
                                  <span className="text-[#60726b]">يوم مستقبلي</span>
                                ) : (
                                  <span className="text-[#60726b]">
                                    {isNumeric
                                      ? `الحد الأقصى: ${h.target} ${habitUnitLabel(h)}`
                                      : 'لم يُسجّل بعد اليوم'}
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isRest && !isFutureDate && (
                              isNumeric ? (
                                <button
                                  type="button"
                                  disabled={busyId === `habit:${h.id}`}
                                  onClick={() => {
                                    if (isEditingValue) {
                                      setValueInputHabitId(null)
                                    } else {
                                      setValueInputHabitId(h.id)
                                      setValueDraft(
                                        recordedVal !== undefined ? String(recordedVal) : '0'
                                      )
                                    }
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition ${
                                    isSuccess
                                      ? 'bg-[#2d7a4f] text-white'
                                      : 'bg-[#faefec] text-[#743427] border border-[#e8cdc5] hover:bg-[#f4dfd8]'
                                  }`}
                                >
                                  {isSuccess ? 'ملتزم ✓' : 'تسجيل'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isSuccess}
                                  aria-label={`تأكيد الالتزام بتجنب ${h.title}`}
                                  disabled={busyId === `habit:${h.id}`}
                                  onClick={() => void toggleBooleanHabit(h, period)}
                                  className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                                    isSuccess
                                      ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                                      : 'bg-white border-[#cfa296] hover:border-[#2d7a4f]'
                                  }`}
                                >
                                  {isSuccess && <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />}
                                </button>
                              )
                            )}
                          </div>

                          {isEditingValue && (
                            <div className="mt-2.5 pt-2.5 border-t border-[#edd5cd] flex items-center gap-2">
                              <input
                                type="number"
                                min={0}
                                value={valueDraft}
                                onChange={(e) => setValueDraft(e.target.value)}
                                aria-label={`الكمية المسجلة لـ ${h.title}`}
                                className="w-24 rounded-lg border border-[#b87565]/40 bg-white px-2.5 py-1 text-xs text-[#172822] tabular-nums"
                              />
                              <span className="text-xs text-[#60726b]">{habitUnitLabel(h)}</span>
                              <button
                                type="button"
                                onClick={() => void submitHabitNumericValue(h)}
                                className="mr-auto px-3 py-1 rounded-lg bg-[#17513e] text-white text-xs font-semibold"
                              >
                                حفظ
                              </button>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>

        {/* COLUMN 2 (Middle): Top 3 Priorities + Upcoming Reminders + Quran Due Reviews */}
        <div className="xl:col-span-4 flex flex-col gap-4 min-w-0">
          {/* Top 3 Priorities Card */}
          <section aria-label="أهم مهام اليوم" className="etzan-card p-4 sm:p-5 space-y-3.5 min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-[#2d7a4f]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#172822]">أهم مهام اليوم</h2>
              </div>
              <span className="text-xs font-semibold text-[#60726b] tabular-nums" dir="ltr">
                {topPriorities.filter((t) => t.status === 'complete').length} / {topPriorities.length}
              </span>
            </div>

            {topPriorities.length > 0 && (
              <ul className="space-y-2">
                {topPriorities.map((task) => {
                  const done = task.status === 'complete'
                  const isEditing = editingPriorityId === task.id
                  return (
                    <li
                      key={task.id}
                      className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2.5 transition ${
                        done
                          ? 'bg-[#ebf5ee] border-[#c5e0cd]'
                          : 'bg-[#f4f7f9] border-[#dce6ef]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={done}
                          aria-label={`إكمال الأولوية: ${task.title}`}
                          disabled={busyId === `task:${task.id}`}
                          onClick={() => void toggleTaskComplete(task)}
                          className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition ${
                            done
                              ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                              : 'bg-white border-[#8fa4b5] hover:border-[#2d7a4f]'
                          }`}
                        >
                          {done && <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />}
                        </button>

                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              void savePriorityTitle(task)
                            }}
                            className="flex-1 flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              onBlur={() => void savePriorityTitle(task)}
                              className="w-full rounded-lg border border-[#3b71a1] bg-white px-2.5 py-1 text-sm text-[#172822]"
                            />
                          </form>
                        ) : (
                          <span
                            className={`text-sm font-semibold truncate ${
                              done ? 'line-through text-[#526c5e]' : 'text-[#172822]'
                            }`}
                          >
                            {task.title}
                          </span>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPriorityId(task.id)
                              setEditingTitle(task.title)
                            }}
                            aria-label={`تعديل عنوان ${task.title}`}
                            className="p-1.5 rounded-lg text-[#60726b] hover:bg-white hover:text-[#172822]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {!done && !timer && (
                            <button
                              type="button"
                              onClick={() =>
                                void onStartTimer({
                                  title: task.title,
                                  category: 'أولوية',
                                  taskId: task.id,
                                  habitId: task.habitId,
                                })
                              }
                              aria-label={`بدء مؤقت لـ ${task.title}`}
                              className="p-1.5 rounded-lg text-[#453366] hover:bg-[#e6def5]"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {topPriorities.length < 3 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void createTopPriority()
                }}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={newPriorityTitle}
                  onChange={(e) => setNewPriorityTitle(e.target.value)}
                  placeholder={`أضف أولوية مهمة اليوم (${topPriorities.length}/3)...`}
                  aria-label="إضافة أولوية جديدة لليوم"
                  className="flex-1 min-w-0 w-full rounded-xl border border-[#174b3b]/15 bg-white px-3 py-2 text-xs text-[#172822] placeholder:text-[#7c8e86]"
                />
                <button
                  type="submit"
                  disabled={addingPriority || !newPriorityTitle.trim()}
                  className="px-3 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                >
                  إضافة
                </button>
              </form>
            )}
          </section>

          {/* Upcoming Reminders & Deadlines Card */}
          <section aria-label="تذكيرات قريبة" className="etzan-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#a6742e]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#172822]">تذكيرات قريبة</h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('reminder')}
                aria-label="إضافة تذكير جديد"
                className="w-8 h-8 rounded-xl bg-[#faf3e6] hover:bg-[#f2e2c4] text-[#694513] flex items-center justify-center transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {activeReminders.length === 0 && dueDeadlines.length === 0 ? (
              <p className="text-xs text-[#60726b] py-3 text-center rounded-xl bg-[#f6f8f6]">
                لا توجد تذكيرات أو مواعيد نهائية قريبة الآن.
              </p>
            ) : (
              <ul className="space-y-2">
                {activeReminders.slice(0, 4).map((rem) => {
                  const overdue = rem.due < Date.now()
                  return (
                    <li
                      key={rem.id}
                      className={`rounded-2xl border p-3 transition ${
                        overdue
                          ? 'bg-[#faefec] border-[#e8cdc5]'
                          : 'bg-[#f4f7fb] border-[#d6e3f0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#172822] truncate">
                          {rem.title}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${
                            overdue
                              ? 'bg-[#f4d7d0] text-[#743427]'
                              : 'bg-[#e3eef9] text-[#1f486b]'
                          }`}
                        >
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatEpochTime(rem.due, timezone)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => void onSnoozeReminder(rem, 15)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[#d5ddd8] text-[11px] font-semibold text-[#435750] hover:bg-[#f0f3f1]"
                        >
                          غفوة 15 د
                        </button>
                        <button
                          type="button"
                          onClick={() => void onSnoozeReminder(rem, 60)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[#d5ddd8] text-[11px] font-semibold text-[#435750] hover:bg-[#f0f3f1]"
                        >
                          غفوة ساعة
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDismissReminder(rem)}
                          className="mr-auto text-[11px] font-semibold text-[#60726b] hover:text-[#743427]"
                        >
                          تجاهل
                        </button>
                      </div>
                    </li>
                  )
                })}

                {dueDeadlines.slice(0, 2).map((task) => (
                  <li
                    key={`dl:${task.id}`}
                    className="rounded-2xl border border-[#e7d4b0] bg-[#faf3e6]/80 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-semibold text-[#172822] truncate">
                      موعد نهائي: {task.title}
                    </span>
                    <span className="text-[11px] font-bold text-[#694513] tabular-nums shrink-0">
                      {task.deadline}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Compact Quran Due Reviews Card (Spec §11: quick access to due reviews on Today) */}
          {quranDue.length > 0 && (
            <section aria-label="مراجعات القرآن المستحقة" className="etzan-card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#2d7a4f]" aria-hidden="true" />
                  <h2 className="text-base font-bold text-[#172822]">مراجعات القرآن المستحقة</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('goals')}
                  className="text-xs font-semibold text-[#2d7a4f] hover:underline"
                >
                  كل المراجعات
                </button>
              </div>
              <ul className="space-y-2">
                {quranDue.slice(0, 3).map((item) => (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-[#c5e0cd] bg-[#ebf5ee]/75 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#172822]">{formatQuranLabel(item)}</span>
                      <span className="text-[#1c4a32] tabular-nums">{item.dueDate}</span>
                    </div>
                    {!isFutureDate && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-[#435750]">جودة التذكر:</span>
                        {[
                          { val: 1, label: 'صعب' },
                          { val: 2, label: 'جيد' },
                          { val: 3, label: 'متقن' },
                        ].map((q) => (
                          <button
                            key={q.val}
                            type="button"
                            disabled={busyId === `quran:${item.id}`}
                            onClick={() => void logQuranRecall(item, q.val)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#c5e0cd] text-[11px] font-semibold text-[#1c4a32] hover:bg-[#dceee1]"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* COLUMN 3 (Left in RTL): Today's Chronological Schedule Timeline */}
        <section
          aria-label="جدول اليوم"
          className="etzan-card p-4 sm:p-5 xl:col-span-4 flex flex-col gap-4 min-w-0 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#3b71a1]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#172822]">جدول اليوم</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="text-xs font-semibold text-[#1f486b] hover:underline px-2 py-1"
              >
                عرض الأسبوع
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('task')}
                aria-label="إضافة نشاط للجدول"
                className="w-8 h-8 rounded-xl bg-[#edf4fa] hover:bg-[#d8e8f6] text-[#1f486b] flex items-center justify-center transition"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Current / Next activity compact strip */}
          {(currentActivity || nextActivity) && (
            <div className="rounded-2xl bg-[#edf4fa] border border-[#c5daec] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-bold text-[#1f486b]">
                  {currentActivity ? 'النشاط الحالي: ' : 'النشاط القادم: '}
                </span>
                <span className="font-semibold text-[#172822] truncate">
                  {(currentActivity ?? nextActivity)?.title}
                </span>
              </div>
              <span className="text-[#1f486b] font-bold tabular-nums shrink-0">
                {formatArabicTime((currentActivity ?? nextActivity)?.time)}
              </span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-14 rounded-2xl bg-[#e7efe9]" />
              ))}
            </div>
          ) : scheduledTasks.length === 0 && unscheduledTasks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c5daec] bg-[#f4f8fc] p-6 text-center space-y-2.5">
              <p className="text-sm font-semibold text-[#172822]">جدول هذا اليوم فارغ</p>
              <p className="text-xs text-[#60726b]">
                أضف التزاماتك الثابتة أو كتل التركيز المرنة — لا داعي لملء كل دقيقة.
              </p>
              <button
                type="button"
                onClick={() => onOpenQuickAdd('task')}
                className="px-4 py-2 rounded-xl bg-[#3b71a1] hover:bg-[#2d5c86] text-white text-xs font-semibold"
              >
                + إضافة نشاط للجدول
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {scheduledTasks.length > 0 && (
                <ol className="relative space-y-2.5">
                  {scheduledTasks.map((task, idx) => {
                    const state = computeTaskVisualState(task, date, today, nowMinutes)
                    const isDone = state === 'complete'
                    const isNow = state === 'now'
                    const isOverdue = state === 'overdue'
                    const isMuted = state === 'skipped' || state === 'postponed'
                    const endClock = task.time ? addMinutesToClock(task.time, task.duration) : ''

                    return (
                      <li key={task.id} className="relative flex items-stretch gap-2 sm:gap-3 min-w-0">
                        {/* Timeline time + vertical connector + dot */}
                        <div className="w-[56px] sm:w-[66px] shrink-0 flex flex-col items-end pt-2.5 relative">
                          <span className="text-[11px] sm:text-xs font-bold text-[#172822] tabular-nums leading-none">
                            {formatArabicTime(task.time)}
                          </span>
                          <span className="text-[10px] text-[#60726b] mt-1 tabular-nums">
                            {formatDurationAr(task.duration)}
                          </span>
                        </div>

                        <div className="relative flex flex-col items-center pt-3 shrink-0">
                          <span
                            className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center z-10 ${
                              isDone
                                ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                                : isNow
                                  ? 'bg-[#3b71a1] border-[#3b71a1] ring-4 ring-[#3b71a1]/20'
                                  : isOverdue
                                    ? 'bg-[#b87565] border-[#b87565]'
                                    : 'bg-white border-[#9fb0a8]'
                            }`}
                            aria-hidden="true"
                          >
                            {isDone && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                          </span>
                          {idx < scheduledTasks.length - 1 && (
                            <span
                              className="w-[1.5px] flex-1 bg-[#cfdcd3] mt-1"
                              aria-hidden="true"
                            />
                          )}
                        </div>

                        {/* Activity card */}
                        <div
                          className={`flex-1 min-w-0 rounded-2xl border px-3 sm:px-3.5 py-2.5 transition ${
                            isNow
                              ? 'bg-[#edf5fc] border-[#3b71a1] ring-2 ring-[#3b71a1]/15'
                              : isDone
                                ? 'bg-[#ebf5ee] border-[#c5e0cd]'
                                : isOverdue
                                  ? 'bg-[#faefec] border-[#e8cdc5]'
                                  : isMuted
                                    ? 'bg-[#f0f3f1] border-[#d5ddd8] opacity-75'
                                    : 'bg-[#f5f8fa] border-[#dce6ef]'
                          }`}
                        >
                          <div className="flex flex-col gap-2 min-w-0">
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-semibold leading-snug ${
                                    isDone ? 'line-through text-[#4d695a]' : 'text-[#172822]'
                                  }`}
                                >
                                  {task.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px]">
                                  {task.time && (
                                    <span className="text-[#60726b] tabular-nums whitespace-nowrap">
                                      {formatArabicTime(task.time)} – {formatArabicTime(endClock)}
                                    </span>
                                  )}
                                  {task.kind === 'fixed' && (
                                    <span className="rounded-md bg-white/80 border border-[#d5ddd8] px-1.5 py-0.5 text-[#424b50] font-semibold">
                                      ثابت
                                    </span>
                                  )}
                                  {task.allowDowntime && (
                                    <span className="rounded-md bg-[#f2eef9] border border-[#d7cbeb] px-1.5 py-0.5 text-[#453366] font-semibold">
                                      يسمح بالمذاكرة
                                    </span>
                                  )}
                                  {isNow && (
                                    <span className="rounded-md bg-[#3b71a1] text-white px-1.5 py-0.5 font-bold">
                                      الآن
                                    </span>
                                  )}
                                  {isOverdue && (
                                    <span className="rounded-md bg-[#b87565] text-white px-1.5 py-0.5 font-bold">
                                      متأخرة
                                    </span>
                                  )}
                                  {state === 'postponed' && (
                                    <span className="rounded-md bg-[#e2e7e4] text-[#424b50] px-1.5 py-0.5 font-semibold">
                                      مؤجلة
                                    </span>
                                  )}
                                  {state === 'skipped' && (
                                    <span className="rounded-md bg-[#e2e7e4] text-[#424b50] px-1.5 py-0.5 font-semibold">
                                      متخطاة
                                    </span>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={busyId === `task:${task.id}`}
                                onClick={() => void toggleTaskComplete(task)}
                                aria-label={isDone ? `إلغاء إكمال ${task.title}` : `إكمال ${task.title}`}
                                title={isDone ? 'إعادة فتح' : 'إكمال'}
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition ${
                                  isDone
                                    ? 'bg-[#2d7a4f] text-white'
                                    : 'bg-white border border-[#c8d8e6] text-[#1c4a32] hover:bg-[#ebf5ee]'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {!isDone && (
                              <div className="flex items-center gap-1.5 pt-1.5 border-t border-black/5 flex-wrap">
                                {!timer && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onStartTimer({
                                        title: task.title,
                                        category: task.kind === 'fixed' ? 'عمل' : 'تركيز',
                                        taskId: task.id,
                                        habitId: task.habitId,
                                      })
                                    }
                                    aria-label={`بدء مؤقت لـ ${task.title}`}
                                    className="px-2 py-1 rounded-lg bg-white border border-[#d7cbeb] text-[#453366] hover:bg-[#f2eef9] text-[11px] font-semibold inline-flex items-center gap-1 transition"
                                  >
                                    <Play className="w-3 h-3" aria-hidden="true" />
                                    <span>تركيز</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId === `task:${task.id}`}
                                  onClick={() => void postponeTaskToTomorrow(task)}
                                  aria-label={`تأجيل ${task.title} إلى الغد`}
                                  className="px-2 py-1 rounded-lg bg-white border border-[#d5ddd8] text-[#435750] hover:bg-[#f0f3f1] text-[11px] font-semibold inline-flex items-center gap-1 transition"
                                >
                                  <CalendarArrowUp className="w-3 h-3" aria-hidden="true" />
                                  <span>للغد</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === `task:${task.id}`}
                                  onClick={() => void skipTask(task)}
                                  aria-label={`تخطي ${task.title}`}
                                  className="px-2 py-1 rounded-lg bg-white border border-[#d5ddd8] text-[#60726b] hover:bg-[#f0f3f1] text-[11px] font-semibold inline-flex items-center gap-1 transition"
                                >
                                  <SkipForward className="w-3 h-3" aria-hidden="true" />
                                  <span>تخطي</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}

              {/* Flexible unscheduled tasks for today */}
              {unscheduledTasks.length > 0 && (
                <div className="pt-3 border-t border-[#174b3b]/10 space-y-2">
                  <h3 className="text-xs font-bold text-[#435750]">
                    مهام مرنة بدون وقت محدد ({unscheduledTasks.length})
                  </h3>
                  <ul className="space-y-1.5">
                    {unscheduledTasks.map((task) => {
                      const done = task.status === 'complete'
                      return (
                        <li
                          key={task.id}
                          className="rounded-xl bg-[#f5f8f6] border border-[#dce6df] px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={done}
                              aria-label={`إكمال ${task.title}`}
                              onClick={() => void toggleTaskComplete(task)}
                              className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                                  : 'bg-white border-[#9cb5a5]'
                              }`}
                            >
                              {done && <Check className="w-3 h-3" strokeWidth={3} />}
                            </button>
                            <span
                              className={`text-xs font-semibold truncate ${
                                done ? 'line-through text-[#60726b]' : 'text-[#172822]'
                              }`}
                            >
                              {task.title}
                            </span>
                          </div>
                          {!done && (
                            <button
                              type="button"
                              onClick={() => void postponeTaskToTomorrow(task)}
                              className="text-[11px] font-semibold text-[#60726b] hover:text-[#1f486b] shrink-0"
                            >
                              للغد
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Full-Width Weekly Progress Strip matching ETZAN-UI-REFERENCE.png */}
      <section
        aria-label="تقدم هذا الأسبوع"
        className="etzan-card px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
      >
        <div className="lg:w-[32%] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#172822]">تقدم هذا الأسبوع</h2>
              <p className="text-xs text-[#60726b]">
                {weeklySummary.totalRecorded > 0
                  ? `${weeklySummary.totalSuccess} إنجاز من ${weeklySummary.totalRecorded} سجل مُقاس`
                  : 'لا توجد سجلات أسبوعية مُقاسة بعد'}
              </p>
            </div>
            <span className="text-2xl font-bold text-[#1c4a32] tabular-nums">
              {weeklySummary.percent === null ? '—' : `${weeklySummary.percent}%`}
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#dce7df] overflow-hidden" aria-hidden="true">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#2d7a4f] to-[#549f68] transition-all duration-500"
              style={{ width: `${weeklySummary.percent ?? 0}%` }}
            />
          </div>
        </div>

        <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {weeklySummary.highlights.length === 0 ? (
            <div className="col-span-full flex items-center justify-between rounded-2xl bg-[#f4f8f5] px-4 py-3 text-xs text-[#60726b]">
              <span>ستظهر هنا مؤشرات أهم عاداتك الأسبوعية بمجرد إضافتها وتسجيلها.</span>
              <button
                type="button"
                onClick={() => onNavigate('progress')}
                className="font-semibold text-[#1c4a32] hover:underline flex items-center gap-1 shrink-0"
              >
                <span>تطوري</span>
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            weeklySummary.highlights.map((item, idx) => {
              const accents = [
                { bg: '#faefec', bar: '#b87565', text: '#743427' },
                { bg: '#ebf5ee', bar: '#2d7a4f', text: '#1c4a32' },
                { bg: '#f2eef9', bar: '#8975a9', text: '#453366' },
                { bg: '#edf4fa', bar: '#3b71a1', text: '#1f486b' },
              ]
              const style = item.unwanted ? accents[0] : accents[(idx + 1) % accents.length]
              const pct = item.total > 0 ? Math.min(100, Math.round((item.done / item.total) * 100)) : 0
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#174b3b]/8 px-3.5 py-2.5 flex flex-col justify-between gap-2"
                  style={{ backgroundColor: style.bg }}
                >
                  <div className="text-xs font-bold truncate" style={{ color: style.text }}>
                    {item.title}
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold text-[#172822] tabular-nums">
                    <span dir="ltr">
                      {item.done} / {item.total}
                    </span>
                    <span className="text-[11px] font-medium text-[#60726b]">{pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/80 overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: style.bar }}
                    />
                  </div>
                </div>
              )
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('progress')}
          className="hidden xl:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#ebf5ee] hover:bg-[#dceee1] text-xs font-bold text-[#1c4a32] shrink-0 transition"
        >
          <span>التفاصيل</span>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </section>
    </div>
  )
}
