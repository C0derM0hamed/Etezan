import React, { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Bot,
  Check,
  Download,
  History,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react'
import { api } from '../api'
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
  getErrorMessage,
} from './shared'

type ProviderStatus = 'not_configured' | 'unverified' | 'connected' | 'quota_exhausted' | 'error'

interface AiStatusResponse {
  status: ProviderStatus
  model: string | null
  usage: { used: number; limit: number; resetsAt: string }
}

interface StudyPlanItem {
  title: string
  date: string
  duration: number
}

interface Proposal {
  id: string
  action: string
  preview: string
  state: 'pending' | 'applying' | 'applied' | 'undone' | 'failed'
  expiresAt: number
  undoable: boolean
  recoverable?: boolean
  items?: StudyPlanItem[]
  revision?: number
}

interface ChatResponse {
  reply: string
  source: 'gemini' | 'local'
  proposal: Proposal | null
  providerStatus: ProviderStatus
}

type MemoryKind =
  | 'preference'
  | 'availability'
  | 'goal'
  | 'routine'
  | 'skill'
  | 'constraint'
  | 'progress'

interface MemoryEntry {
  id: string
  kind: MemoryKind
  text: string
  visibility: 'private' | 'summary'
  updatedAt: number
}

interface ChatItem {
  id: string
  role: 'user' | 'assistant'
  text: string
  source?: 'gemini' | 'local'
  proposal?: Proposal | null
}

const STATUS_META: Record<
  ProviderStatus,
  { label: string; tone: 'positive' | 'neutral' | 'reminder' | 'danger' }
> = {
  connected: { label: 'متصل', tone: 'positive' },
  unverified: { label: 'غير مختبر', tone: 'reminder' },
  not_configured: { label: 'غير مُعدّ (وضع محلي)', tone: 'neutral' },
  quota_exhausted: { label: 'استنفد الحصة اليومية', tone: 'reminder' },
  error: { label: 'خطأ في الاتصال', tone: 'danger' },
}

const ACTION_LABELS: Record<string, string> = {
  create_task: 'إضافة مهمة للجدول',
  create_habit: 'إنشاء عادة جديدة',
  create_challenge: 'إنشاء تحدٍّ لمدة 7 أيام',
  create_goal: 'إنشاء هدف جديد',
  create_reminder: 'جدولة تذكير',
  start_focus_session: 'بدء جلسة تركيز',
  propose_memory_update: 'حفظ في الذاكرة الشخصية',
  reschedule_task: 'إعادة جدولة مهمة',
  generate_study_plan: 'توليد خطة دراسية',
  schedule_quran_review: 'جدولة مراجعة قرآن',
  log_behavior_incident: 'تسجيل تعثّر سلوكي',
  log_urge: 'تسجيل نوبة رغبة',
  record_checkin: 'تسجيل إنجاز عادة',
}

const MEMORY_KIND_LABELS: Record<MemoryKind, string> = {
  preference: 'تفضيل',
  availability: 'تفرغ وأوقات',
  goal: 'هدف',
  routine: 'روتين',
  skill: 'مهارة',
  constraint: 'قيد أو التزام',
  progress: 'تقدّم',
}

const QUICK_PROMPTS = [
  'أضف مهمة: مراجعة الكود اليوم 18:00',
  'أضف عادة: المشي بعد الغداء',
  'أنشئ هدف: إتقان مقابلات العمل',
  'ضع خطة دراسة: أساسيات الخوارزميات',
  'جدول مراجعة القرآن 20 دقيقة في غداً',
  'ذكرني بـ: مراجعة القرآن غداً 06:00',
  'تذكّر: أفضل الجلسات الصباحية القصيرة',
  'أشعر بالتعب اليوم، بسّط خطتي',
]

const PROFESSIONAL_PROMPTS = [
  'ساعدني في تعلم البرمجة',
  'دربني على مقابلة عمل',
  'ساعدني في بدء العمل الحر',
  'ساعدني في ترتيب أولويات العمل',
]

export default function AssistantPage() {
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null)
  const [memoryEnabled, setMemoryEnabled] = useState(true)
  const [memories, setMemories] = useState<MemoryEntry[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const [shareWithGemini, setShareWithGemini] = useState(false)
  const [messages, setMessages] = useState<ChatItem[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [testing, setTesting] = useState(false)
  const [rightTab, setRightTab] = useState<'memory' | 'proposals'>('memory')
  const [banner, setBanner] = useState<{ tone: 'error' | 'success' | 'info'; message: string } | null>(null)

  // Study plan draft edits keyed by proposal ID
  const [studyDrafts, setStudyDrafts] = useState<Record<string, StudyPlanItem[]>>({})
  // Proposals needing explicit outcome after 409 on auto-recover
  const [needsOutcomeId, setNeedsOutcomeId] = useState<string | null>(null)

  // New memory form
  const [memKind, setMemKind] = useState<MemoryKind>('preference')
  const [memText, setMemText] = useState('')
  const [memVisibility, setMemVisibility] = useState<'private' | 'summary'>('private')

  const syncProposal = useCallback((updated: Proposal) => {
    setMessages((prev) =>
      prev.map((m) => (m.proposal?.id === updated.id ? { ...m, proposal: updated } : m))
    )
    setProposals((prev) => {
      const exists = prev.some((p) => p.id === updated.id)
      return exists ? prev.map((p) => (p.id === updated.id ? updated : p)) : [updated, ...prev]
    })
    if (updated.items) {
      setStudyDrafts((prev) => ({ ...prev, [updated.id]: updated.items! }))
    }
  }, [])

  const loadAll = useCallback(async () => {
    try {
      const [statusRes, memRes, propRes] = await Promise.all([
        api<AiStatusResponse>('/api/ai/status'),
        api<{ enabled: boolean; entries: MemoryEntry[] }>('/api/ai/memory'),
        api<{ proposals: Proposal[]; nextBefore: number | null }>('/api/ai/proposals').catch(() => ({
          proposals: [],
          nextBefore: null,
        })),
      ])
      setAiStatus(statusRes)
      setMemoryEnabled(memRes.enabled)
      setMemories(memRes.entries)
      setProposals(propRes.proposals)
      setNextBefore(propRes.nextBefore)
      setStudyDrafts((prev) => {
        const next = { ...prev }
        for (const p of propRes.proposals) {
          if (p.items && !next[p.id]) next[p.id] = p.items
        }
        return next
      })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function handleLoadOlderProposals() {
    if (!nextBefore) return
    try {
      const res = await api<{ proposals: Proposal[]; nextBefore: number | null }>(
        `/api/ai/proposals?before=${nextBefore}`
      )
      setProposals((prev) => [...prev, ...res.proposals])
      setNextBefore(res.nextBefore)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleTestConnection() {
    setTesting(true)
    setBanner(null)
    try {
      const res = await api<AiStatusResponse>('/api/ai/test', 'POST', {})
      setAiStatus(res)
      setBanner({
        tone: res.status === 'connected' ? 'success' : 'info',
        message: `نتيجة فحص المزوّد: ${STATUS_META[res.status].label}`,
      })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setTesting(false)
    }
  }

  async function handleSendMessage(e?: React.FormEvent, overrideText?: string) {
    e?.preventDefault()
    const text = (overrideText ?? input).trim()
    if (!text) return
    if (!overrideText) setInput('')
    const userMsg: ChatItem = { id: crypto.randomUUID(), role: 'user', text }
    setMessages((prev) => [...prev, userMsg])
    setSending(true)
    setBanner(null)
    try {
      const res = await api<ChatResponse>('/api/ai/chat', 'POST', {
        message: text,
        locale: 'ar',
        shareWithGemini,
      })
      if (res.proposal) syncProposal(res.proposal)
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: res.reply,
          source: res.source,
          proposal: res.proposal,
        },
      ])
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    } finally {
      setSending(false)
    }
  }

  async function handleSaveStudyItems(proposal: Proposal) {
    const items = studyDrafts[proposal.id] ?? proposal.items
    if (!items || !proposal.revision) return
    setBanner(null)
    try {
      const res = await api<{ proposal: Proposal }>(`/api/ai/proposals/${proposal.id}`, 'PATCH', {
        items: items.map((it) => ({
          title: it.title.trim(),
          date: it.date,
          duration: Math.min(180, Math.max(5, Math.round(Number(it.duration) || 25))),
        })),
        revision: proposal.revision,
      })
      syncProposal(res.proposal)
      setBanner({ tone: 'success', message: 'تم حفظ تعديلات الخطة الدراسية' })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleProposalAction(proposal: Proposal, op: 'confirm' | 'undo') {
    setBanner(null)
    try {
      const body: Record<string, unknown> = { approved: true }
      if (op === 'confirm' && proposal.action === 'generate_study_plan' && proposal.revision) {
        body.revision = proposal.revision
      }
      const res = await api<{ proposal: Proposal }>(`/api/ai/proposals/${proposal.id}/${op}`, 'POST', body)
      syncProposal(res.proposal)
      await loadAll()
      setBanner({
        tone: 'success',
        message: op === 'confirm' ? 'تم اعتماد وتنفيذ التغيير المقترح' : 'تم التراجع عن التغيير',
      })
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
      await loadAll()
    }
  }

  async function handleRecoverProposal(proposal: Proposal, outcome?: 'applied' | 'failed') {
    setBanner(null)
    try {
      const res = await api<{ proposal: Proposal }>(`/api/ai/proposals/${proposal.id}/recover`, 'POST', {
        approved: true,
        ...(outcome ? { outcome } : {}),
      })
      setNeedsOutcomeId(null)
      syncProposal(res.proposal)
      await loadAll()
      setBanner({ tone: 'success', message: 'تمت تسوية حالة المقترح بنجاح' })
    } catch (err) {
      const status = (err as { status?: number })?.status
      if (status === 409 && !outcome) {
        setNeedsOutcomeId(proposal.id)
        setBanner({
          tone: 'info',
          message: 'تحقّق من الوجهة (المهام أو العادات أو الأهداف) ثم اختر هل نُفّذ الإجراء أم لا.',
        })
      } else {
        setBanner({ tone: 'error', message: getErrorMessage(err) })
      }
    }
  }

  async function handleToggleMemoryEnabled() {
    try {
      const res = await api<{ enabled: boolean; entries: MemoryEntry[] }>('/api/ai/memory', 'PATCH', {
        enabled: !memoryEnabled,
      })
      setMemoryEnabled(res.enabled)
      setMemories(res.entries)
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleAddMemory(e: React.FormEvent) {
    e.preventDefault()
    if (!memText.trim()) return
    try {
      await api('/api/ai/memory', 'POST', {
        kind: memKind,
        text: memText.trim(),
        visibility: memVisibility,
      })
      setMemText('')
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleToggleVisibility(entry: MemoryEntry) {
    try {
      await api(`/api/ai/memory/${entry.id}`, 'PATCH', {
        visibility: entry.visibility === 'private' ? 'summary' : 'private',
      })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  async function handleDeleteMemory(id: string) {
    try {
      await fetch(`/api/ai/memory/${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Etzan-Request': '1' },
      }).then(async (r) => {
        if (!r.ok && r.status !== 204) {
          const data = (await r.json().catch(() => ({}))) as { error?: string }
          throw new Error(data.error || 'تعذّر الحذف')
        }
      })
      await loadAll()
    } catch (err) {
      setBanner({ tone: 'error', message: getErrorMessage(err) })
    }
  }

  function renderProposalCard(proposal: Proposal) {
    const draftItems = studyDrafts[proposal.id] ?? proposal.items
    const isExpired = proposal.state === 'pending' && Date.now() >= proposal.expiresAt
    const hasUnsavedStudyEdits = Boolean(
      proposal.state === 'pending' &&
        !isExpired &&
        proposal.action === 'generate_study_plan' &&
        draftItems &&
        proposal.items &&
        JSON.stringify(draftItems) !== JSON.stringify(proposal.items)
    )
    const isStudyEditable =
      proposal.state === 'pending' &&
      !isExpired &&
      proposal.action === 'generate_study_plan' &&
      draftItems

    return (
      <div className="mt-2 w-full rounded-2xl border border-[var(--sem-schedule-border)] bg-[var(--sem-schedule-surface)] p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-[var(--sem-schedule-text)]">
            <Bot className="inline h-3.5 w-3.5" />{' '}
            {ACTION_LABELS[proposal.action] ?? proposal.action}
          </span>
          <SemanticBadge
            tone={
              proposal.state === 'applied'
                ? 'positive'
                : proposal.state === 'failed' || isExpired
                  ? 'danger'
                  : proposal.state === 'applying'
                    ? 'reminder'
                    : 'neutral'
            }
          >
            {isExpired
              ? 'منتهي الصلاحية'
              : proposal.state === 'pending'
                ? 'بانتظار موافقتك'
                : proposal.state === 'applying'
                  ? 'قيد التحقق / غير مؤكد'
                  : proposal.state === 'applied'
                    ? 'تم التنفيذ'
                    : proposal.state === 'undone'
                      ? 'تم التراجع'
                      : 'تعذّر التنفيذ'}
          </SemanticBadge>
        </div>

        <p className="mt-1.5 whitespace-pre-line text-sm font-medium text-[var(--text-primary)]">
          {proposal.preview}
        </p>

        {isStudyEditable && (
          <div className="mt-3 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-white p-2.5">
            <p className="font-semibold text-[var(--text-secondary)]">
              تعديل بنود الخطة الدراسية قبل الاعتماد:
            </p>
            {draftItems.map((item, idx) => (
              <div key={idx} className="grid gap-1.5 sm:grid-cols-12">
                <input
                  value={item.title}
                  onChange={(e) => {
                    const next = draftItems.map((it, i) =>
                      i === idx ? { ...it, title: e.target.value } : it
                    )
                    setStudyDrafts((prev) => ({ ...prev, [proposal.id]: next }))
                  }}
                  aria-label={`عنوان البند ${idx + 1}`}
                  className="rounded-lg border border-[var(--border-strong)] px-2 py-1 text-xs sm:col-span-6"
                />
                <input
                  type="date"
                  value={item.date}
                  onChange={(e) => {
                    const next = draftItems.map((it, i) =>
                      i === idx ? { ...it, date: e.target.value } : it
                    )
                    setStudyDrafts((prev) => ({ ...prev, [proposal.id]: next }))
                  }}
                  aria-label={`تاريخ البند ${idx + 1}`}
                  className="rounded-lg border border-[var(--border-strong)] px-2 py-1 text-xs sm:col-span-3"
                />
                <div className="flex items-center gap-1 sm:col-span-3">
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={item.duration}
                    onChange={(e) => {
                      const next = draftItems.map((it, i) =>
                        i === idx ? { ...it, duration: Number(e.target.value) } : it
                      )
                      setStudyDrafts((prev) => ({ ...prev, [proposal.id]: next }))
                    }}
                    aria-label={`مدة البند ${idx + 1}`}
                    className="w-16 rounded-lg border border-[var(--border-strong)] px-2 py-1 text-xs"
                  />
                  <span>د</span>
                  {draftItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = draftItems.filter((_, i) => i !== idx)
                        setStudyDrafts((prev) => ({ ...prev, [proposal.id]: next }))
                      }}
                      className="text-[var(--sem-danger-text)]"
                      aria-label={`حذف البند ${idx + 1}`}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 pt-1">
              {draftItems.length < 7 && (
                <button
                  type="button"
                  onClick={() => {
                    const lastDate = draftItems.at(-1)?.date ?? new Date().toISOString().slice(0, 10)
                    setStudyDrafts((prev) => ({
                      ...prev,
                      [proposal.id]: [...draftItems, { title: 'مراجعة إضافية', date: lastDate, duration: 25 }],
                    }))
                  }}
                  className={BTN_SECONDARY}
                >
                  + إضافة بند
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSaveStudyItems(proposal)}
                className={BTN_SECONDARY}
              >
                <Save className="h-3.5 w-3.5" />
                حفظ التعديلات
              </button>
            </div>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {proposal.state === 'pending' && (
            <button
              type="button"
              disabled={isExpired || hasUnsavedStudyEdits}
              onClick={() => handleProposalAction(proposal, 'confirm')}
              className={BTN_PRIMARY}
            >
              <Check className="h-3.5 w-3.5" />
              تأكيد واعتماد التغيير
            </button>
          )}
          {hasUnsavedStudyEdits && (
            <span className="text-[11px] font-medium text-[var(--sem-reminder-text)]">
              احفظ تعديلات الخطة أولًا قبل التأكيد.
            </span>
          )}
          {proposal.undoable && (
            <button
              type="button"
              onClick={() => handleProposalAction(proposal, 'undo')}
              className={BTN_SECONDARY}
            >
              <Undo2 className="h-3.5 w-3.5" />
              تراجع عن التغيير
            </button>
          )}
          {proposal.recoverable && (
            <button
              type="button"
              onClick={() => handleRecoverProposal(proposal)}
              className={BTN_SECONDARY}
            >
              <AlertTriangle className="h-3.5 w-3.5 text-[var(--sem-reminder-text)]" />
              تسوية الحالة المعلّقة
            </button>
          )}
        </div>

        {needsOutcomeId === proposal.id && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--sem-reminder-border)] bg-[var(--sem-reminder-surface)] p-2.5">
            <span className="text-[var(--sem-reminder-text)]">
              هل تم إنشاء السجل في الوجهة؟
            </span>
            <button
              type="button"
              onClick={() => handleRecoverProposal(proposal, 'applied')}
              className={BTN_PRIMARY}
            >
              نعم، تم التنفيذ
            </button>
            <button
              type="button"
              onClick={() => handleRecoverProposal(proposal, 'failed')}
              className={BTN_DANGER}
            >
              لا، لم يُنفّذ
            </button>
          </div>
        )}
      </div>
    )
  }

  const statusInfo = aiStatus ? STATUS_META[aiStatus.status] : STATUS_META.not_configured

  return (
    <div className="space-y-5">
      <PageHeader
        title="المساعد الذكي والذاكرة"
        subtitle="يحوّل طلباتك إلى مقترحات محددة تطلب موافقتك الصريحة قبل التنفيذ، مع إبقاء البيانات الحساسة داخل التطبيق."
        actions={
          <button
            type="button"
            disabled={testing}
            onClick={handleTestConnection}
            className={BTN_SECONDARY}
          >
            <RefreshCw className={`h-4 w-4 ${testing ? 'animate-spin' : ''}`} />
            اختبار اتصال Gemini
          </button>
        }
      />

      {banner && (
        <FeedbackBanner tone={banner.tone} message={banner.message} onClose={() => setBanner(null)} />
      )}

      {/* Provider Status & Privacy Controls */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SemanticBadge tone={statusInfo.tone}>{statusInfo.label}</SemanticBadge>
            {aiStatus?.model && <SemanticBadge tone="learning">{aiStatus.model}</SemanticBadge>}
            {aiStatus && (
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                استخدام اليوم: {aiStatus.usage.used} / {aiStatus.usage.limit}
              </span>
            )}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={shareWithGemini}
              onChange={(e) => setShareWithGemini(e.target.checked)}
              className="h-4 w-4 accent-[#164a39]"
            />
            السماح باستخدام Gemini للطلبات المهنية المحددة
          </label>
        </div>
        <p className="mt-2.5 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sem-positive-text)]" />
          <span>
            تُعالَج الطلبات الشخصية والمختلطة داخل اتزان. يتلقى Gemini موضوعًا مهنيًا محددًا فقط، وتبقى رسائلك وسجلاتك داخل اتزان. تُخزّن سجلاتك في قاعدة D1 السحابية الخاصة بحسابك.
          </span>
        </p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Chat & Proposal Preview Column */}
        <Card className="flex flex-col lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              المحادثة واقتراح الإجراءات
            </h2>
            <SemanticBadge tone={shareWithGemini ? 'learning' : 'positive'}>
              {shareWithGemini ? 'Gemini للطلبات المهنية المحددة' : 'وضع محلي صرف'}
            </SemanticBadge>
          </div>

          <div className="mb-3 flex flex-wrap gap-1.5">
            {(shareWithGemini ? [...PROFESSIONAL_PROMPTS, ...QUICK_PROMPTS] : QUICK_PROMPTS).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSendMessage(undefined, q)}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-white"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="mb-3 min-h-[260px] max-h-[460px] flex-1 space-y-3 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
            {messages.length === 0 ? (
              <EmptyState
                title="ابدأ بطلب تخطيط أو إجراء"
                description="جرّب: «أضف مهمة: مراجعة البرمجة اليوم 18:00» أو «ضع خطة دراسة: مقابلات العمل»."
              />
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === 'user' ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm ${
                      m.role === 'user'
                        ? 'bg-[#164a39] text-white'
                        : 'border border-[var(--border-subtle)] bg-white text-[var(--text-primary)]'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.role === 'assistant' && m.source && (
                      <span className="mt-1 inline-block text-[11px] text-[var(--text-muted)]">
                        المصدر: {m.source === 'gemini' ? 'Gemini (موضوع مهني)' : 'المحرّك المحلي'}
                      </span>
                    )}
                  </div>
                  {m.proposal && <div className="w-full max-w-[92%]">{renderProposalCard(m.proposal)}</div>}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendMessage} className="flex gap-2">
            <input
              aria-label="اكتب رسالتك للمساعد"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="اكتب طلبك بالعربية أو الإنجليزية..."
              className={INPUT_CLASS}
            />
            <button type="submit" disabled={sending} className={BTN_PRIMARY}>
              <Send className="h-4 w-4" />
              {sending ? 'جارٍ...' : 'إرسال'}
            </button>
          </form>
        </Card>

        {/* Right Panel: Memory or Proposals History */}
        <Card className="lg:col-span-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setRightTab('memory')}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                  rightTab === 'memory'
                    ? 'bg-[#164a39] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                الذاكرة ({memories.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab('proposals')}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium ${
                  rightTab === 'proposals'
                    ? 'bg-[#164a39] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                سجل المقترحات ({proposals.length})
              </button>
            </div>

            {rightTab === 'memory' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMemoryEnabled}
                  className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
                    memoryEnabled
                      ? 'border-[var(--sem-positive-border)] bg-[var(--sem-positive-surface)] text-[var(--sem-positive-text)]'
                      : 'border-[var(--border-subtle)] bg-white text-[var(--text-muted)]'
                  }`}
                >
                  {memoryEnabled ? 'مفعّلة' : 'متوقفة'}
                </button>
                <a
                  href="/api/ai/memory/export"
                  download="etzan-memory.json"
                  className={BTN_SECONDARY}
                >
                  <Download className="h-3.5 w-3.5" /> تصدير
                </a>
              </div>
            )}
          </div>

          {rightTab === 'memory' ? (
            <>
              <form
                onSubmit={handleAddMemory}
                className="mb-4 space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-white p-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={LABEL_CLASS} htmlFor="mem-kind">
                      التصنيف
                    </label>
                    <select
                      id="mem-kind"
                      value={memKind}
                      onChange={(e) => setMemKind(e.target.value as MemoryKind)}
                      className={INPUT_CLASS}
                    >
                      {(Object.keys(MEMORY_KIND_LABELS) as MemoryKind[]).map((k) => (
                        <option key={k} value={k}>
                          {MEMORY_KIND_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLASS} htmlFor="mem-vis">
                      الظهور
                    </label>
                    <select
                      id="mem-vis"
                      value={memVisibility}
                      onChange={(e) => setMemVisibility(e.target.value as 'private' | 'summary')}
                      className={INPUT_CLASS}
                    >
                      <option value="private">خاص (داخل التطبيق فقط)</option>
                      <option value="summary">ملخص داخل اتزان</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLASS} htmlFor="mem-text">
                    المعلومة أو التفضيل
                  </label>
                  <input
                    id="mem-text"
                    value={memText}
                    onChange={(e) => setMemText(e.target.value)}
                    placeholder="مثال: عملي الحكومي من 8 صباحًا إلى 2 ظهرًا"
                    className={INPUT_CLASS}
                  />
                </div>
                <button type="submit" className={BTN_PRIMARY}>
                  <Plus className="h-3.5 w-3.5" /> إضافة للذاكرة
                </button>
              </form>

              {memories.length === 0 ? (
                <EmptyState
                  title="الذاكرة فارغة"
                  description="أضف تفضيلاتك وأوقات فراغك هنا، ويمكنك تعديلها أو حذفها أو تصديرها في أي وقت."
                />
              ) : (
                <ul className="space-y-2">
                  {memories.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-white p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SemanticBadge tone="schedule">
                              {MEMORY_KIND_LABELS[entry.kind]}
                            </SemanticBadge>
                            <button
                              type="button"
                              onClick={() => handleToggleVisibility(entry)}
                              className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
                            >
                              <ShieldCheck className="inline h-3 w-3" />{' '}
                              {entry.visibility === 'private' ? 'خاص' : 'ملخص للتخطيط'}
                            </button>
                          </div>
                          <p className="text-sm text-[var(--text-primary)]">{entry.text}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteMemory(entry.id)}
                          aria-label="حذف عنصر ذاكرة"
                          className={BTN_DANGER}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {proposals.length === 0 ? (
                <EmptyState
                  title="لا توجد مقترحات مسجّلة"
                  description="عند اقتراح مهام أو خطط دراسة عبر المساعد ستظهر هنا مع إمكانية الاعتماد أو التسوية."
                />
              ) : (
                <>
                  {proposals.map((p) => (
                    <div key={p.id}>{renderProposalCard(p)}</div>
                  ))}
                  {nextBefore && (
                    <button
                      type="button"
                      onClick={handleLoadOlderProposals}
                      className={`${BTN_SECONDARY} w-full`}
                    >
                      عرض المقترحات الأقدم
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
