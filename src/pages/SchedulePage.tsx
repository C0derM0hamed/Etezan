import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FastForward,
  Pause,
  Play,
  Plus,
  SkipForward,
  Sparkles,
  Square,
  Timer,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import type {
  AuthUser,
  GoalRecord,
  Habit,
  Task,
  TimeEntry,
  TimeResponse,
} from '../dashboard/types'
import {
  addMinutesToClock,
  computeTaskVisualState,
  formatArabicDate,
  formatArabicTime,
  formatDurationAr,
  formatTimerClock,
  getLocalToday,
  getNowMinutesInZone,
  shiftDate,
} from '../dashboard/utils'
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
  epochMsToLocalParts,
  formatShortArabicDate,
  getErrorMessage,
  getWeekDates,
  localDateClockToEpochMs,
} from './shared'

type DailyMode = 'minimum-effort' | 'balanced' | 'high-energy'

interface ModeTemplateTask {
  title: string
  time: string | null
  duration: number
  kind: 'task' | 'fixed' | 'flex'
  priority: number
  allowDowntime?: boolean
}

const DAILY_MODE_PLANS: Record<
  DailyMode,
  { label: string; description: string; blocks: ModeTemplateTask[] }
> = {
  'minimum-effort': {
    label: 'مجهود خفيف',
    description: 'يركّز على الأساسيات فقط ويترك مساحة واسعة للراحة عند التعب.',
    blocks: [
      { title: 'أولوية اليوم الأساسية', time: '09:00', duration: 30, kind: 'flex', priority: 1 },
      { title: 'مراجعة مسائية سريعة', time: '21:00', duration: 15, kind: 'flex', priority: 0 },
    ],
  },
  balanced: {
    label: 'متوازن',
    description: 'دوام أو التزام ثابت مع فترات راحة، وجلسة تعلم ونشاط بدني.',
    blocks: [
      { title: 'العمل / الالتزام الثابت', time: '08:00', duration: 360, kind: 'fixed', priority: 0, allowDowntime: true },
      { title: 'جلسة تعلم أو برمجة', time: '16:30', duration: 60, kind: 'flex', priority: 1 },
      { title: 'نشاط بدني / جيم', time: '18:30', duration: 60, kind: 'flex', priority: 2 },
    ],
  },
  'high-energy': {
    label: 'طاقة عالية',
    description: 'كتلتان للتعلم العميق مع حفظ فواصل للراحة والأسرة.',
    blocks: [
      { title: 'ورد ومراجعة صباحية', time: '06:00', duration: 30, kind: 'flex', priority: 1 },
      { title: 'جلسة تركيز عميق', time: '16:00', duration: 90, kind: 'flex', priority: 2 },
      { title: 'تطوير مهني / مشاريع', time: '19:30', duration: 60, kind: 'flex', priority: 3 },
    ],
  },
}

const FOCUS_PRESETS = [
  { label: 'بومودورو 25 د', minutes: 25, category: 'تعلم' },
  { label: 'جلسة عميقة 50 د', minutes: 50, category: 'برمجة' },
  { label: 'مراجعة قصيرة 15 د', minutes: 15, category: 'قرآن' },
  { label: 'مؤقت حر', minutes: 0, category: 'عام' },
]

const KIND_LABELS: Record<Task['kind'], string> = {
  fixed: 'موعد ثابت',
  flex: 'كتلة مرنة',
  task: 'مهمة',
}

const STATUS_LABELS: Record<Task['status'], string> = {
  open: 'قيد الانتظار',
  complete: 'مكتمل',
  skipped: 'تم التخطي',
  postponed: 'مؤجل',
}

export default function SchedulePage({ date }: { date: string }) {
  const [selectedDate, setSelectedDate] = useState(date)
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day')
  const [timezone, setTimezone] = useState('Africa/Cairo')
  const [tasks, setTasks] = useState<Task[]>([])
  const [weekTasks, setWeekTasks] = useState<Record<string, Task[]>>({})
  const [timeData, setTimeData] = useState<TimeResponse>({ entries: [], timer: null, dayMinutes: 1440 })
  const [goals, setGoals] = useState<GoalRecord[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Task form state
  const [showTaskForm, setShowTaskForm] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskTime, setTaskTime] = useState('')
  const [taskDuration, setTaskDuration] = useState(30)
  const [taskKind, setTaskKind] = useState<Task['kind']>('task')
  const [taskPriority, setTaskPriority] = useState(0)
  const [taskRepeat, setTaskRepeat] = useState<Task['repeat']>('none')
  const [taskDeadline, setTaskDeadline] = useState('')
  const [taskAllowDowntime, setTaskAllowDowntime] = useState(false)
  const [taskParentId, setTaskParentId] = useState('')
  const [taskGoalId, setTaskGoalId] = useState('')
  const [taskHabitId, setTaskHabitId] = useState('')
  const [taskNotes, setTaskNotes] = useState('')
  const [savingTask, setSavingTask] = useState(false)

  // Daily mode planner state
  const [selectedMode, setSelectedMode] = useState<DailyMode>('balanced')
  const [showPlanner, setShowPlanner] = useState(false)
  const [applyingMode, setApplyingMode] = useState(false)

  // Focus timer & manual time state
  const [timerTitle, setTimerTitle] = useState('جلسة تركيز')
  const [timerCategory, setTimerCategory] = useState('برمجة')
  const [timerTaskId, setTimerTaskId] = useState('')
  const [timerGoalId, setTimerGoalId] = useState('')
  const [timerHabitId, setTimerHabitId] = useState('')
  const [targetFocusMinutes, setTargetFocusMinutes] = useState(25)
  const [nowTick, setNowTick] = useState(() => Date.now())

  // Manual time entry / edit
  const [showManualTime, setShowManualTime] = useState(false)
  const [editingEntry, setEditingEntry] = useState<TimeEntry | null>(null)
  const [manualTitle, setManualTitle] = useState('')
  const [manualCategory, setManualCategory] = useState('عام')
  const [manualStartClock, setManualStartClock] = useState('09:00')
  const [manualEndClock, setManualEndClock] = useState('10:00')

  useEffect(() => {
    setSelectedDate(date)
  }, [date])

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [meRes, dayTasksRes, timeRes, goalsRes, habitsRes] = await Promise.all([
        api<AuthUser>('/api/auth/me').catch(() => ({ email: '', timezone: 'Africa/Cairo' })),
        api<Task[]>(`/api/tasks?date=${encodeURIComponent(selectedDate)}`),
        api<TimeResponse>(`/api/time?date=${encodeURIComponent(selectedDate)}`),
        api<{ data: GoalRecord[] }>('/api/domain/goals').catch(() => ({ data: [] })),
        api<{ data: Habit[] }>('/api/domain/habits').catch(() => ({ data: [] })),
      ])
      setTimezone(meRes.timezone || 'Africa/Cairo')
      setTasks(dayTasksRes)
      setTimeData(timeRes)
      setGoals(goalsRes.data)
      setHabits(habitsRes.data)

      if (viewMode === 'week') {
        const days = getWeekDates(selectedDate)
        const results = await Promise.all(
          days.map(async (d) => [d, await api<Task[]>(`/api/tasks?date=${encodeURIComponent(d)}`)] as const)
        )
        setWeekTasks(Object.fromEntries(results))
      }
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [selectedDate, viewMode])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Live visual ticker for active timer (actual duration stored in backend UTC timestamps)
  useEffect(() => {
    if (!timeData.timer || timeData.timer.status !== 'running') return
    const id = window.setInterval(() => setNowTick(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [timeData.timer])

  const todayDate = getLocalToday(timezone)
  const nowMinutes = getNowMinutesInZone(timezone)
  const downtimeParents = useMemo(
    () => tasks.filter((t) => t.kind === 'fixed' && t.allowDowntime && t.time && t.id !== editingTask?.id),
    [tasks, editingTask]
  )

  const liveTimerSeconds = useMemo(() => {
    const timer = timeData.timer
    if (!timer) return 0
    const baseSeconds = Math.round((timer.minutes || 0) * 60)
    if (timer.status !== 'running') return baseSeconds
    // timer.minutes from server already includes elapsed up to response time; add live delta safely
    return Math.max(0, baseSeconds)
  }, [timeData.timer, nowTick])

  // Track response timestamp so live ticker increments cleanly from server's snapshot
  const [timerSnapshotAt, setTimerSnapshotAt] = useState(() => Date.now())
  useEffect(() => {
    setTimerSnapshotAt(Date.now())
  }, [timeData.timer?.id, timeData.timer?.status, timeData.timer?.minutes])

  const displayedTimerSeconds =
    timeData.timer?.status === 'running'
      ? liveTimerSeconds + Math.max(0, Math.floor((nowTick - timerSnapshotAt) / 1000))
      : liveTimerSeconds

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const entry of timeData.entries) {
      map.set(entry.category, (map.get(entry.category) ?? 0) + (entry.minutes || 0))
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [timeData.entries])

  const totalRecordedMinutes = useMemo(
    () => timeData.entries.reduce((sum, e) => sum + (e.minutes || 0), 0),
    [timeData.entries]
  )

  function openNewTaskForm(presetDate?: string) {
    if (presetDate && presetDate !== selectedDate) setSelectedDate(presetDate)
    setEditingTask(null)
    setTaskTitle('')
    setTaskTime('')
    setTaskDuration(30)
    setTaskKind('task')
    setTaskPriority(0)
    setTaskRepeat('none')
    setTaskDeadline('')
    setTaskAllowDowntime(false)
    setTaskParentId('')
    setTaskGoalId('')
    setTaskHabitId('')
    setTaskNotes('')
    setShowTaskForm(true)
  }

  function openEditTask(t: Task) {
    setEditingTask(t)
    setTaskTitle(t.title)
    setTaskTime(t.time ?? '')
    setTaskDuration(t.duration)
    setTaskKind(t.kind)
    setTaskPriority(t.priority)
    setTaskRepeat(t.repeat)
    setTaskDeadline(t.deadline ?? '')
    setTaskAllowDowntime(Boolean(t.allowDowntime))
    setTaskParentId(t.parentId ?? '')
    setTaskGoalId(t.goalId ?? '')
    setTaskHabitId(t.habitId ?? '')
    setTaskNotes(t.notes ?? '')
    setShowTaskForm(true)
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault()
    if (!taskTitle.trim()) {
      setBanner({ tone: 'error', message: 'أدخل عنوان النشاط أو المهمة' })
      return
    }
    setSavingTask(true)
    setBanner(null)
    try {
      const payload = {
        title: taskTitle.trim(),
        date: selectedDate,
        time: taskTime.trim() ? taskTime.trim() : null,
        duration: Number(taskDuration) || 30,
        kind: taskKind,
        priority: Number(taskPriority) || 0,
        repeat: taskRepeat,
        deadline: taskDeadline.trim() ? taskDeadline.trim() : null,
        allowDowntime: taskKind === 'fixed' ? taskAllowDowntime : false,
        parentId: taskParentId || null,
        goalId: taskGoalId || null,
        habitId: taskHabitId || null,
        notes: taskNotes.trim(),
      }
      if (editingTask) {
        const occurrenceDate = editingTask.occurrenceDate ?? editingTask.date ?? selectedDate
        await api(`/api/tasks/${editingTask.id}`, 'PATCH', {
          ...payload,
          date: occurrenceDate,
        })
        setBanner({ tone: 'success', message: 'تم تحديث النشاط بنجاح' })
      } else {
        await api('/api/tasks', 'POST', payload)
        setBanner({ tone: 'success', message: 'تمت إضافة النشاط إلى الجدول' })
      }
      setShowTaskForm(false)
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setSavingTask(false)
    }
  }

  async function handleTaskStatus(t: Task, status: Task['status'], newDate?: string) {
    setBanner(null)
    try {
      await api(`/api/tasks/${t.id}`, 'PATCH', {
        date: t.occurrenceDate ?? t.date ?? selectedDate,
        status,
        ...(newDate ? { newDate } : {}),
      })
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDeleteTask(t: Task) {
    setBanner(null)
    try {
      await api(`/api/tasks/${t.id}`, 'DELETE')
      setBanner({ tone: 'info', message: `تم حذف «${t.title}»` })
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleApplyDailyMode() {
    setApplyingMode(true)
    setBanner(null)
    const blocks = DAILY_MODE_PLANS[selectedMode].blocks
    let created = 0
    const conflicts: string[] = []
    for (const block of blocks) {
      try {
        await api('/api/tasks', 'POST', {
          title: block.title,
          date: selectedDate,
          time: block.time,
          duration: block.duration,
          kind: block.kind,
          priority: block.priority,
          allowDowntime: Boolean(block.allowDowntime),
        })
        created++
      } catch (err) {
        conflicts.push(`${block.title}: ${getErrorMessage(err)}`)
      }
    }
    setApplyingMode(false)
    setShowPlanner(false)
    await loadData()
    if (conflicts.length) {
      setBanner({
        tone: created > 0 ? 'info' : 'error',
        message: `تمت إضافة ${created} كتل، وتخطي تعارضات: ${conflicts.join(' | ')}`,
      })
    } else {
      setBanner({ tone: 'success', message: `تم تطبيق قالب «${DAILY_MODE_PLANS[selectedMode].label}»` })
    }
  }

  async function handleStartTimer(e?: React.FormEvent) {
    e?.preventDefault()
    if (!timerTitle.trim()) return
    setBanner(null)
    try {
      await api('/api/time/start', 'POST', {
        title: timerTitle.trim(),
        category: timerCategory.trim() || 'عام',
        taskId: timerTaskId || null,
        goalId: timerGoalId || null,
        habitId: timerHabitId || null,
      })
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleTimerAction(action: 'pause' | 'resume' | 'stop') {
    if (!timeData.timer) return
    setBanner(null)
    try {
      await api(`/api/time/${timeData.timer.id}/${action}`, 'POST', {})
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  function openManualEntryForm(entry?: TimeEntry) {
    if (entry) {
      setEditingEntry(entry)
      setManualTitle(entry.title)
      setManualCategory(entry.category)
      setManualStartClock(epochMsToLocalParts(entry.start, timezone).clock)
      setManualEndClock(
        entry.end ? epochMsToLocalParts(entry.end, timezone).clock : addMinutesToClock('09:00', 30)
      )
    } else {
      setEditingEntry(null)
      setManualTitle('')
      setManualCategory('عام')
      setManualStartClock('09:00')
      setManualEndClock('10:00')
    }
    setShowManualTime(true)
  }

  async function handleSaveManualEntry(e: React.FormEvent) {
    e.preventDefault()
    if (!manualTitle.trim()) {
      setBanner({ tone: 'error', message: 'أدخل عنوان الفترة الزمنية' })
      return
    }
    const baseDate = editingEntry
      ? epochMsToLocalParts(editingEntry.start, timezone).date
      : selectedDate
    const startMs = localDateClockToEpochMs(baseDate, manualStartClock, timezone)
    const endMs = localDateClockToEpochMs(baseDate, manualEndClock, timezone)
    if (startMs >= endMs) {
      setBanner({ tone: 'error', message: 'وقت النهاية يجب أن يكون بعد وقت البداية' })
      return
    }
    setBanner(null)
    try {
      if (editingEntry) {
        await api(`/api/time/${editingEntry.id}`, 'PATCH', {
          title: manualTitle.trim(),
          category: manualCategory.trim() || 'عام',
          start: startMs,
          end: endMs,
        })
        setBanner({ tone: 'success', message: 'تم تعديل السجل الزمني' })
      } else {
        await api('/api/time/manual', 'POST', {
          title: manualTitle.trim(),
          category: manualCategory.trim() || 'عام',
          start: startMs,
          end: endMs,
        })
        setBanner({ tone: 'success', message: 'تم حفظ الفترة الزمنية يدويًا' })
      }
      setShowManualTime(false)
      await loadData()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate])

  return (
    <div className="space-y-5">
      <PageHeader
        title="جدولي وتتبّع الوقت"
        subtitle="نظّم يومك وأسبوعك مع حفظ الأوقات الثابتة، واكتشف التعارضات قبل الحفظ، وسجّل وقت التركيز الفعلي."
        actions={
          <>
            <div className="flex items-center rounded-xl border border-[var(--border-strong)] bg-white p-1">
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === 'day'
                    ? 'bg-[#164a39] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                عرض اليوم
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === 'week'
                    ? 'bg-[#164a39] text-white'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                عرض الأسبوع
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowPlanner((v) => !v)}
              className={BTN_SECONDARY}
            >
              <Sparkles className="h-4 w-4 text-[var(--sem-learning-strong)]" />
              أوضاع التخطيط
            </button>
            <button type="button" onClick={() => openNewTaskForm()} className={BTN_PRIMARY}>
              <Plus className="h-4 w-4" />
              إضافة نشاط
            </button>
          </>
        }
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {/* Date Navigation Bar */}
      <Card className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="اليوم السابق"
            onClick={() => setSelectedDate((d) => shiftDate(d, viewMode === 'week' ? -7 : -1))}
            className="rounded-xl border border-[var(--border-subtle)] bg-white p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="اليوم التالي"
            onClick={() => setSelectedDate((d) => shiftDate(d, viewMode === 'week' ? 7 : 1))}
            className="rounded-xl border border-[var(--border-subtle)] bg-white p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2 px-2">
            <Calendar className="h-4 w-4 text-[var(--sem-schedule-strong)]" />
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              {formatArabicDate(selectedDate)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label="اختيار التاريخ"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="rounded-xl border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs text-[var(--text-primary)]"
          />
          {selectedDate !== todayDate && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayDate)}
              className="rounded-xl bg-[var(--sem-schedule-surface)] px-3 py-1.5 text-xs font-medium text-[var(--sem-schedule-text)]"
            >
              اليوم
            </button>
          )}
        </div>
      </Card>

      {/* Daily Planning Modes Panel */}
      {showPlanner && (
        <Card className="border-[var(--sem-learning-border)]">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                أوضاع التخطيط اليومي والقوالب الجاهزة
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                اختر نمطًا يناسب طاقتك اليوم. لا يملأ النظام كل دقيقة تلقائيًا ويحافظ على أوقات الراحة والتزاماتك الثابتة.
              </p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {(Object.keys(DAILY_MODE_PLANS) as DailyMode[]).map((mode) => {
              const info = DAILY_MODE_PLANS[mode]
              const active = selectedMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSelectedMode(mode)}
                  className={`rounded-2xl border p-3.5 text-right transition ${
                    active
                      ? 'border-[var(--sem-learning-strong)] bg-[var(--sem-learning-surface)]'
                      : 'border-[var(--border-subtle)] bg-white hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">{info.label}</span>
                    {active && <SemanticBadge tone="learning">مختار</SemanticBadge>}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{info.description}</p>
                  <ul className="mt-2 space-y-1 text-xs text-[var(--text-muted)]">
                    {info.blocks.map((b, i) => (
                      <li key={i}>
                        • {b.title} ({b.time ? formatArabicTime(b.time) : 'مرن'}، {formatDurationAr(b.duration)})
                      </li>
                    ))}
                  </ul>
                </button>
              )
            })}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowPlanner(false)} className={BTN_SECONDARY}>
              إلغاء
            </button>
            <button
              type="button"
              disabled={applyingMode}
              onClick={handleApplyDailyMode}
              className={BTN_PRIMARY}
            >
              {applyingMode ? 'جارٍ الإضافة...' : 'إضافة كتل النمط إلى هذا اليوم'}
            </button>
          </div>
        </Card>
      )}

      {/* Task Creation / Editing Form */}
      {showTaskForm && (
        <Card>
          <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
            {editingTask ? `تعديل: ${editingTask.title}` : 'إضافة نشاط أو موعد جديد'}
          </h2>
          <form onSubmit={handleSaveTask} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-2">
              <label className={LABEL_CLASS} htmlFor="task-title">
                عنوان النشاط
              </label>
              <input
                id="task-title"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="مثال: مذاكرة البرمجة أو العمل الحكومي"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-kind">
                النوع
              </label>
              <select
                id="task-kind"
                value={taskKind}
                onChange={(e) => setTaskKind(e.target.value as Task['kind'])}
                className={INPUT_CLASS}
              >
                <option value="task">مهمة عامة</option>
                <option value="fixed">موعد ثابت</option>
                <option value="flex">كتلة مرنة</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-time">
                الوقت (اختياري للمهام المرنة)
              </label>
              <input
                id="task-time"
                type="time"
                value={taskTime}
                onChange={(e) => setTaskTime(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-duration">
                المدة (بالدقائق)
              </label>
              <input
                id="task-duration"
                type="number"
                min={1}
                max={1440}
                value={taskDuration}
                onChange={(e) => setTaskDuration(Number(e.target.value))}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-priority">
                الأولوية
              </label>
              <select
                id="task-priority"
                value={taskPriority}
                onChange={(e) => setTaskPriority(Number(e.target.value))}
                className={INPUT_CLASS}
              >
                <option value={0}>عادية</option>
                <option value={1}>أولوية 1 (الأعلى)</option>
                <option value={2}>أولوية 2</option>
                <option value={3}>أولوية 3</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-repeat">
                التكرار
              </label>
              <select
                id="task-repeat"
                value={taskRepeat}
                onChange={(e) => setTaskRepeat(e.target.value as Task['repeat'])}
                className={INPUT_CLASS}
              >
                <option value="none">مرة واحدة</option>
                <option value="daily">يوميًا</option>
                <option value="weekly">أسبوعيًا</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-deadline">
                الموعد النهائي (اختياري)
              </label>
              <input
                id="task-deadline"
                type="date"
                value={taskDeadline}
                onChange={(e) => setTaskDeadline(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            {downtimeParents.length > 0 && taskKind !== 'fixed' && (
              <div>
                <label className={LABEL_CLASS} htmlFor="task-parent">
                  داخل وقت متاح لموعد ثابت (اختياري)
                </label>
                <select
                  id="task-parent"
                  value={taskParentId}
                  onChange={(e) => setTaskParentId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">بدون ارتباط</option>
                  {downtimeParents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({formatArabicTime(p.time)})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className={LABEL_CLASS} htmlFor="task-goal">
                ربط بهدف (اختياري)
              </label>
              <select
                id="task-goal"
                value={taskGoalId}
                onChange={(e) => setTaskGoalId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">بدون هدف</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="task-habit">
                ربط بعادة (اختياري)
              </label>
              <select
                id="task-habit"
                value={taskHabitId}
                onChange={(e) => setTaskHabitId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">بدون عادة</option>
                {habits.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
              </select>
            </div>
            {taskKind === 'fixed' && (
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="task-downtime"
                  type="checkbox"
                  checked={taskAllowDowntime}
                  onChange={(e) => setTaskAllowDowntime(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#164a39]"
                />
                <label htmlFor="task-downtime" className="text-xs text-[var(--text-primary)]">
                  السماح بأنشطة فرعية داخل هذا الوقت الثابت (مثل المذاكرة أثناء الفراغ بالعمل)
                </label>
              </div>
            )}
            <div className="sm:col-span-2 lg:col-span-3">
              <label className={LABEL_CLASS} htmlFor="task-notes">
                ملاحظات
              </label>
              <textarea
                id="task-notes"
                rows={2}
                value={taskNotes}
                onChange={(e) => setTaskNotes(e.target.value)}
                placeholder="تفاصيل إضافية أو خطوات صغيرة..."
                className={INPUT_CLASS}
              />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <button type="button" onClick={() => setShowTaskForm(false)} className={BTN_SECONDARY}>
                إلغاء
              </button>
              <button type="submit" disabled={savingTask} className={BTN_PRIMARY}>
                {savingTask ? 'جارٍ الحفظ...' : editingTask ? 'حفظ التعديل' : 'إضافة للجدول'}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Main Split: Schedule + Time Tracker */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Schedule Column */}
        <div className="space-y-4 lg:col-span-7">
          {viewMode === 'day' ? (
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  المخطط الزمني لليوم ({tasks.length})
                </h2>
                <span className="text-xs text-[var(--text-muted)]">
                  التغييرات تُفحص ضد التعارضات قبل الحفظ
                </span>
              </div>

              {loading ? (
                <p className="py-6 text-center text-sm text-[var(--text-muted)]">جارٍ تحميل الجدول...</p>
              ) : tasks.length === 0 ? (
                <EmptyState
                  title="لا توجد مهام أو كتل مجدولة لهذا اليوم"
                  description="أضف مهمة أو استخدم أوضاع التخطيط لبناء يوم متوازن."
                  action={
                    <button type="button" onClick={() => openNewTaskForm()} className={BTN_PRIMARY}>
                      <Plus className="h-4 w-4" />
                      إضافة أول نشاط
                    </button>
                  }
                />
              ) : (
                <ul className="space-y-2.5">
                  {tasks.map((t) => {
                    const visual = computeTaskVisualState(t, selectedDate, todayDate, nowMinutes)
                    const endClock = t.time ? addMinutesToClock(t.time, t.duration) : null
                    return (
                      <li
                        key={`${t.id}-${t.occurrenceDate ?? t.date}`}
                        className={`rounded-2xl border p-3.5 transition ${
                          t.status === 'complete'
                            ? 'border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)]/70'
                            : visual === 'now'
                              ? 'border-[var(--sem-schedule-strong)] bg-[var(--sem-schedule-surface)]'
                              : visual === 'overdue'
                                ? 'border-[var(--sem-reminder-border)] bg-[var(--sem-reminder-surface)]/70'
                                : 'border-[var(--border-subtle)] bg-white'
                        } ${t.parentId ? 'mr-5 border-r-4 border-r-[var(--sem-learning)]' : ''}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-semibold ${
                                  t.status === 'complete'
                                    ? 'text-[var(--text-secondary)] line-through'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {t.title}
                              </span>
                              <SemanticBadge
                                tone={
                                  t.kind === 'fixed'
                                    ? 'schedule'
                                    : t.kind === 'flex'
                                      ? 'learning'
                                      : 'neutral'
                                }
                              >
                                {KIND_LABELS[t.kind]}
                              </SemanticBadge>
                              {t.priority > 0 && (
                                <SemanticBadge tone="reminder">أولوية {t.priority}</SemanticBadge>
                              )}
                              {t.allowDowntime && (
                                <SemanticBadge tone="learning">يسمح بنشاط فرعي</SemanticBadge>
                              )}
                              {t.status !== 'open' && (
                                <SemanticBadge
                                  tone={t.status === 'complete' ? 'positive' : 'neutral'}
                                >
                                  {STATUS_LABELS[t.status]}
                                </SemanticBadge>
                              )}
                              {visual === 'now' && <SemanticBadge tone="schedule">الآن</SemanticBadge>}
                              {visual === 'overdue' && t.status === 'open' && (
                                <SemanticBadge tone="reminder">متأخر</SemanticBadge>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock className="h-3.5 w-3.5" />
                                {t.time
                                  ? `${formatArabicTime(t.time)} — ${formatArabicTime(endClock)}`
                                  : 'بدون وقت محدد'}
                              </span>
                              <span>المدة: {formatDurationAr(t.duration)}</span>
                              {t.repeat !== 'none' && (
                                <span>تكرار: {t.repeat === 'daily' ? 'يومي' : 'أسبوعي'}</span>
                              )}
                              {t.deadline && <span>الموعد النهائي: {t.deadline}</span>}
                            </div>
                            {t.notes && (
                              <p className="text-xs text-[var(--text-secondary)]">{t.notes}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              title={t.status === 'complete' ? 'إعادة فتح' : 'إكمال'}
                              aria-label={t.status === 'complete' ? `إعادة فتح ${t.title}` : `إكمال ${t.title}`}
                              onClick={() =>
                                handleTaskStatus(t, t.status === 'complete' ? 'open' : 'complete')
                              }
                              className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                                t.status === 'complete'
                                  ? 'border-[var(--sem-positive-border)] bg-white text-[var(--sem-positive-text)]'
                                  : 'border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] text-[var(--sem-positive-text)] hover:opacity-90'
                              }`}
                            >
                              <Check className="inline h-3.5 w-3.5" />{' '}
                              {t.status === 'complete' ? 'مكتمل' : 'إنجاز'}
                            </button>
                            <button
                              type="button"
                              title="بدء مؤقت لهذا النشاط"
                              onClick={() => {
                                setTimerTitle(t.title)
                                setTimerTaskId(t.id)
                                setTimerGoalId(t.goalId ?? '')
                                setTimerHabitId(t.habitId ?? '')
                              }}
                              className="rounded-xl border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                            >
                              <Timer className="inline h-3.5 w-3.5" /> تجهيز المؤقت
                            </button>
                            <button
                              type="button"
                              title="تأجيل للغد"
                              onClick={() =>
                                handleTaskStatus(t, 'postponed', shiftDate(selectedDate, 1))
                              }
                              className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                              aria-label={`تأجيل ${t.title} للغد`}
                            >
                              <FastForward className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="تخطي"
                              onClick={() => handleTaskStatus(t, 'skipped')}
                              className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                              aria-label={`تخطي ${t.title}`}
                            >
                              <SkipForward className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="تعديل"
                              onClick={() => openEditTask(t)}
                              className="rounded-xl border border-[var(--border-subtle)] bg-white p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                              aria-label={`تعديل ${t.title}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="حذف"
                              onClick={() => handleDeleteTask(t)}
                              className="rounded-xl border border-[var(--sem-danger-border)] bg-white p-1.5 text-[var(--sem-danger-text)] hover:bg-[var(--sem-danger-surface)]"
                              aria-label={`حذف ${t.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          ) : (
            <Card>
              <h2 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
                نظرة الأسبوع ({formatShortArabicDate(weekDates[0])} — {formatShortArabicDate(weekDates[6])})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {weekDates.map((d) => {
                  const list = weekTasks[d] ?? []
                  const isSelected = d === selectedDate
                  return (
                    <div
                      key={d}
                      className={`rounded-2xl border p-3 ${
                        isSelected
                          ? 'border-[var(--sem-schedule-strong)] bg-[var(--sem-schedule-surface)]/60'
                          : 'border-[var(--border-subtle)] bg-white'
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDate(d)
                            setViewMode('day')
                          }}
                          className="text-xs font-semibold text-[var(--text-primary)] hover:underline"
                        >
                          {formatShortArabicDate(d)} {d === todayDate ? '• اليوم' : ''}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewTaskForm(d)}
                          className="rounded-lg p-1 text-xs text-[var(--sem-schedule-text)] hover:bg-[var(--sem-schedule-surface)]"
                          aria-label={`إضافة نشاط ليوم ${d}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {list.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">لا توجد أنشطة</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {list.map((t) => (
                            <li
                              key={`${d}-${t.id}`}
                              className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs"
                            >
                              <span
                                className={
                                  t.status === 'complete'
                                    ? 'text-[var(--text-muted)] line-through'
                                    : 'text-[var(--text-primary)]'
                                }
                              >
                                {t.time ? `${formatArabicTime(t.time)} · ` : ''}
                                {t.title}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleTaskStatus(t, t.status === 'complete' ? 'open' : 'complete')
                                }
                                className="text-[var(--sem-positive-text)]"
                                aria-label={`تبديل حالة ${t.title}`}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )
                })}
              </div>
            </Card>
          )}
        </div>

        {/* Focus Timer & Time Tracking Column */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                مؤقت التركيز وتتبع الوقت
              </h2>
              <SemanticBadge tone="learning">
                {timeData.timer
                  ? timeData.timer.status === 'running'
                    ? 'قيد التشغيل'
                    : 'متوقف مؤقتًا'
                  : 'جاهز'}
              </SemanticBadge>
            </div>

            {timeData.timer ? (
              <div className="rounded-2xl border border-[var(--sem-learning-border)] bg-[var(--sem-learning-surface)] p-4">
                <p className="text-xs font-medium text-[var(--sem-learning-text)]">
                  {timeData.timer.category}
                </p>
                <p className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                  {timeData.timer.title}
                </p>
                <p className="my-3 text-3xl font-bold tracking-wider text-[var(--sem-learning-text)] tabular-nums">
                  {formatTimerClock(displayedTimerSeconds)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {timeData.timer.status === 'running' ? (
                    <button
                      type="button"
                      onClick={() => handleTimerAction('pause')}
                      className={BTN_SECONDARY}
                    >
                      <Pause className="h-4 w-4" />
                      إيقاف مؤقت
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleTimerAction('resume')}
                      className={BTN_PRIMARY}
                    >
                      <Play className="h-4 w-4" />
                      استئناف
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTimerAction('stop')}
                    className={BTN_DANGER}
                  >
                    <Square className="h-4 w-4" />
                    إنهاء وحفظ
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  يُحفظ المؤقت بطوابع زمنية فعلية على الخادم ولا يضيع عند تحديث الصفحة.
                </p>
              </div>
            ) : (
              <form onSubmit={handleStartTimer} className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {FOCUS_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setTargetFocusMinutes(p.minutes)
                        setTimerCategory(p.category)
                      }}
                      className={`rounded-full border px-2.5 py-1 text-xs transition ${
                        targetFocusMinutes === p.minutes
                          ? 'border-[var(--sem-learning-strong)] bg-[var(--sem-learning-surface)] text-[var(--sem-learning-text)]'
                          : 'border-[var(--border-subtle)] bg-white text-[var(--text-secondary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="timer-title">
                    ماذا تعمل عليه الآن؟
                  </label>
                  <input
                    id="timer-title"
                    value={timerTitle}
                    onChange={(e) => setTimerTitle(e.target.value)}
                    placeholder="عنوان الجلسة..."
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="timer-category">
                      الفئة
                    </label>
                    <input
                      id="timer-category"
                      value={timerCategory}
                      onChange={(e) => setTimerCategory(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="timer-goal">
                      ربط بهدف
                    </label>
                    <select
                      id="timer-goal"
                      value={timerGoalId}
                      onChange={(e) => setTimerGoalId(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">—</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={BTN_PRIMARY}>
                    <Play className="h-4 w-4" />
                    بدء الجلسة
                  </button>
                  <button
                    type="button"
                    onClick={() => openManualEntryForm()}
                    className={BTN_SECONDARY}
                  >
                    + تسجيل وقت يدوي
                  </button>
                </div>
              </form>
            )}
          </Card>

          {/* Manual Time Entry Modal / Card */}
          {showManualTime && (
            <Card>
              <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                {editingEntry ? 'تعديل فترة زمنية مسجلة' : 'إضافة فترة زمنية يدوية'}
              </h3>
              <form onSubmit={handleSaveManualEntry} className="space-y-3">
                <div>
                  <label className={LABEL_CLASS} htmlFor="manual-title">
                    العنوان
                  </label>
                  <input
                    id="manual-title"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="manual-cat">
                    الفئة
                  </label>
                  <input
                    id="manual-cat"
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="manual-start">
                      من الساعة
                    </label>
                    <input
                      id="manual-start"
                      type="time"
                      value={manualStartClock}
                      onChange={(e) => setManualStartClock(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="manual-end">
                      إلى الساعة
                    </label>
                    <input
                      id="manual-end"
                      type="time"
                      value={manualEndClock}
                      onChange={(e) => setManualEndClock(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowManualTime(false)}
                    className={BTN_SECONDARY}
                  >
                    إلغاء
                  </button>
                  <button type="submit" className={BTN_PRIMARY}>
                    حفظ
                  </button>
                </div>
              </form>
            </Card>
          )}

          {/* Daily Time Breakdown */}
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                سجل الوقت لليوم
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                مسجّل: {formatDurationAr(totalRecordedMinutes)} / {formatDurationAr(timeData.dayMinutes)}
              </span>
            </div>

            {categoryTotals.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {categoryTotals.map(([cat, mins]) => (
                  <SemanticBadge key={cat} tone="schedule">
                    {cat}: {formatDurationAr(mins)}
                  </SemanticBadge>
                ))}
                <SemanticBadge tone="neutral">
                  غير مسجل: {formatDurationAr(Math.max(0, timeData.dayMinutes - totalRecordedMinutes))}
                </SemanticBadge>
              </div>
            )}

            {timeData.entries.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                لم تُسجّل فترات زمنية في هذا اليوم بعد. الوقت غير المسجل لا يُفترض أنه ضائع.
              </p>
            ) : (
              <ul className="space-y-2">
                {timeData.entries.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{entry.title}</p>
                      <p className="text-[var(--text-muted)] tabular-nums">
                        {entry.category} · {epochMsToLocalParts(entry.start, timezone).clock}
                        {entry.end ? ` — ${epochMsToLocalParts(entry.end, timezone).clock}` : ' — الآن'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--sem-schedule-text)] tabular-nums">
                        {formatDurationAr(entry.minutes)}
                      </span>
                      {entry.status === 'stopped' && (
                        <button
                          type="button"
                          onClick={() => openManualEntryForm(entry)}
                          className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                          aria-label={`تعديل سجل ${entry.title}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
