import { useEffect } from 'react'
import {
  Home,
  CalendarDays,
  Layers,
  Target,
  Sparkles,
  BarChart3,
  Settings,
  Info,
  LogOut,
  X,
  Menu,
} from 'lucide-react'
import type { PageKey } from './types'
import { EtzanLeafMark, SidebarHorizonArt } from './BrandMark'

interface NavItem {
  key: PageKey
  label: string
  icon: typeof Home
}

const PRIMARY_NAV: NavItem[] = [
  { key: 'today', label: 'الرئيسية', icon: Home },
  { key: 'schedule', label: 'جدولي', icon: CalendarDays },
  { key: 'habits', label: 'عاداتي', icon: Layers },
  { key: 'goals', label: 'أهدافي', icon: Target },
  { key: 'assistant', label: 'مساعدي الذكي', icon: Sparkles },
  { key: 'progress', label: 'تطوري', icon: BarChart3 },
]

const COLOR_LEGEND = [
  { label: 'العادات الإيجابية والنمو', color: '#64B274' },
  { label: 'العادات السلبية والمنع', color: '#C97A6A' },
  { label: 'الجدول والوقت والتركيز', color: '#6A9BC2' },
  { label: 'التعلم والإنتاجية', color: '#9D88C2' },
  { label: 'التذكيرات والاستمرارية', color: '#D4A154' },
]

interface SidebarProps {
  page: PageKey
  onNavigate: (page: PageKey) => void
  userEmail: string
  onLogout: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  onOpenMobile: () => void
}

function SidebarContent({
  page,
  onNavigate,
  userEmail,
  onLogout,
  onCloseMobile,
  isDrawer,
}: Omit<SidebarProps, 'mobileOpen' | 'onOpenMobile'> & { isDrawer?: boolean }) {
  const handleSelect = (key: PageKey) => {
    onNavigate(key)
    onCloseMobile()
  }

  return (
    <div className="etzan-sidebar text-white h-full flex flex-col justify-between relative overflow-hidden select-none">
      <div className="relative z-10 px-4 pt-6 pb-3 flex flex-col gap-5">
        {/* Brand header */}
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => handleSelect('today')}
            className="flex items-center gap-3 text-right group"
            aria-label="الانتقال إلى الرئيسية — إتزان"
          >
            <EtzanLeafMark className="w-10 h-10 shrink-0 transition-transform group-hover:scale-105" />
            <div>
              <div className="text-[22px] font-bold leading-tight tracking-tight text-white">إتزان</div>
              <div className="text-xs text-emerald-100/75 font-medium tracking-wide">Etzan</div>
            </div>
          </button>
          {isDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="إغلاق القائمة الجانبية"
              className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation list */}
        <nav aria-label="التنقل الرئيسي" className="flex flex-col gap-1.5">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon
            const active = page === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelect(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-[15px] font-medium transition-all ${
                  active
                    ? 'bg-[#549f68] text-white shadow-[0_6px_18px_-6px_rgba(0,0,0,0.35)]'
                    : 'text-emerald-50/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}

          <div className="my-2 border-t border-white/15 mx-2" />

          <button
            type="button"
            onClick={() => handleSelect('settings')}
            aria-current={page === 'settings' ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-[15px] font-medium transition-all ${
              page === 'settings'
                ? 'bg-[#549f68] text-white shadow-[0_6px_18px_-6px_rgba(0,0,0,0.35)]'
                : 'text-emerald-50/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Settings className="w-[19px] h-[19px] shrink-0" aria-hidden="true" />
            <span>الإعدادات</span>
          </button>
        </nav>
      </div>

      {/* Bottom ambient sunrise + color legend + account */}
      <div className="relative mt-auto">
        <div className="absolute inset-x-0 bottom-20 pointer-events-none opacity-85">
          <SidebarHorizonArt />
        </div>

        <div className="relative z-10 px-3.5 pb-4 pt-2 space-y-2.5">
          <section
            aria-label="دلالة الألوان"
            className="rounded-2xl bg-[#0a2b20]/78 backdrop-blur-md border border-white/12 p-3.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-50/90 mb-2.5">
              <Info className="w-3.5 h-3.5 text-emerald-200/80 shrink-0" aria-hidden="true" />
              <span>دلالة الألوان</span>
            </div>
            <ul className="space-y-1.5">
              {COLOR_LEGEND.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-2 text-[11.5px] text-emerald-50/85">
                  <span className="truncate">{item.label}</span>
                  <span
                    className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white/15"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                </li>
              ))}
            </ul>
          </section>

          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-black/15 border border-white/10">
            <span className="text-[11px] text-emerald-100/80 truncate" title={userEmail} dir="ltr">
              {userEmail}
            </span>
            <button
              type="button"
              onClick={onLogout}
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              className="p-1.5 rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/12 transition shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Sidebar(props: SidebarProps) {
  const { mobileOpen, onCloseMobile, page, onNavigate, onOpenMobile } = props

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen, onCloseMobile])

  return (
    <>
      {/* Desktop persistent physical LEFT sidebar (matches ETZAN-UI-REFERENCE.png) */}
      <aside
        data-testid="desktop-sidebar"
        className="hidden lg:block w-[238px] shrink-0 sticky top-0 h-screen shadow-[0_0_32px_rgba(12,51,39,0.16)] z-20"
      >
        <SidebarContent {...props} />
      </aside>

      {/* Mobile / Tablet slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-row-reverse">
          <div
            className="fixed inset-0 bg-[#0b231b]/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="قائمة التنقل"
            className="relative w-[268px] max-w-[82vw] h-full shadow-2xl z-10"
          >
            <SidebarContent {...props} isDrawer />
          </aside>
        </div>
      )}

      {/* Mobile bottom quick navigation bar */}
      <nav
        aria-label="شريط التنقل السفلي"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#103f30]/95 backdrop-blur-md border-t border-white/12 px-2 py-1.5 text-white"
      >
        <div className="grid grid-cols-5 gap-1">
          {[
            { key: 'today' as PageKey, label: 'الرئيسية', icon: Home },
            { key: 'schedule' as PageKey, label: 'جدولي', icon: CalendarDays },
            { key: 'habits' as PageKey, label: 'عاداتي', icon: Layers },
            { key: 'assistant' as PageKey, label: 'المساعد', icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon
            const active = page === item.key
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium transition ${
                  active ? 'bg-[#549f68] text-white' : 'text-emerald-100/80'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}
          <button
            type="button"
            onClick={onOpenMobile}
            aria-label="المزيد من الصفحات"
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-medium transition ${
              page === 'goals' || page === 'progress' || page === 'settings'
                ? 'bg-[#549f68] text-white'
                : 'text-emerald-100/80'
            }`}
          >
            <Menu className="w-4 h-4 mb-0.5" aria-hidden="true" />
            <span>المزيد</span>
          </button>
        </div>
      </nav>
    </>
  )
}
