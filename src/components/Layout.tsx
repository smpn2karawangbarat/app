import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import {
  Menu,
  X,
  LogOut,
  ChevronDown,
  ShieldCheck,
  School,
  CircleDot,
  UserRound,
  Palette,
  Info,
} from 'lucide-react'
import { NAV_GROUPS, canAccess } from '../navigation'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { ROLE_LABELS } from '../lib/types'
import { Badge } from './ui'
import { Modal } from './Modal'

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { context } = useAuth()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
          <School className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-slate-900">SIM Sekolah</div>
          <div className="truncate text-xs text-slate-500">{context?.school_name ?? 'Memuat…'}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((it) => canAccess(it.roles, roles))
          if (items.length === 0) return null
          return (
            <div key={group.id}>
              <div className="mb-1 flex items-center gap-2 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <group.icon className="h-3.5 w-3.5" />
                {group.label}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      clsx(
                        'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition',
                        isActive
                          ? 'bg-brand-50 font-semibold text-brand-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                      )
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.status === 'wip' && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                        WIP
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>

      <div className="border-t border-slate-200 px-4 py-3 text-[11px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <CircleDot className="h-3 w-3 text-emerald-500" />
          Data Referensi & Akun
        </div>
      </div>
    </div>
  )
}

export default function Layout() {
  const { context, signOut, actingAs, setActingAs } = useAuth()
  const { selectedAcademicYear, selectedSemester } = usePeriod()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const location = useLocation()
  const isOrtu =
    context?.primary_role === 'orang_tua' || Boolean(context?.roles?.includes('orang_tua'))

  const currentLabel = useMemo(() => {
    for (const g of NAV_GROUPS) {
      for (const it of g.items) {
        if (it.to === location.pathname) return it.label
      }
    }
    return 'Dashboard'
  }, [location.pathname])

  const lastPresenceRef = useRef(0)

  useEffect(() => {
    if (!context) return
    const send = async (force: boolean) => {
      if (document.visibilityState === 'hidden') return
      // Throttle: jangan kirim presence pada setiap perubahan menu.
      // Interval 2 menit cukup karena status online = 5 menit terakhir.
      if (!force && Date.now() - lastPresenceRef.current < 30_000) return
      lastPresenceRef.current = Date.now()
      try {
        const { error } = await supabase.rpc('touch_presence', {
          p_path: location.pathname,
          p_label: currentLabel,
          p_user_agent: navigator.userAgent,
        })
        if (error) console.error('[presence]', error.message)
      } catch (e) {
        console.error('[presence]', e)
      }
    }
    void send(false)
    const id = window.setInterval(() => void send(true), 120_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void send(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [context, location.pathname, currentLabel])

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block">
        <SidebarContent />
      </aside>

      {/* Sidebar mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <button
              className="absolute right-2 top-2 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{currentLabel}</div>
            <div className="flex items-center gap-2 truncate text-xs text-slate-500">
              <span className="truncate">
                {context?.school_name} · NPSN {context?.school_npsn}
              </span>
              {selectedAcademicYear && (
                <span className="hidden shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 sm:inline">
                  {selectedAcademicYear.code} · {selectedSemester?.name ?? '—'}
                </span>
              )}
            </div>
          </div>

          {isOrtu && (
            <div className="hidden items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50/70 px-2.5 py-1 sm:flex">
              <span className="text-[11px] font-medium text-slate-600">Bertindak sebagai:</span>
              <select
                className="rounded border border-brand-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-brand-700"
                value={actingAs ?? 'ayah'}
                onChange={(e) => setActingAs(e.target.value as 'ayah' | 'ibu' | 'wali')}
                aria-label="Bertindak sebagai"
              >
                <option value="ayah">Ayah</option>
                <option value="ibu">Ibu</option>
                <option value="wali">Wali</option>
              </select>
            </div>
          )}

          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left hover:bg-slate-50"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">
                {(context?.full_name ?? 'U').slice(0, 1).toUpperCase()}
              </div>
              <div className="hidden sm:block">
                <div className="max-w-[160px] truncate text-xs font-semibold text-slate-800">
                  {context?.full_name ?? 'Pengguna'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {context ? ROLE_LABELS[context.primary_role] : '—'}
                </div>
              </div>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="px-2 py-2">
                    <div className="text-sm font-semibold text-slate-800">{context?.full_name}</div>
                    <div className="truncate text-xs text-slate-500">{context?.email}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {context?.roles?.map((r) => (
                        <Badge key={r} tone="blue">
                          {ROLE_LABELS[r]}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('/profil')
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    <UserRound className="h-4 w-4" />
                    Profil
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false)
                      navigate('/pengaturan/tampilan')
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    <Palette className="h-4 w-4" />
                    Ubah Tampilan
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false)
                      setInfoOpen(true)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    <Info className="h-4 w-4" />
                    Info Aplikasi
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => {
                      setMenuOpen(false)
                      void signOut()
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Keluar
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
          <Outlet />
        </main>

        <footer className="mx-auto w-full max-w-7xl px-4 pb-6 text-center text-xs text-slate-400 sm:px-6">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Data dilindungi Row Level Security
          </span>
        </footer>
      </div>

      {infoOpen && (
        <Modal
          title="Info Aplikasi"
          description="Sistem Informasi Sekolah — staging"
          onClose={() => setInfoOpen(false)}
          size="sm"
        >
          <div className="space-y-2 text-sm text-slate-600">
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Aplikasi</span>
              <span className="font-medium text-slate-800">SIM Sekolah</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Sekolah</span>
              <span className="text-right font-medium text-slate-800">
                {context?.school_name ?? '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">NPSN</span>
              <span className="font-medium text-slate-800">{context?.school_npsn ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Periode kerja</span>
              <span className="font-medium text-slate-800">
                {selectedAcademicYear
                  ? `${selectedAcademicYear.code} · ${selectedSemester?.name ?? '—'}`
                  : '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">Versi</span>
              <span className="font-medium text-slate-800">0.4.0</span>
            </div>
            <p className="pt-2 text-xs text-slate-500">
              Data dilindungi Row Level Security Supabase.
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}
