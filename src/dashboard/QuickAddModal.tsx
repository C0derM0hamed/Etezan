import { useState, useEffect, type FormEvent } from 'react'
import { X, CalendarCheck2, Repeat, Bell, AlertCircle } from 'lucide-react'
import { api } from '../api'
import type { Habit, HabitMode, HabitType } from './types'
import { shiftDate } from './utils'

interface QuickAddModalProps {
  open: boolean
  initialTab: 'task' | 'habit' | 'reminder'
  date: string
  habits: Habit[]
  onClose: () => void
  onCreated: (message: string) => void
}

export function QuickAddModal({
  open,
  initialTab,
  date,
  habits,
  onClose,
  onCreated,
}: QuickAddModalProps) {
  const [tab, setTab] = useState<'task' | 'habit' | 'reminder'>(initialTab)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Task state
  const [taskTitle, setTaskTitle] = useState('')
  const [taskTime, setTaskTime] = useState('')
  const [taskDuration, setTaskDuration] = useState(45)
  const [taskKind, setTaskKind] = useState<'task' | 'fixed' | 'flex'>('task')
  const [taskPriority, setTaskPriority] = useState(0)
  const [taskRepeat, setTaskRepeat] = useState<'none' | 'daily' | 'weekly'>('none')
  const [taskAllowDowntime, setTaskAllowDowntime] = useState(false)
  const [taskHabitId, setTaskHabitId] = useState('')

  // Habit state
  const [habitTitle, setHabitTitle] = useState('')
  const [habitType, setHabitType] = useState<HabitType>('build')
  const [habitMode, setHabitMode] = useState<HabitMode>('boolean')
  const [habitTarget, setHabitTarget] = useState(1)
  const [habitUnit, setHabitUnit] = useState('')
  const [habitFrequency, setHabitFrequency] = useState<'daily' | 'weekly'>('daily')
  const [habitDurationDays, setHabitDurationDays] = useState<string>('')

  // Reminder state
  const [remTitle, setRemTitle] = useState('')
  const [remDate, setRemDate] = useState(date)
  const [remTime, setRemTime] = useState('20:00')
  const [remRepeat, setRemRepeat] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none')
  const [remOnlyIncomplete, setRemOnlyIncomplete] = useState(true)

  useEffect(() => {
    if (open) {
      setTab(initialTab)
      setRemDate(date)
      setError(null)
    }
  }, [open, initialTab, date])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  async function submitTask(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!taskTitle.trim()) {
      setError('أدخل عنوان المهمة أو النشاط.')
      return
    }
    setBusy(true)
    try {
      await api('/api/tasks', 'POST', {
        title: taskTitle.trim(),
        date,
        time: taskTime ? taskTime : null,
        duration: Number(taskDuration) || 30,
        kind: taskKind,
        priority: Number(taskPriority),
        repeat: taskRepeat,
        allowDowntime: taskKind === 'fixed' ? taskAllowDowntime : false,
        habitId: taskHabitId || null,
      })
      setTaskTitle('')
      setTaskTime('')
      setTaskPriority(0)
      setTaskHabitId('')
      onCreated('تمت إضافة النشاط بنجاح')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّرت إضافة النشاط')
    } finally {
      setBusy(false)
    }
  }

  async function submitHabit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!habitTitle.trim()) {
      setError('أدخل اسم العادة أو التحدي.')
      return
    }
    setBusy(true)
    try {
      const effectiveMode: HabitMode =
        habitType === 'abstain' ? 'abstinence' : habitMode
      const effectiveTarget =
        effectiveMode === 'abstinence'
          ? 0
          : effectiveMode === 'boolean'
            ? 1
            : Math.max(0, Number(habitTarget) || 1)

      const daysNum = Number(habitDurationDays)
      const endDate =
        daysNum > 0 ? shiftDate(date, daysNum - 1) : undefined

      await api('/api/domain/habits', 'POST', {
        title: habitTitle.trim(),
        type: habitType,
        startDate: date,
        ...(endDate ? { endDate } : {}),
        frequency: habitFrequency,
        mode: effectiveMode,
        target: effectiveTarget,
        ...(habitUnit.trim() ? { unit: habitUnit.trim() } : {}),
      })
      setHabitTitle('')
      setHabitUnit('')
      setHabitDurationDays('')
      onCreated('تمت إضافة العادة بنجاح')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّرت إضافة العادة')
    } finally {
      setBusy(false)
    }
  }

  async function submitReminder(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!remTitle.trim()) {
      setError('أدخل نص التذكير.')
      return
    }
    const dueMs = new Date(`${remDate}T${remTime}:00`).getTime()
    if (!Number.isFinite(dueMs)) {
      setError('تحقق من تاريخ ووقت التذكير.')
      return
    }
    setBusy(true)
    try {
      await api('/api/reminders', 'POST', {
        title: remTitle.trim(),
        due: dueMs,
        repeat: remRepeat,
        onlyIncomplete: remOnlyIncomplete,
      })
      setRemTitle('')
      onCreated('تم حفظ التذكير بنجاح')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إنشاء التذكير')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-[#0b231b]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="إضافة سريعة"
        className="relative z-10 w-full max-w-lg etzan-card-solid p-5 sm:p-6 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-[#172822]">إضافة سريعة</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-xl text-[#60726b] hover:bg-[#e2ebe3] hover:text-[#172822]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#eef3ef] mb-5">
          {[
            { id: 'task' as const, label: 'مهمة / وقت', icon: CalendarCheck2 },
            { id: 'habit' as const, label: 'عادة / تحدٍ', icon: Repeat },
            { id: 'reminder' as const, label: 'تذكير', icon: Bell },
          ].map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setTab(item.id)
                  setError(null)
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
                  active
                    ? 'bg-white text-[#172822] shadow-sm'
                    : 'text-[#435750] hover:text-[#172822]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-xl border border-[#f1c3be] bg-[#fdeceb] px-3.5 py-2.5 text-xs text-[#8b2017]"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'task' && (
          <form onSubmit={submitTask} className="space-y-3.5">
            <div>
              <label htmlFor="qa-task-title" className="block text-xs font-semibold text-[#172822] mb-1">
                العنوان
              </label>
              <input
                id="qa-task-title"
                type="text"
                autoFocus
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="مثال: مذاكرة البرمجة ساعتين"
                className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3.5 py-2.5 text-sm text-[#172822]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="qa-task-time" className="block text-xs font-semibold text-[#172822] mb-1">
                  وقت البدء (اختياري)
                </label>
                <input
                  id="qa-task-time"
                  type="time"
                  value={taskTime}
                  onChange={(e) => setTaskTime(e.target.value)}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-sm text-[#172822]"
                />
              </div>
              <div>
                <label htmlFor="qa-task-duration" className="block text-xs font-semibold text-[#172822] mb-1">
                  المدة (بالدقائق)
                </label>
                <input
                  id="qa-task-duration"
                  type="number"
                  min={5}
                  max={720}
                  value={taskDuration}
                  onChange={(e) => setTaskDuration(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-sm text-[#172822]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="qa-task-kind" className="block text-xs font-semibold text-[#172822] mb-1">
                  النوع
                </label>
                <select
                  id="qa-task-kind"
                  value={taskKind}
                  onChange={(e) => setTaskKind(e.target.value as 'task' | 'fixed' | 'flex')}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                >
                  <option value="task">مهمة</option>
                  <option value="fixed">التزام ثابت</option>
                  <option value="flex">كتلة مرنة</option>
                </select>
              </div>
              <div>
                <label htmlFor="qa-task-priority" className="block text-xs font-semibold text-[#172822] mb-1">
                  الأولوية
                </label>
                <select
                  id="qa-task-priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                >
                  <option value={0}>عادية</option>
                  <option value={3}>أولوية #1 (قصوى)</option>
                  <option value={2}>أولوية #2</option>
                  <option value={1}>أولوية #3</option>
                </select>
              </div>
              <div>
                <label htmlFor="qa-task-repeat" className="block text-xs font-semibold text-[#172822] mb-1">
                  التكرار
                </label>
                <select
                  id="qa-task-repeat"
                  value={taskRepeat}
                  onChange={(e) => setTaskRepeat(e.target.value as 'none' | 'daily' | 'weekly')}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                >
                  <option value="none">مرة واحدة</option>
                  <option value="daily">يوميًا</option>
                  <option value="weekly">أسبوعيًا</option>
                </select>
              </div>
            </div>

            {habits.length > 0 && (
              <div>
                <label htmlFor="qa-task-habit" className="block text-xs font-semibold text-[#172822] mb-1">
                  ربط بعادة (اختياري)
                </label>
                <select
                  id="qa-task-habit"
                  value={taskHabitId}
                  onChange={(e) => setTaskHabitId(e.target.value)}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
                >
                  <option value="">بدون ربط</option>
                  {habits
                    .filter((h) => h.state === 'active')
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.title}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {taskKind === 'fixed' && (
              <label className="flex items-center gap-2 text-xs text-[#435750] cursor-pointer">
                <input
                  type="checkbox"
                  checked={taskAllowDowntime}
                  onChange={(e) => setTaskAllowDowntime(e.target.checked)}
                  className="rounded border-[#174b3b]/30 accent-[#2d7a4f]"
                />
                <span>يسمح بتخصيص وقت مذاكرة فرعي داخل هذا الالتزام</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-[#d5ddd8] text-xs font-semibold text-[#435750] hover:bg-[#f0f3f1]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {busy ? 'جارٍ الحفظ...' : 'إضافة النشاط'}
              </button>
            </div>
          </form>
        )}

        {tab === 'habit' && (
          <form onSubmit={submitHabit} className="space-y-3.5">
            <div>
              <label htmlFor="qa-habit-title" className="block text-xs font-semibold text-[#172822] mb-1">
                اسم العادة أو التحدي
              </label>
              <input
                id="qa-habit-title"
                type="text"
                autoFocus
                required
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                placeholder="مثال: ورد القرآن اليومي / تقليل الهاتف"
                className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3.5 py-2.5 text-sm text-[#172822]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="qa-habit-type" className="block text-xs font-semibold text-[#172822] mb-1">
                  نوع العادة
                </label>
                <select
                  id="qa-habit-type"
                  value={habitType}
                  onChange={(e) => {
                    const next = e.target.value as HabitType
                    setHabitType(next)
                    if (next === 'abstain') {
                      setHabitMode('abstinence')
                      setHabitTarget(0)
                    } else if (next === 'reduce') {
                      setHabitMode('upper')
                      setHabitTarget(30)
                      setHabitUnit('دقيقة')
                    } else if (next === 'challenge') {
                      setHabitDurationDays('7')
                    }
                  }}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
                >
                  <option value="build">بناء عادة إيجابية</option>
                  <option value="maintain">الحفاظ على عادة</option>
                  <option value="challenge">تحدٍ مؤقت (مثلاً 7 أيام)</option>
                  <option value="reduce">تقليل سلوك غير مرغوب</option>
                  <option value="abstain">الامتناع عن سلوك</option>
                </select>
              </div>
              <div>
                <label htmlFor="qa-habit-freq" className="block text-xs font-semibold text-[#172822] mb-1">
                  التكرار
                </label>
                <select
                  id="qa-habit-freq"
                  value={habitFrequency}
                  onChange={(e) => setHabitFrequency(e.target.value as 'daily' | 'weekly')}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
                >
                  <option value="daily">يومي</option>
                  <option value="weekly">أسبوعي</option>
                </select>
              </div>
            </div>

            {habitType !== 'abstain' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="qa-habit-mode" className="block text-xs font-semibold text-[#172822] mb-1">
                    طريقة القياس
                  </label>
                  <select
                    id="qa-habit-mode"
                    value={habitMode}
                    onChange={(e) => setHabitMode(e.target.value as HabitMode)}
                    className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                  >
                    <option value="boolean">تم / لم يتم</option>
                    <option value="minutes">دقائق</option>
                    <option value="quantity">كمية / عدد</option>
                    <option value="upper">حد أقصى</option>
                  </select>
                </div>
                {habitMode !== 'boolean' && (
                  <>
                    <div>
                      <label htmlFor="qa-habit-target" className="block text-xs font-semibold text-[#172822] mb-1">
                        الهدف
                      </label>
                      <input
                        id="qa-habit-target"
                        type="number"
                        min={0}
                        value={habitTarget}
                        onChange={(e) => setHabitTarget(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                      />
                    </div>
                    <div>
                      <label htmlFor="qa-habit-unit" className="block text-xs font-semibold text-[#172822] mb-1">
                        الوحدة
                      </label>
                      <input
                        id="qa-habit-unit"
                        type="text"
                        value={habitUnit}
                        onChange={(e) => setHabitUnit(e.target.value)}
                        placeholder="دقيقة / صفحة"
                        className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-2.5 py-2 text-xs text-[#172822]"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            <div>
              <label htmlFor="qa-habit-days" className="block text-xs font-semibold text-[#172822] mb-1">
                مدة اختيارية بالأيام (مثلاً 7 أو 30 يومًا — اتركه فارغًا للاستمرار)
              </label>
              <input
                id="qa-habit-days"
                type="number"
                min={1}
                max={365}
                value={habitDurationDays}
                onChange={(e) => setHabitDurationDays(e.target.value)}
                placeholder="اختياري: 7"
                className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-[#d5ddd8] text-xs font-semibold text-[#435750] hover:bg-[#f0f3f1]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {busy ? 'جارٍ الحفظ...' : 'إضافة العادة'}
              </button>
            </div>
          </form>
        )}

        {tab === 'reminder' && (
          <form onSubmit={submitReminder} className="space-y-3.5">
            <div>
              <label htmlFor="qa-rem-title" className="block text-xs font-semibold text-[#172822] mb-1">
                عنوان التذكير
              </label>
              <input
                id="qa-rem-title"
                type="text"
                autoFocus
                required
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                placeholder="مثال: بدء جلسة مذاكرة البرمجة"
                className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3.5 py-2.5 text-sm text-[#172822]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="qa-rem-date" className="block text-xs font-semibold text-[#172822] mb-1">
                  التاريخ
                </label>
                <input
                  id="qa-rem-date"
                  type="date"
                  required
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-sm text-[#172822]"
                />
              </div>
              <div>
                <label htmlFor="qa-rem-time" className="block text-xs font-semibold text-[#172822] mb-1">
                  الوقت
                </label>
                <input
                  id="qa-rem-time"
                  type="time"
                  required
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-sm text-[#172822]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qa-rem-repeat" className="block text-xs font-semibold text-[#172822] mb-1">
                التكرار
              </label>
              <select
                id="qa-rem-repeat"
                value={remRepeat}
                onChange={(e) => setRemRepeat(e.target.value as 'none' | 'daily' | 'weekly' | 'monthly')}
                className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
              >
                <option value="none">مرة واحدة</option>
                <option value="daily">يوميًا</option>
                <option value="weekly">أسبوعيًا</option>
                <option value="monthly">شهريًا</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#435750] cursor-pointer">
              <input
                type="checkbox"
                checked={remOnlyIncomplete}
                onChange={(e) => setRemOnlyIncomplete(e.target.checked)}
                className="rounded border-[#174b3b]/30 accent-[#2d7a4f]"
              />
              <span>عدم الإرسال إذا كان النشاط المرتبط مكتملًا بالفعل</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-[#d5ddd8] text-xs font-semibold text-[#435750] hover:bg-[#f0f3f1]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {busy ? 'جارٍ الحفظ...' : 'حفظ التذكير'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
