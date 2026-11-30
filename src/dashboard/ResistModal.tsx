import { useState, useEffect } from 'react'
import { ShieldAlert, X, Timer, CheckCircle2, Sparkles } from 'lucide-react'
import { api } from '../api'
import type { Habit, ResistResult } from './types'
import { formatTimerClock, isUnwantedHabit } from './utils'

const TRIGGERS = [
  { id: 'boredom', label: 'ملل أو فراغ' },
  { id: 'stress', label: 'توتر أو ضغط' },
  { id: 'fatigue', label: 'إرهاق أو نعاس' },
  { id: 'avoidance', label: 'تسويف أو تهرّب من مهمة' },
  { id: 'other', label: 'سبب آخر' },
] as const

const LOCAL_FALLBACK_COPING: Record<string, string> = {
  boredom: 'أجّل التصرف خمس دقائق واختر نشاطًا قصيرًا مثل المشي أو قراءة صفحة.',
  stress: 'ابتعد عن المحفّز لدقائق وانتقل إلى مكان أهدأ، ثم اختر خطوة بسيطة.',
  fatigue: 'خذ استراحة قصيرة وأبعد المشتّت حتى تنتهي الاستراحة.',
  avoidance: 'ابدأ بدقيقتين من أصغر خطوة في المهمة، ثم قيّم رغبتك مرة أخرى.',
  other: 'أبعد المحفّز واختر بديلًا لخمس دقائق، ثم سجّل ما ساعدك.',
}

interface ResistModalProps {
  open: boolean
  habits: Habit[]
  onClose: () => void
  onLogged?: () => void
}

export function ResistModal({ open, habits, onClose, onLogged }: ResistModalProps) {
  const unwantedHabits = habits.filter((h) => h.state === 'active' && isUnwantedHabit(h))
  const [trigger, setTrigger] = useState<(typeof TRIGGERS)[number]['id']>('boredom')
  const [habitId, setHabitId] = useState('')
  const [intensity, setIntensity] = useState(6)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ResistResult | null>(null)
  const [countdown, setCountdown] = useState<number | null>(null)

  useEffect(() => {
    if (!open) {
      setResult(null)
      setCountdown(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (countdown === null || countdown <= 0) return
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev !== null && prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [countdown])

  if (!open) return null

  async function requestStrategy() {
    setBusy(true)
    try {
      const res = await api<{ data: ResistResult }>('/api/domain/resist', 'POST', {
        trigger,
        intensity,
        ...(habitId ? { habitId } : {}),
      })
      setResult(res.data)
      if (habitId && onLogged) onLogged()
    } catch {
      // Deterministic local coping guidance works even offline without AI
      setResult({
        strategy: LOCAL_FALLBACK_COPING[trigger] ?? LOCAL_FALLBACK_COPING.other,
        checkInMinutes: 5,
      })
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
        aria-label="ساعدني أقاوم العادة"
        className="relative z-10 w-full max-w-md etzan-card-solid p-6"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-[#faefec] border border-[#e8cdc5] text-[#743427] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#172822]">ساعدني أقاوم العادة</h2>
              <p className="text-xs text-[#60726b]">
                دعم فوري محلي بدون إرسال أي بيانات خاصة إلى الذكاء الاصطناعي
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

        {!result ? (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-[#172822] mb-2">ما المحفّز الآن؟</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TRIGGERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTrigger(item.id)}
                    className={`text-right px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition ${
                      trigger === item.id
                        ? 'bg-[#faefec] border-[#b87565] text-[#743427]'
                        : 'bg-white border-[#d5ddd8] text-[#435750] hover:bg-[#f4f8f5]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {unwantedHabits.length > 0 && (
              <div>
                <label htmlFor="resist-habit" className="block text-xs font-semibold text-[#172822] mb-1">
                  ربط بسلوك محدد (اختياري)
                </label>
                <select
                  id="resist-habit"
                  value={habitId}
                  onChange={(e) => setHabitId(e.target.value)}
                  className="w-full rounded-xl border border-[#174b3b]/18 bg-white px-3 py-2 text-xs text-[#172822]"
                >
                  <option value="">بدون تحديد</option>
                  {unwantedHabits.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="resist-intensity" className="font-semibold text-[#172822]">
                  شدة الرغبة الآن (اختياري)
                </label>
                <span className="font-bold text-[#743427] tabular-nums">{intensity} / 10</span>
              </div>
              <input
                id="resist-intensity"
                type="range"
                min={0}
                max={10}
                value={intensity}
                onChange={(e) => setIntensity(Number(e.target.value))}
                className="w-full accent-[#b87565]"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={requestStrategy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white text-sm font-semibold transition"
            >
              {busy ? 'جارٍ تجهيز الخطوة...' : 'اقترح خطوة عملية الآن'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#ebf5ee] border border-[#c5e0cd] p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c4a32] mb-1.5">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>الخطوة العملية المقترحة الآن</span>
              </div>
              <p className="text-sm font-medium text-[#172822] leading-relaxed">{result.strategy}</p>
            </div>

            {countdown === null ? (
              <button
                type="button"
                onClick={() => setCountdown((result.checkInMinutes || 5) * 60)}
                className="w-full py-2.5 px-4 rounded-xl border border-[#c5daec] bg-[#edf4fa] hover:bg-[#e1eef8] text-[#1f486b] text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Timer className="w-4 h-4" aria-hidden="true" />
                <span>ابدأ تأجيلًا مؤقتًا ({result.checkInMinutes || 5} دقائق)</span>
              </button>
            ) : countdown > 0 ? (
              <div className="rounded-2xl bg-[#edf4fa] border border-[#c5daec] p-4 text-center">
                <p className="text-xs font-semibold text-[#1f486b] mb-1">
                  أنت تؤجّل الرغبة الآن — دع الموجة تمر بهدوء
                </p>
                <div className="text-3xl font-bold text-[#1f486b] tabular-nums">
                  {formatTimerClock(countdown)}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#ebf5ee] border border-[#c5e0cd] p-4 flex items-center gap-2.5 text-sm font-semibold text-[#1c4a32]">
                <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>انتهت مدة التأجيل. كيف تشعر الآن؟ حتى مقاومة واحدة قصيرة تُعد تقدّمًا حقيقيًا.</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setResult(null)
                  setCountdown(null)
                }}
                className="text-xs font-semibold text-[#435750] hover:underline"
              >
                اختيار محفّز آخر
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-[#17513e] hover:bg-[#124232] text-white text-xs font-semibold"
              >
                تم، سأعود ليومي
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
