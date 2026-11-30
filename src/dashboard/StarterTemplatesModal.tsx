import { useState, useEffect } from 'react'
import { X, Check, Sparkles, AlertCircle } from 'lucide-react'
import { api } from '../api'
import { shiftDate } from './utils'

interface TemplateItem {
  id: string
  category: 'task' | 'habit'
  selected: boolean
  title: string
  subtitle: string
  payload: Record<string, unknown>
}

interface StarterTemplatesModalProps {
  open: boolean
  date: string
  onClose: () => void
  onApplied: (count: number) => void
}

function buildInitialTemplates(date: string): TemplateItem[] {
  return [
    {
      id: 'work-block',
      category: 'task',
      selected: true,
      title: 'العمل الحكومي (مع إتاحة وقت المذاكرة المسموح)',
      subtitle: '08:00 ص – 02:00 م · التزام ثابت متكرر يوميًا',
      payload: {
        title: 'العمل الحكومي',
        date,
        time: '08:00',
        duration: 360,
        kind: 'fixed',
        priority: 0,
        repeat: 'daily',
        allowDowntime: true,
      },
    },
    {
      id: 'quran-habit',
      category: 'habit',
      selected: true,
      title: 'ورد القرآن والمراجعة اليومية',
      subtitle: 'عادة إيجابية يومية · بناء روتين ثابت',
      payload: {
        title: 'ورد القرآن والمراجعة',
        type: 'build',
        startDate: date,
        frequency: 'daily',
        mode: 'boolean',
        target: 1,
      },
    },
    {
      id: 'coding-habit',
      category: 'habit',
      selected: true,
      title: 'مذاكرة البرمجة والتطبيق المستقل',
      subtitle: 'هدف يومي: 90 دقيقة (قابل للتعديل لاحقًا)',
      payload: {
        title: 'مذاكرة البرمجة',
        type: 'build',
        startDate: date,
        frequency: 'daily',
        mode: 'minutes',
        target: 90,
        unit: 'دقيقة',
      },
    },
    {
      id: 'gym-habit',
      category: 'habit',
      selected: true,
      title: 'النشاط البدني / الجيم',
      subtitle: 'هدف أسبوعي: 3 جلسات أسبوعيًا',
      payload: {
        title: 'الجيم والنشاط البدني',
        type: 'build',
        startDate: date,
        frequency: 'weekly',
        mode: 'frequency',
        target: 3,
        unit: 'جلسات',
      },
    },
    {
      id: 'sleep-habit',
      category: 'habit',
      selected: true,
      title: 'الالتزام بموعد النوم المنتظم',
      subtitle: 'عادة إيجابية يومية · نوم مبكر ومنتظم',
      payload: {
        title: 'النوم في موعد منتظم',
        type: 'build',
        startDate: date,
        frequency: 'daily',
        mode: 'boolean',
        target: 1,
      },
    },
    {
      id: 'phone-challenge',
      category: 'habit',
      selected: true,
      title: 'تحدي تقليل استخدام الهاتف غير الضروري (7 أيام)',
      subtitle: 'تحدٍ مؤقت لمدة 7 أيام · المكالمات الضرورية مسموحة',
      payload: {
        title: 'تحدي تقليل الهاتف غير الضروري',
        type: 'challenge',
        startDate: date,
        endDate: shiftDate(date, 6),
        frequency: 'daily',
        mode: 'upper',
        target: 30,
        unit: 'دقيقة',
      },
    },
    {
      id: 'family-block',
      category: 'task',
      selected: false,
      title: 'وقت عائلي وشخصي وراحة',
      subtitle: '08:00 م · كتلة مرنة لمدة ساعة',
      payload: {
        title: 'وقت شخصي وعائلي',
        date,
        time: '20:00',
        duration: 60,
        kind: 'flex',
        priority: 0,
        repeat: 'daily',
      },
    },
  ]
}

export function StarterTemplatesModal({
  open,
  date,
  onClose,
  onApplied,
}: StarterTemplatesModalProps) {
  const [items, setItems] = useState<TemplateItem[]>(() => buildInitialTemplates(date))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setItems(buildInitialTemplates(date))
      setError(null)
    }
  }, [open, date])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const selectedItems = items.filter((item) => item.selected)

  async function applyTemplates() {
    if (selectedItems.length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError(null)
    let created = 0
    try {
      for (const item of selectedItems) {
        if (item.category === 'task') {
          await api('/api/tasks', 'POST', item.payload)
        } else {
          await api('/api/domain/habits', 'POST', item.payload)
        }
        created++
      }
      onApplied(created)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذّر إنشاء بعض القوالب. يمكنك تعديلها لاحقًا من الجدول أو العادات.'
      )
      if (created > 0) onApplied(created)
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
        aria-label="قوالب البداية الاختيارية"
        className="relative z-10 w-full max-w-xl etzan-card-solid p-6 max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-[#ebf5ee] border border-[#c5e0cd] text-[#1c4a32] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#172822]">قوالب البداية الاختيارية</h2>
              <p className="text-xs text-[#60726b]">
                اختر ما يناسب يومك فقط — لا تُضاف أي سجلات تاريخية وهمية ويمكنك تعديل أو حذف كل عنصر لاحقًا.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-xl text-[#60726b] hover:bg-[#e2ebe3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-xl border border-[#f1c3be] bg-[#fdeceb] px-3.5 py-2.5 text-xs text-[#8b2017]"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <ul className="space-y-2 my-4">
          {items.map((item) => (
            <li key={item.id}>
              <label
                className={`flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition ${
                  item.selected
                    ? 'bg-[#ebf5ee]/70 border-[#c5e0cd]'
                    : 'bg-white border-[#d5ddd8] hover:bg-[#f4f8f5]'
                }`}
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                    item.selected
                      ? 'bg-[#2d7a4f] border-[#2d7a4f] text-white'
                      : 'bg-white border-[#8fa29a]'
                  }`}
                >
                  {item.selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                </span>
                <input
                  type="checkbox"
                  checked={item.selected}
                  onChange={() =>
                    setItems((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, selected: !x.selected } : x))
                    )
                  }
                  className="sr-only"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#172822]">{item.title}</div>
                  <div className="text-xs text-[#60726b] mt-0.5">{item.subtitle}</div>
                </div>
              </label>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#174b3b]/10">
          <span className="text-xs text-[#60726b]">
            تم اختيار {selectedItems.length} من {items.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#d5ddd8] text-xs font-semibold text-[#435750] hover:bg-[#f0f3f1]"
            >
              تخطي الآن
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={applyTemplates}
              className="px-5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white text-xs font-semibold"
            >
              {busy ? 'جارٍ الإعداد...' : `اعتماد المختار (${selectedItems.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
