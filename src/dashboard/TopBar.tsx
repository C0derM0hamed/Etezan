import { useState, useRef, useEffect } from 'react'
import {
  Calendar,
  ChevronRight,
  ChevronLeft,
  Bell,
  Plus,
  Sparkles,
  Menu,
  Play,
  Pause,
  Square,
  Clock,
} from 'lucide-react'
import type { PageKey, Reminder, TimeEntry } from './types'
import { formatArabicDate, formatEpochTime, formatTimerClock, shiftDate } from './utils'

interface TopBarProps {
  date: string
  today: string
  timezone: string
  onChangeDate: (next: string) => void
  onOpenMobileMenu: () => void
  onOpenQuickAdd: (tab?: 'task' | 'habit' | 'reminder') => void
  onNavigate: (page: PageKey) => void
  timer: TimeEntry | null
  timerSeconds: number
  onTimerAction: (action: 'pause' | 'resume' | 'stop') => void
  reminders: Reminder[]
  onSnoozeReminder: (r: Reminder, minutes: number) => void
  onDismissReminder: (r: Reminder) => void
}

export function TopBar({
  date,
  today,
  timezone,
  onChangeDate,
  onOpenMobileMenu,
  onOpenQuickAdd,
  onNavigate,
  timer,
  timerSeconds,
  onTimerAction,
  reminders,
  onSnoozeReminder,
  onDismissReminder,
}: TopBarProps) {
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)
  const dateInputRef = useRef<HTMLInputElement>(null)

  const activeReminders = reminders.filter((r) => r.status === 'active')

  useEffect(() => {
    if (!bellOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBellOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [bellOpen])

  return (
    <header className="w-full max-w-full min-w-0 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-5">
      {/* Start side (Physical Right in RTL): Menu + Date Pill + Prev/Next + Today shortcut */}
      <div className="flex items-center flex-wrap gap-2 min-w-0 max-w-full">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="فتح قائمة التنقل"
          className="lg:hidden etzan-pill w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[#172822] hover:bg-white transition shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Date Selector Pill matching reference */}
        <div className="relative min-w-0 max-w-full">
          <button
            type="button"
            onClick={() => {
              const input = dateInputRef.current
              if (input) {
                if ('showPicker' in input && typeof input.showPicker === 'function') {
                  input.showPicker()
                } else {
                  input.focus()
                  input.click()
                }
              }
            }}
            className="etzan-pill rounded-full px-3 sm:px-4 py-2 flex items-center gap-2 text-xs sm:text-[15px] font-semibold text-[#172822] hover:bg-white transition max-w-full"
            aria-label={`اختيار التاريخ، التاريخ الحالي ${formatArabicDate(date)}`}
          >
            <Calendar className="w-4 h-4 text-[#2d7a4f] shrink-0" aria-hidden="true" />
            <span className="truncate">{formatArabicDate(date)}</span>
          </button>
          <input
            ref={dateInputRef}
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) onChangeDate(e.target.value)
            }}
            aria-label="اختيار تاريخ محدد"
            className="sr-only"
          />
        </div>

        {/* Day Stepper Pill (< >) */}
        <div className="etzan-pill rounded-full p-1 flex items-center gap-0.5" role="group" aria-label="التنقل بين الأيام">
          <button
            type="button"
            onClick={() => onChangeDate(shiftDate(date, -1))}
            aria-label="اليوم السابق"
            title="اليوم السابق"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#435750] hover:bg-[#e2ebe3] hover:text-[#172822] transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(shiftDate(date, 1))}
            aria-label="اليوم التالي"
            title="اليوم التالي"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#435750] hover:bg-[#e2ebe3] hover:text-[#172822] transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {date !== today && (
          <button
            type="button"
            onClick={() => onChangeDate(today)}
            className="rounded-full bg-[#17513e] hover:bg-[#124232] text-white text-xs font-semibold px-3.5 py-2 transition shadow-sm"
          >
            العودة لليوم
          </button>
        )}
      </div>

      {/* End side (Physical Left in RTL): Active Timer + Quick Add + Quick AI + Bell */}
      <div className="flex items-center flex-wrap gap-2 min-w-0 max-w-full">
        {timer && (
          <div
            role="status"
            aria-label="مؤقت التركيز النشط"
            className="flex items-center gap-2 rounded-full bg-[#f2eef9] border border-[#d7cbeb] px-3 py-1.5 text-xs font-semibold text-[#453366] shadow-sm"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                timer.status === 'running' ? 'bg-[#735ba0] animate-pulse' : 'bg-[#b68a4d]'
              }`}
              aria-hidden="true"
            />
            <span className="max-w-[110px] truncate hidden sm:inline">{timer.title}</span>
            <span className="tabular-nums font-bold">{formatTimerClock(timerSeconds)}</span>
            {timer.status === 'running' ? (
              <button
                type="button"
                onClick={() => onTimerAction('pause')}
                aria-label="إيقاف مؤقت للمؤقت"
                className="p-1 rounded-full hover:bg-[#d7cbeb]/60"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onTimerAction('resume')}
                aria-label="استئناف المؤقت"
                className="p-1 rounded-full hover:bg-[#d7cbeb]/60"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onTimerAction('stop')}
              aria-label="إنهاء وحفظ جلسة التركيز"
              className="p-1 rounded-full text-[#8b2017] hover:bg-[#fdeceb]"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenQuickAdd('task')}
          className="rounded-full bg-[#17513e] hover:bg-[#124232] text-white px-3.5 py-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 shadow-sm transition"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>إضافة سريعة</span>
        </button>

        {/* Compact AI shortcut (Spec §5: small quick-action entry, no large dashboard AI card) */}
        <button
          type="button"
          onClick={() => onNavigate('assistant')}
          aria-label="فتح المساعد الذكي"
          title="المساعد الذكي"
          className="etzan-pill h-10 px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold text-[#453366] hover:bg-white transition"
        >
          <Sparkles className="w-4 h-4 text-[#735ba0]" aria-hidden="true" />
          <span className="hidden sm:inline">المساعد</span>
        </button>

        {/* Notifications Bell */}
        <div className="relative" ref={bellRef}>
          <button
            type="button"
            onClick={() => setBellOpen((o) => !o)}
            aria-label={`التذكيرات النشطة (${activeReminders.length})`}
            aria-expanded={bellOpen}
            className="etzan-pill relative w-10 h-10 rounded-full flex items-center justify-center text-[#172822] hover:bg-white transition"
          >
            <Bell className="w-[18px] h-[18px]" />
            {activeReminders.length > 0 && (
              <span
                className="absolute top-2 right-2.5 w-2.5 h-2.5 rounded-full bg-[#c0392b] ring-2 ring-white"
                aria-hidden="true"
              />
            )}
          </button>

          {bellOpen && (
            <div
              role="dialog"
              aria-label="التذكيرات النشطة"
              className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:top-auto sm:left-0 sm:mt-2 sm:w-80 etzan-card-solid p-4 z-40"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#172822]">التذكيرات النشطة</h3>
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen(false)
                    onOpenQuickAdd('reminder')
                  }}
                  className="text-xs font-semibold text-[#2d7a4f] hover:underline"
                >
                  + تذكير جديد
                </button>
              </div>
              {activeReminders.length === 0 ? (
                <p className="text-xs text-[#60726b] py-3 text-center">لا توجد تذكيرات نشطة الآن.</p>
              ) : (
                <ul className="space-y-2 max-h-64 overflow-y-auto">
                  {activeReminders.slice(0, 6).map((r) => (
                    <li
                      key={r.id}
                      className="rounded-xl border border-[#e7d4b0] bg-[#faf3e6]/70 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#172822]">{r.title}</span>
                        <span className="inline-flex items-center gap-1 text-[#694513] tabular-nums shrink-0">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatEpochTime(r.due, timezone)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => onSnoozeReminder(r, 15)}
                          className="px-2 py-1 rounded-lg bg-white border border-[#e7d4b0] text-[#694513] hover:bg-[#faf3e6] font-medium"
                        >
                          غفوة 15 د
                        </button>
                        <button
                          type="button"
                          onClick={() => onDismissReminder(r)}
                          className="px-2 py-1 rounded-lg bg-white border border-[#d5ddd8] text-[#424b50] hover:bg-[#f0f3f1] font-medium"
                        >
                          تجاهل
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
