import React, { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  Clock,
  Database,
  Download,
  KeyRound,
  LogOut,
  Mail,
  Pause,
  Play,
  Plus,
  Send,
  Shield,
  XCircle,
} from 'lucide-react'
import { api } from '../api'
import type { AuthUser, Reminder } from '../dashboard/types'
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
  formatEpochDateTime,
  getErrorMessage,
  localDateClockToEpochMs,
} from './shared'

interface SettingsPayload {
  timezone: string
  recipient: string
  quietStart: string
  quietEnd: string
  disabledCategories: string[]
  emailStatus: 'not_configured' | 'configured' | 'connected' | 'error'
}

interface DeliveryRecord {
  id: string
  reminderId: string
  status: string
  attempts: number
  due: number
  sentAt: number | null
}

interface AiStatusPayload {
  status: 'not_configured' | 'unverified' | 'connected' | 'quota_exhausted' | 'error'
  model: string | null
  usage: { used: number; limit: number; resetsAt: string }
}

const TIMEZONES = [
  'Africa/Cairo',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Asia/Kuwait',
  'Asia/Amman',
  'Europe/London',
  'UTC',
]

const CATEGORIES = [
  { id: 'general', label: 'عام' },
  { id: 'tasks', label: 'المهام والجدول' },
  { id: 'habits', label: 'العادات' },
  { id: 'quran', label: 'القرآن الكريم' },
  { id: 'study', label: 'الدراسة والبرمجة' },
  { id: 'health', label: 'الصحة والنوم' },
]

const EMAIL_STATUS_LABEL: Record<
  SettingsPayload['emailStatus'],
  { label: string; tone: 'positive' | 'neutral' | 'schedule' | 'danger' }
> = {
  not_configured: { label: 'غير مُعدّ', tone: 'neutral' },
  configured: { label: 'مُعدّ (بانتظار اختبار فعلي)', tone: 'schedule' },
  connected: { label: 'متصل ومختبر', tone: 'positive' },
  error: { label: 'خطأ في الإرسال الأخير', tone: 'danger' },
}

export default function SettingsPage({ date }: { date: string }) {
  const [me, setMe] = useState<AuthUser | null>(null)
  const [settings, setSettings] = useState<SettingsPayload | null>(null)
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([])
  const [aiStatus, setAiStatus] = useState<AiStatusPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Preferences form
  const [timezone, setTimezone] = useState('Africa/Cairo')
  const [quietStart, setQuietStart] = useState('22:00')
  const [quietEnd, setQuietEnd] = useState('07:00')
  const [disabledCategories, setDisabledCategories] = useState<string[]>([])

  // Recipient update
  const [recipient, setRecipient] = useState('')
  const [recipientPassword, setRecipientPassword] = useState('')

  // Password change
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  // New reminder form
  const [remTitle, setRemTitle] = useState('')
  const [remDate, setRemDate] = useState(date)
  const [remClock, setRemClock] = useState('19:00')
  const [remRepeat, setRemRepeat] = useState<Reminder['repeat']>('none')
  const [remCategory, setRemCategory] = useState('general')
  const [remOnlyIncomplete, setRemOnlyIncomplete] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [meRes, setRes, remRes, delRes, aiRes] = await Promise.all([
        api<AuthUser>('/api/auth/me'),
        api<SettingsPayload>('/api/settings'),
        api<Reminder[]>('/api/reminders'),
        api<DeliveryRecord[]>('/api/deliveries'),
        api<AiStatusPayload>('/api/ai/status').catch(() => null),
      ])
      setMe(meRes)
      setSettings(setRes)
      setTimezone(setRes.timezone)
      setQuietStart(setRes.quietStart)
      setQuietEnd(setRes.quietEnd)
      setDisabledCategories(setRes.disabledCategories ?? [])
      setRecipient(setRes.recipient ?? '')
      setReminders(remRes)
      setDeliveries(delRes)
      setAiStatus(aiRes)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault()
    setBanner(null)
    try {
      const updated = await api<SettingsPayload>('/api/settings', 'PATCH', {
        timezone,
        quietStart,
        quietEnd,
        disabledCategories,
      })
      setSettings(updated)
      setBanner({ tone: 'success', message: 'تم حفظ التفضيلات وساعات الهدوء' })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleUpdateRecipient(e: React.FormEvent) {
    e.preventDefault()
    if (!recipient.trim() || !recipientPassword) {
      setBanner({ tone: 'error', message: 'أدخل البريد المستلم وكلمة المرور الحالية للتأكيد' })
      return
    }
    setBanner(null)
    try {
      const updated = await api<SettingsPayload>('/api/settings', 'PATCH', {
        recipient: recipient.trim(),
        currentPassword: recipientPassword,
      })
      setSettings(updated)
      setRecipientPassword('')
      setBanner({ tone: 'success', message: 'تم تحديث بريد استقبال التذكيرات' })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleTestEmail() {
    setBanner(null)
    try {
      await api('/api/email/test', 'POST', {})
      setBanner({
        tone: 'info',
        message: 'تم وضع رسالة اختبار في طابور الإرسال ليتم تسليمها عبر المشغّل المجدول.',
      })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    if (newPassword.length < 14) {
      setBanner({ tone: 'error', message: 'كلمة المرور الجديدة يجب أن لا تقل عن 14 حرفًا' })
      return
    }
    if (newPassword !== confirmPassword) {
      setBanner({ tone: 'error', message: 'تأكيد كلمة المرور غير مطابق' })
      return
    }
    setBanner(null)
    try {
      await api('/api/auth/password', 'POST', {
        currentPassword,
        password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setBanner({
        tone: 'success',
        message: 'تم تغيير كلمة المرور وإنهاء الجلسات الأخرى. قد يُطلب منك تسجيل الدخول مجددًا.',
      })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleLogout() {
    try {
      await api('/api/auth/logout', 'POST', {})
      window.location.reload()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault()
    if (!remTitle.trim()) return
    setBanner(null)
    try {
      const due = localDateClockToEpochMs(remDate, remClock, timezone)
      await api('/api/reminders', 'POST', {
        title: remTitle.trim(),
        due,
        repeat: remRepeat,
        category: remCategory,
        onlyIncomplete: remOnlyIncomplete,
      })
      setRemTitle('')
      setBanner({ tone: 'success', message: 'تمت جدولة التذكير' })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleReminderPatch(id: string, body: Record<string, unknown>) {
    try {
      await api(`/api/reminders/${id}`, 'PATCH', body)
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDownloadCsv() {
    setBanner(null)
    try {
      const data = await api<{ exportedAt: string; records: Record<string, Record<string, unknown>[]> }>('/api/export')
      const rows: string[] = ['table,id,summary']
      for (const [table, items] of Object.entries(data.records || {})) {
        for (const item of items) {
          const id = String(item.id ?? '')
          const summary = JSON.stringify(item).replace(/"/g, '""')
          rows.push(`"${table}","${id}","${summary}"`)
        }
      }
      const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'etzan-export.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  function toggleCategory(catId: string) {
    setDisabledCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    )
  }

  const emailMeta = settings ? EMAIL_STATUS_LABEL[settings.emailStatus] : EMAIL_STATUS_LABEL.not_configured

  return (
    <div className="space-y-5">
      <PageHeader
        title="الإعدادات والأمان والتذكيرات"
        subtitle="إدارة الحساب الخاص، التوقيت، ساعات الهدوء، البريد، التذكيرات، والنسخ الاحتياطي."
        actions={
          <button type="button" onClick={handleLogout} className={BTN_DANGER}>
            <LogOut className="h-4 w-4" />
            تسجيل الخروج
          </button>
        }
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {loading ? (
        <Card>
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">جارٍ تحميل الإعدادات...</p>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Preferences & Quiet Hours */}
          <Card className="lg:col-span-6">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Clock className="h-4 w-4 text-[var(--sem-schedule-text)]" />
              المنطقة الزمنية وساعات الهدوء
            </h2>
            <form onSubmit={handleSavePreferences} className="space-y-3">
              <div>
                <label className={LABEL_CLASS} htmlFor="set-tz">
                  المنطقة الزمنية (IANA)
                </label>
                <select
                  id="set-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {TIMEZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={LABEL_CLASS} htmlFor="set-qs">
                    بداية ساعات الهدوء
                  </label>
                  <input
                    id="set-qs"
                    type="time"
                    value={quietStart}
                    onChange={(e) => setQuietStart(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="set-qe">
                    نهاية ساعات الهدوء
                  </label>
                  <input
                    id="set-qe"
                    type="time"
                    value={quietEnd}
                    onChange={(e) => setQuietEnd(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <span className={LABEL_CLASS}>إيقاف فئات التذكيرات (اختياري)</span>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => {
                    const disabled = disabledCategories.includes(c.id)
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCategory(c.id)}
                        className={`rounded-xl border px-3 py-1 text-xs ${
                          disabled
                            ? 'border-[var(--sem-unwanted-border)] bg-[var(--sem-unwanted-surface)] text-[var(--sem-unwanted-text)]'
                            : 'border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] text-[var(--sem-positive-text)]'
                        }`}
                      >
                        {c.label}: {disabled ? 'معطّل' : 'مفعّل'}
                      </button>
                    )
                  })}
                </div>
              </div>
              <button type="submit" className={BTN_PRIMARY}>
                حفظ التفضيلات
              </button>
            </form>
          </Card>

          {/* Email Provider & Recipient */}
          <Card className="lg:col-span-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <Mail className="h-4 w-4 text-[var(--sem-reminder-text)]" />
                البريد الإلكتروني وحالة الإرسال
              </h2>
              <SemanticBadge tone={emailMeta.tone}>{emailMeta.label}</SemanticBadge>
            </div>
            <p className="mb-3 text-xs text-[var(--text-muted)]">
              لا تُكشف أسرار البريد في الواجهة. الرسائل المرسلة تستخدم نصوصًا عامة لحماية خصوصية عاداتك.
            </p>
            <form onSubmit={handleUpdateRecipient} className="space-y-3">
              <div>
                <label className={LABEL_CLASS} htmlFor="set-rec">
                  بريد استقبال التذكيرات
                </label>
                <input
                  id="set-rec"
                  type="email"
                  dir="ltr"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="alerts@example.com"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="set-rec-pass">
                  كلمة المرور الحالية (مطلوبة لتغيير المستلم)
                </label>
                <input
                  id="set-rec-pass"
                  type="password"
                  value={recipientPassword}
                  onChange={(e) => setRecipientPassword(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={BTN_PRIMARY}>
                  تحديث بريد التذكيرات
                </button>
                <button type="button" onClick={handleTestEmail} className={BTN_SECONDARY}>
                  <Send className="h-4 w-4" />
                  إرسال بريد اختباري
                </button>
              </div>
            </form>
          </Card>

          {/* Reminders & Delivery History */}
          <Card className="lg:col-span-7">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <Bell className="h-4 w-4 text-[var(--sem-reminder-text)]" />
              التذكيرات المجدولة ({reminders.length})
            </h2>
            <form onSubmit={handleCreateReminder} className="mb-4 grid gap-2 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className={LABEL_CLASS} htmlFor="rem-title">
                  عنوان التذكير
                </label>
                <input
                  id="rem-title"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="مثال: مراجعة تحدي الهاتف المسائية"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="rem-date">
                  التاريخ
                </label>
                <input
                  id="rem-date"
                  type="date"
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="rem-time">
                  الوقت
                </label>
                <input
                  id="rem-time"
                  type="time"
                  value={remClock}
                  onChange={(e) => setRemClock(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="rem-repeat">
                  التكرار
                </label>
                <select
                  id="rem-repeat"
                  value={remRepeat}
                  onChange={(e) => setRemRepeat(e.target.value as Reminder['repeat'])}
                  className={INPUT_CLASS}
                >
                  <option value="none">مرة واحدة</option>
                  <option value="daily">يومي</option>
                  <option value="weekly">أسبوعي</option>
                  <option value="monthly">شهري</option>
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS} htmlFor="rem-cat">
                  الفئة
                </label>
                <select
                  id="rem-cat"
                  value={remCategory}
                  onChange={(e) => setRemCategory(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 pt-4 sm:col-span-2">
                <input
                  id="rem-inc"
                  type="checkbox"
                  checked={remOnlyIncomplete}
                  onChange={(e) => setRemOnlyIncomplete(e.target.checked)}
                  className="h-4 w-4 accent-[#164a39]"
                />
                <label htmlFor="rem-inc" className="text-xs text-[var(--text-primary)]">
                  لا ترسل التذكير إذا اكتمل النشاط المرتبط
                </label>
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <button type="submit" className={BTN_PRIMARY}>
                  <Plus className="h-4 w-4" /> إضافة تذكير
                </button>
              </div>
            </form>

            {reminders.length === 0 ? (
              <EmptyState
                title="لا توجد تذكيرات"
                description="أضف تذكيرًا مجدولاً للعمل حتى عند إغلاق المتصفح."
              />
            ) : (
              <ul className="space-y-2">
                {reminders.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-white p-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[var(--text-primary)]">{r.title}</span>
                      <p className="text-[var(--text-muted)]">
                        {formatEpochDateTime(r.due, timezone)} · {r.repeat} · {r.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleReminderPatch(r.id, { due: Date.now() + 15 * 60_000 })
                        }
                        className="rounded-lg border border-[var(--border-subtle)] px-2 py-1"
                      >
                        غفوة 15 د
                      </button>
                      {r.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleReminderPatch(r.id, { status: 'paused' })}
                          className="rounded-lg border border-[var(--border-subtle)] p-1"
                          aria-label={`إيقاف تذكير ${r.title}`}
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReminderPatch(r.id, { status: 'active' })}
                          className="rounded-lg border border-[var(--border-subtle)] p-1 text-[var(--sem-positive-text)]"
                          aria-label={`تفعيل تذكير ${r.title}`}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleReminderPatch(r.id, { status: 'dismissed' })}
                        className="rounded-lg border border-[var(--sem-danger-border)] p-1 text-[var(--sem-danger-text)]"
                        aria-label={`إلغاء تذكير ${r.title}`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {deliveries.length > 0 && (
              <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
                <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">
                  سجل محاولات التسليم (تعني «sent» قبول المزوّد للرسالة)
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {deliveries.slice(0, 10).map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-1.5"
                    >
                      <span>{formatEpochDateTime(d.due, timezone)}</span>
                      <span>
                        الحالة: <strong>{d.status}</strong> (محاولات: {d.attempts})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {/* Account Password + Export & Backup */}
          <div className="space-y-5 lg:col-span-5">
            <Card>
              <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <KeyRound className="h-4 w-4 text-[var(--sem-positive-text)]" />
                الحساب وكلمة المرور
              </h2>
              <p className="mb-3 text-xs text-[var(--text-muted)]" dir="ltr">
                {me?.email}
              </p>
              <form onSubmit={handleChangePassword} className="space-y-2.5">
                <div>
                  <label className={LABEL_CLASS} htmlFor="pw-cur">
                    كلمة المرور الحالية
                  </label>
                  <input
                    id="pw-cur"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="pw-new">
                    كلمة المرور الجديدة (14 حرفًا فأكثر)
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    required
                    minLength={14}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="pw-conf">
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <input
                    id="pw-conf"
                    type="password"
                    required
                    minLength={14}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <button type="submit" className={BTN_PRIMARY}>
                  تغيير كلمة المرور
                </button>
              </form>
            </Card>

            <Card>
              <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
                <Database className="h-4 w-4 text-[var(--sem-schedule-text)]" />
                التصدير والنسخ الاحتياطي وملكية البيانات
              </h2>
              {aiStatus && (
                <p className="mb-2 text-xs text-[var(--text-secondary)]">
                  حالة الذكاء الاصطناعي: <strong>{aiStatus.status}</strong>
                  {aiStatus.model ? ` (${aiStatus.model})` : ''} · استخدام اليوم: {aiStatus.usage.used}/
                  {aiStatus.usage.limit}
                </p>
              )}
              <p className="mb-3 text-xs text-[var(--text-muted)]">
                <Shield className="inline h-3.5 w-3.5" /> قاعدة بيانات D1 مستضافة على Cloudflare وليست محلية فقط على جهازك. احتفظ بنسخة احتياطية دورية.
              </p>
              <div className="flex flex-wrap gap-2">
                <a href="/api/export" download="etzan-export.json" className={BTN_PRIMARY}>
                  <Download className="h-4 w-4" />
                  تصدير JSON الكامل
                </a>
                <button type="button" onClick={handleDownloadCsv} className={BTN_SECONDARY}>
                  <Download className="h-4 w-4" />
                  تصدير CSV
                </button>
              </div>
              <div className="mt-3 rounded-xl bg-[var(--surface-subtle)] p-3 text-[11px] text-[var(--text-secondary)]" dir="ltr">
                <p className="mb-1 font-semibold" dir="rtl">
                  أوامر النسخ الاحتياطي والاستعادة لقاعدة D1:
                </p>
                <code>npx wrangler d1 export etzan-production --remote --output=backup.sql</code>
                <br />
                <code>npx wrangler d1 execute etzan-production --remote --file=backup.sql</code>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
