import { useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import clsx from 'clsx'
import {
  Menu,
  X,
  LogOut,
  ChevronDown,
  ShieldCheck,
  School,
  CircleDot,
} from 'lucide-react'
import { NAV_GROUPS, canAccess } from '../navigation'
import { useAuth } from '../context/AuthContext'
import { ROLE_LABELS } from '../lib/types'
import { Badge } from './ui'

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
          Tahap 1 — Fondasi & Import
        </div>
      </div>
    </div>
  )
}

export default function Layout() {
  const { context, signOut } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  const currentLabel = useMemo(() => {
    for (const g of NAV_GROUPS) {
      for (const it of g.items) {
        if (it.to === location.pathname) return it.label
      }
    }
    return 'Dashboard'
  }, [location.pathname])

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
            <div className="truncate text-xs text-slate-500">
              {context?.school_name} · NPSN {context?.school_npsn}
            </div>
          </div>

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
            Data dilindungi RLS Supabase · Tahap 1
          </span>
        </footer>
      </div>
    </div>
  )
}
