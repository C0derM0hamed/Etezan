import { useState, useEffect, type FormEvent } from 'react'
import { Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react'
import { api } from '../api'
import { EtzanLeafMark } from './BrandMark'
import { clearUrlHash, parseSetupTokenFromHash } from './utils'

interface AuthScreenProps {
  onAuthenticated: () => void
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const initialToken = parseSetupTokenFromHash()
  const chooseEmail = new URLSearchParams(window.location.hash.slice(1)).get('choose-email') === '1'
  const [mode, setMode] = useState<'login' | 'setup'>(initialToken ? 'setup' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [setupToken, setSetupToken] = useState(initialToken ?? '')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(
    initialToken ? 'تم اكتشاف رمز الإعداد من الرابط. اختر كلمة مرور قوية لتفعيل حسابك.' : null
  )

  useEffect(() => {
    const onHash = () => {
      const token = parseSetupTokenFromHash()
      if (token) {
        setSetupToken(token)
        setMode('setup')
        setError(null)
        setNotice('تم اكتشاف رمز الإعداد من الرابط. اختر كلمة مرور قوية لتفعيل حسابك.')
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (!email.trim() || !password) {
      setError('يرجى إدخال البريد الإلكتروني وكلمة المرور.')
      return
    }
    setBusy(true)
    try {
      await api('/api/auth/login', 'POST', { email: email.trim(), password })
      onAuthenticated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول، تحقق من بياناتك.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    const cleanToken = setupToken.trim().toLowerCase()
    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      setError('رمز الإعداد أو الاستعادة يجب أن يكون مكونًا من 64 رمزًا ست عشريًا.')
      return
    }
    if (chooseEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('أدخل بريدًا صالحًا لتسجيل الدخول.')
      return
    }
    if (password.length < 14) {
      setError('كلمة المرور يجب أن تتكون من 14 حرفًا على الأقل لحماية حسابك الخاص.')
      return
    }
    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين.')
      return
    }
    setBusy(true)
    try {
      await api('/api/auth/setup', 'POST', { token: cleanToken, password, ...(chooseEmail ? { email: email.trim() } : {}) })
      clearUrlHash()
      setSetupToken('')
      setPassword('')
      setConfirmPassword('')
      setMode('login')
      setNotice('تم حفظ كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بحسابك.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'الرابط منتهي أو غير صالح.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[440px]">
        <div className="etzan-card overflow-hidden">
          {/* Deep emerald calm header strip */}
          <div className="etzan-sidebar px-7 py-6 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <EtzanLeafMark className="w-10 h-10 shrink-0" />
              <div>
                <h1 className="text-2xl font-bold tracking-tight leading-none">إتزان</h1>
                <p className="text-xs text-emerald-100/80 mt-1 font-medium">
                  Etzan · مساحة خاصة لإدارة يومك وعاداتك
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs text-emerald-50 border border-white/15">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              حساب خاص
            </span>
          </div>

          <div className="p-7 bg-white/85">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-[#172822]">
                {mode === 'login' ? 'تسجيل الدخول' : 'إعداد كلمة المرور / استعادة الحساب'}
              </h2>
              <p className="text-sm text-[#435750] mt-1">
                {mode === 'login'
                  ? 'هذا التطبيق مخصّص لحساب واحد خاص. أدخل بياناتك للمتابعة.'
                  : 'استخدم رمز الإعداد أو الاستعادة الصادر لمرة واحدة لتعيين كلمة مرور جديدة.'}
              </p>
            </div>

            {notice && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#c5e0cd] bg-[#ebf5ee] px-3.5 py-3 text-sm text-[#1c4a32]"
              >
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#f1c3be] bg-[#fdeceb] px-3.5 py-3 text-sm text-[#8b2017]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="auth-email" className="block text-sm font-medium text-[#172822] mb-1.5">
                    البريد الإلكتروني
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[#60726b] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      dir="ltr"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="owner@example.com"
                      className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 pr-10 pl-3.5 text-sm text-[#172822] text-left placeholder:text-[#86968f] focus:border-[#548268]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-sm font-medium text-[#172822] mb-1.5">
                    كلمة المرور
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#60726b] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••••"
                      className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 pr-10 pl-10 text-sm text-[#172822] placeholder:text-[#86968f] focus:border-[#548268]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#60726b] hover:text-[#172822] hover:bg-[#e2ebe3]/60"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition shadow-sm"
                >
                  {busy ? 'جارٍ التحقق...' : 'دخول إلى اتزان'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSetup} className="space-y-4" noValidate>
                {chooseEmail && <div>
                  <label htmlFor="setup-email" className="block text-sm font-medium mb-1.5">بريد تسجيل الدخول</label>
                  <input id="setup-email" type="email" dir="ltr" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 px-3.5 text-sm" />
                </div>}
                <div>
                  <label htmlFor="setup-token" className="block text-sm font-medium text-[#172822] mb-1.5">
                    رمز الإعداد أو الاستعادة
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-[#60726b] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="setup-token"
                      name="token"
                      type="text"
                      dir="ltr"
                      required
                      value={setupToken}
                      onChange={(e) => setSetupToken(e.target.value)}
                      placeholder="64 hex characters"
                      className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 pr-10 pl-3.5 text-xs font-mono text-[#172822] text-left placeholder:text-[#86968f] focus:border-[#548268]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-password" className="block text-sm font-medium text-[#172822] mb-1.5">
                    كلمة المرور الجديدة
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#60726b] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="setup-password"
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={14}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="14 حرفًا على الأقل"
                      className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 pr-10 pl-10 text-sm text-[#172822] placeholder:text-[#86968f] focus:border-[#548268]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#60726b] hover:text-[#172822]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-[#60726b] mt-1">
                    الحد الأدنى 14 حرفًا ({password.length}/14).
                  </p>
                </div>

                <div>
                  <label htmlFor="setup-confirm" className="block text-sm font-medium text-[#172822] mb-1.5">
                    تأكيد كلمة المرور
                  </label>
                  <input
                    id="setup-confirm"
                    name="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="w-full rounded-xl border border-[#174b3b]/18 bg-white py-2.5 px-3.5 text-sm text-[#172822] placeholder:text-[#86968f] focus:border-[#548268]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-xl bg-[#17513e] hover:bg-[#124232] disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition shadow-sm"
                >
                  {busy ? 'جارٍ التفعيل...' : 'حفظ كلمة المرور وتفعيل الحساب'}
                </button>
              </form>
            )}

            <div className="mt-5 pt-4 border-t border-[#174b3b]/10 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'login' ? 'setup' : 'login')
                  setError(null)
                  setNotice(null)
                }}
                className="text-[#244c70] hover:underline font-medium"
              >
                {mode === 'login' ? 'هل لديك رمز إعداد أو استعادة؟' : 'العودة إلى تسجيل الدخول'}
              </button>
              <span className="text-[#60726b]">لا يوجد تسجيل عام</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
