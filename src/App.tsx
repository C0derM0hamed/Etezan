import { Component, Suspense, lazy, useState, useEffect, useCallback, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import { api } from './api'
import { AuthScreen } from './dashboard/AuthScreen'
import { Sidebar } from './dashboard/Sidebar'
import { TopBar } from './dashboard/TopBar'
import { TodayDashboard } from './dashboard/TodayDashboard'
import { QuickAddModal } from './dashboard/QuickAddModal'
import { ResistModal } from './dashboard/ResistModal'
import { StarterTemplatesModal } from './dashboard/StarterTemplatesModal'
import { EtzanLeafMark } from './dashboard/BrandMark'
import type {
  AuthUser,
  DayResponse,
  Habit,
  PageKey,
  ProgressResponse,
  Reminder,
  Task,
  TimeEntry,
  TimeResponse,
} from './dashboard/types'
import { getLocalToday, parseSetupTokenFromHash, shiftDate } from './dashboard/utils'

const Pages = lazy(() => import('./pages/Pages'))

class PageErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode; resetKey: string }) {
    super(props)
    this.state = { hasError: false, message: '' }
  }
  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err?.message || 'حدث خطأ غير متوقع في عرض هذه الصفحة.' }
  }
  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' })
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="etzan-card p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[#8b2017]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-xl bg-[#17513e] text-white text-xs font-semibold"
          >
            إعادة المحاولة
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'authenticated'>('loading')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [page, setPage] = useState<PageKey>('today')
  const [date, setDate] = useState<string>(() => getLocalToday('Africa/Cairo'))
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Dashboard / global state
  const [loadingDay, setLoadingDay] = useState(false)
  const [dayError, setDayError] = useState<string | null>(null)
  const [tasks, setTasks] = useState<Task[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [progress, setProgress] = useState<ProgressResponse | null>(null)
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([])
  const [timer, setTimer] = useState<TimeEntry | null>(null)
  const [timerSeconds, setTimerSeconds] = useState(0)

  // Modals & toast
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [quickAddTab, setQuickAddTab] = useState<'task' | 'habit' | 'reminder'>('task')
  const [resistOpen, setResistOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null)

  const timezone = user?.timezone || 'Africa/Cairo'
  const today = getLocalToday(timezone)

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError })
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  // Check authentication
  const checkAuth = useCallback(async () => {
    // If URL has an explicit setup/recovery token, always show AuthScreen setup flow first
    if (parseSetupTokenFromHash()) {
      setAuthState('unauthenticated')
      setUser(null)
      return
    }
    try {
      const me = await api<AuthUser>('/api/auth/me')
      setUser(me)
      setDate((prev) => prev || getLocalToday(me.timezone || 'Africa/Cairo'))
      setAuthState('authenticated')
    } catch {
      setUser(null)
      setAuthState('unauthenticated')
    }
  }, [])

  useEffect(() => {
    void checkAuth()
  }, [checkAuth])

  // Load core day + domain habits/progress for selected date
  const loadDayData = useCallback(async () => {
    if (authState !== 'authenticated') return
    setLoadingDay(true)
    setDayError(null)
    try {
      const weekStart = shiftDate(date, -6)
      const [dayRes, timeRes, habitsRes, progressRes] = await Promise.all([
        api<DayResponse>(`/api/day?date=${encodeURIComponent(date)}`),
        api<TimeResponse>(`/api/time?date=${encodeURIComponent(date)}`),
        api<{ data: Habit[] }>('/api/domain/habits'),
        api<{ data: ProgressResponse }>(
          `/api/domain/progress?from=${encodeURIComponent(weekStart)}&to=${encodeURIComponent(date)}`
        ),
      ])
      setTasks(Array.isArray(dayRes.tasks) ? dayRes.tasks : [])
      setReminders(Array.isArray(dayRes.reminders) ? dayRes.reminders : [])
      setTimeEntries(Array.isArray(timeRes.entries) ? timeRes.entries : [])
      const activeTimer = timeRes.timer ?? dayRes.timer ?? null
      setTimer(activeTimer)
      setTimerSeconds(activeTimer ? Math.max(0, Math.round((activeTimer.minutes || 0) * 60)) : 0)
      setHabits(Array.isArray(habitsRes.data) ? habitsRes.data : [])
      setProgress(progressRes.data ?? null)
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 401) {
        setAuthState('unauthenticated')
        setUser(null)
        return
      }
      setDayError(err instanceof Error ? err.message : 'تعذّر تحميل بيانات اليوم.')
    } finally {
      setLoadingDay(false)
    }
  }, [authState, date])

  // Single unified effect for loading Today data (avoids duplicate initial fetches on mount)
  useEffect(() => {
    if (authState === 'authenticated' && page === 'today') {
      void loadDayData()
    }
  }, [authState, page, loadDayData])

  // Live ticking display for running timer (authoritative elapsed time always comes from server segments)
  useEffect(() => {
    if (!timer || timer.status !== 'running') return
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [timer])

  async function handleLogout() {
    try {
      await api('/api/auth/logout', 'POST', {})
    } catch {
      // ignore
    } finally {
      setUser(null)
      setAuthState('unauthenticated')
    }
  }

  async function handleStartTimer(payload: {
    title: string
    category?: string
    taskId?: string | null
    habitId?: string | null
    goalId?: string | null
  }) {
    try {
      await api('/api/time/start', 'POST', {
        title: payload.title,
        category: payload.category || 'تركيز',
        taskId: payload.taskId ?? null,
        habitId: payload.habitId ?? null,
        goalId: payload.goalId ?? null,
      })
      showToast(`بدأت جلسة التركيز: ${payload.title}`)
      await loadDayData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر بدء المؤقت', true)
    }
  }

  async function handleTimerAction(action: 'pause' | 'resume' | 'stop') {
    if (!timer) return
    const activeTimer = timer
    try {
      await api(`/api/time/${activeTimer.id}/${action}`, 'POST', {})
      if (action === 'stop') {
        // Sync linked duration habit if applicable
        if (activeTimer.habitId) {
          try {
            await api(`/api/domain/habits/${activeTimer.habitId}/entries/${today}`, 'PUT', {
              timeEntryId: activeTimer.id,
            })
          } catch {
            // Non-duration or out-of-range habit; keep saved time entry cleanly
          }
        }
        showToast('تم إنهاء جلسة التركيز وحفظ وقتها بنجاح')
      }
      await loadDayData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر تحديث المؤقت', true)
    }
  }

  async function handleSnoozeReminder(rem: Reminder, minutes: number) {
    try {
      const nextDue = Math.max(Date.now(), rem.due) + minutes * 60000
      await api(`/api/reminders/${rem.id}`, 'PATCH', { due: nextDue })
      showToast(`تمت غفوة "${rem.title}" لمدة ${minutes} دقيقة`)
      await loadDayData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّرت غفوة التذكير', true)
    }
  }

  async function handleDismissReminder(rem: Reminder) {
    try {
      await api(`/api/reminders/${rem.id}`, 'PATCH', { status: 'dismissed' })
      showToast(`تم تجاهل التذكير: ${rem.title}`)
      await loadDayData()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذّر تجاهل التذكير', true)
    }
  }

  if (authState === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-[#174b3b]">
        <EtzanLeafMark className="w-12 h-12 animate-pulse" />
        <p className="text-sm font-semibold">جارٍ تجهيز مساحتك في إتزان...</p>
      </div>
    )
  }

  if (authState === 'unauthenticated' || !user) {
    return (
      <AuthScreen
        onAuthenticated={() => {
          void checkAuth()
        }}
      />
    )
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-row-reverse">
      {/* Physical LEFT Sidebar matching ETZAN-UI-REFERENCE.png while preserving RTL content */}
      <Sidebar
        page={page}
        onNavigate={setPage}
        userEmail={user.email}
        onLogout={() => void handleLogout()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenMobile={() => setMobileMenuOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-7 py-4 sm:py-5 overflow-x-clip">
        <TopBar
          date={date}
          today={today}
          timezone={timezone}
          onChangeDate={setDate}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenQuickAdd={(tab = 'task') => {
            setQuickAddTab(tab)
            setQuickAddOpen(true)
          }}
          onNavigate={setPage}
          timer={timer}
          timerSeconds={timerSeconds}
          onTimerAction={(a) => void handleTimerAction(a)}
          reminders={reminders}
          onSnoozeReminder={(r, mins) => void handleSnoozeReminder(r, mins)}
          onDismissReminder={(r) => void handleDismissReminder(r)}
        />

        {page === 'today' ? (
          <TodayDashboard
            date={date}
            today={today}
            timezone={timezone}
            loading={loadingDay}
            error={dayError}
            tasks={tasks}
            reminders={reminders}
            habits={habits}
            progress={progress}
            timeEntries={timeEntries}
            timer={timer}
            timerSeconds={timerSeconds}
            onReload={loadDayData}
            onOpenQuickAdd={(tab) => {
              setQuickAddTab(tab)
              setQuickAddOpen(true)
            }}
            onOpenResist={() => setResistOpen(true)}
            onOpenTemplates={() => setTemplatesOpen(true)}
            onNavigate={setPage}
            onTimerAction={(a) => void handleTimerAction(a)}
            onStartTimer={handleStartTimer}
            onSnoozeReminder={handleSnoozeReminder}
            onDismissReminder={handleDismissReminder}
            onToast={showToast}
          />
        ) : (
          <PageErrorBoundary resetKey={`${page}:${date}`}>
            <Suspense
              fallback={
                <div className="etzan-card p-8 text-center text-sm text-[#435750]">
                  جارٍ تحميل الصفحة...
                </div>
              }
            >
              <Pages page={page} date={date} />
            </Suspense>
          </PageErrorBoundary>
        )}
      </main>

      {/* Modals */}
      <QuickAddModal
        open={quickAddOpen}
        initialTab={quickAddTab}
        date={date}
        habits={habits}
        onClose={() => setQuickAddOpen(false)}
        onCreated={(msg) => {
          showToast(msg)
          void loadDayData()
        }}
      />

      <ResistModal
        open={resistOpen}
        habits={habits}
        onClose={() => setResistOpen(false)}
        onLogged={() => void loadDayData()}
      />

      <StarterTemplatesModal
        open={templatesOpen}
        date={date}
        onClose={() => setTemplatesOpen(false)}
        onApplied={(count) => {
          showToast(`تم إعداد ${count} عناصر بنجاح`)
          void loadDayData()
        }}
      />

      {/* Non-intrusive Toast */}
      {toast && (
        <div
          role={toast.isError ? 'alert' : 'status'}
          className={`fixed bottom-16 md:bottom-6 left-4 sm:left-6 z-50 max-w-sm rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold shadow-lg border flex items-center gap-2 ${
            toast.isError
              ? 'bg-[#fdeceb] border-[#f1c3be] text-[#8b2017]'
              : 'bg-[#17513e] border-[#2d7a4f] text-white'
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  )
}
