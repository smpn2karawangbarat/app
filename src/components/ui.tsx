import type { ReactNode } from 'react'
import clsx from 'clsx'

export function Badge({
  children,
  tone = 'slate',
  className,
}: {
  children: ReactNode
  tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'violet'
  className?: string
}) {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-100 text-emerald-700',
    amber: 'bg-amber-100 text-amber-700',
    red: 'bg-red-100 text-red-700',
    blue: 'bg-sky-100 text-sky-700',
    violet: 'bg-violet-100 text-violet-700',
  }
  return <span className={clsx('badge', tones[tone], className)}>{children}</span>
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; tone: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'violet' }> = {
    ready: { label: 'Tersedia', tone: 'green' },
    wip: { label: 'Dalam Pengembangan', tone: 'amber' },
    completed: { label: 'Selesai', tone: 'green' },
    completed_with_warnings: { label: 'Selesai (Peringatan)', tone: 'amber' },
    failed: { label: 'Gagal', tone: 'red' },
    rolled_back: { label: 'Dibatalkan', tone: 'violet' },
    validating: { label: 'Validasi', tone: 'blue' },
    draft: { label: 'Draf', tone: 'slate' },
  }
  const it = map[status] ?? { label: status, tone: 'slate' as const }
  return <Badge tone={it.tone}>{it.label}</Badge>
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
}: {
  label: string
  value: ReactNode
  hint?: string
  icon?: ReactNode
  tone?: 'brand' | 'blue' | 'amber' | 'violet' | 'rose'
}) {
  const tones: Record<string, string> = {
    brand: 'bg-brand-50 text-brand-700',
    blue: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    violet: 'bg-violet-50 text-violet-700',
    rose: 'bg-rose-50 text-rose-700',
  }
  return (
    <div className="card card-pad">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
          {hint && <div className="mt-1 text-xs text-slate-400">{hint}</div>}
        </div>
        {icon && <div className={clsx('rounded-lg p-2', tones[tone])}>{icon}</div>}
      </div>
    </div>
  )
}

export function EmptyState({ title, description, icon }: { title: string; description?: string; icon?: ReactNode }) {
  return (
    <div className="card card-pad flex flex-col items-center justify-center gap-2 py-12 text-center">
      {icon && <div className="rounded-full bg-slate-100 p-3 text-slate-400">{icon}</div>}
      <div className="text-sm font-semibold text-slate-700">{title}</div>
      {description && <div className="max-w-md text-sm text-slate-500">{description}</div>}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        'inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  )
}

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error'
  title?: string
  children?: ReactNode
}) {
  const tones: Record<string, string> = {
    info: 'border-sky-200 bg-sky-50 text-sky-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    error: 'border-red-200 bg-red-50 text-red-800',
  }
  return (
    <div className={clsx('rounded-lg border px-3 py-2 text-sm', tones[tone])}>
      {title && <div className="font-semibold">{title}</div>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}
