import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Laptop,
  RefreshCw,
  Search,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'
import { ROLE_LABELS, type AppRole } from '../lib/types'

interface PresenceRow {
  user_id: string
  full_name: string
  email: string | null
  primary_role: AppRole
  is_active: boolean
  last_seen_at: string | null
  first_seen_at: string | null
  presence_updated_at: string | null
  current_path: string | null
  current_label: string | null
  user_agent: string | null
  is_online: boolean
  last_login: string | null
  nisd: string | null
  nisn: string | null
  classroom_name: string | null
}

type SortKey = 'name' | 'role' | 'class' | 'menu' | 'status' | 'login'
type SortDir = 'asc' | 'desc'

interface DeviceInfo {
  device: string
  model: string
  browser: string
  version: string
  os: string
}

function parseDevice(userAgent: string | null): DeviceInfo {
  const ua = userAgent ?? ''
  if (!ua) return { device: '—', model: '—', browser: '—', version: '—', os: '—' }

  const device = /iPad|Tablet/i.test(ua)
    ? 'Tablet'
    : /Mobi|Android|iPhone|iPod/i.test(ua)
      ? 'HP'
      : 'Desktop'

  let model = '—'
  const androidModel = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build|[;)])/i)
  if (androidModel) model = androidModel[1].trim()
  else if (/iPhone/i.test(ua)) model = 'iPhone'
  else if (/iPad/i.test(ua)) model = 'iPad'
  else if (/Windows/i.test(ua)) model = 'PC / Laptop'
  else if (/Macintosh/i.test(ua)) model = 'Mac'

  const os = /Windows NT 10/i.test(ua)
    ? 'Windows 10/11'
    : /Windows/i.test(ua)
      ? 'Windows'
      : /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'iOS'
          : /Mac OS X/i.test(ua)
            ? 'macOS'
            : /Linux/i.test(ua)
              ? 'Linux'
              : '—'

  let browser = '—'
  let version = '—'
  const patterns: [RegExp, string][] = [
    [/Edg\/([\d.]+)/, 'Edge'],
    [/OPR\/([\d.]+)/, 'Opera'],
    [/Chrome\/([\d.]+)/, 'Chrome'],
    [/Firefox\/([\d.]+)/, 'Firefox'],
    [/Version\/([\d.]+).*Safari/, 'Safari'],
  ]
  for (const [re, name] of patterns) {
    const m = ua.match(re)
    if (m) {
      browser = name
      version = m[1] ?? '—'
      break
    }
  }
  return { device, model, browser, version, os }
}

function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString('id-ID') : '—'
}

export default function MonitoringPage() {
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const [rows, setRows] = useState<PresenceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyOnline, setOnlyOnline] = useState(true)
  const [sortKey, setSortKey] = useState<SortKey>('status')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [detailFor, setDetailFor] = useState<PresenceRow | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('monitoring_presence', {
      p_search: query.trim() || null,
      p_only_online: onlyOnline,
    })
    if (err) setError(err.message)
    else setRows((data ?? []) as PresenceRow[])
    setLoading(false)
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyOnline])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 text-slate-400" />
    return sortDir === 'asc' ? (
      <ArrowUp className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    ) : (
      <ArrowDown className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    )
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = rows.filter((r) => {
      if (!q) return true
      return [r.full_name, r.email ?? '', r.nisd ?? '', r.nisn ?? '', r.classroom_name ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
    return [...out].sort((a, b) => {
      let av: string | number
      let bv: string | number
      switch (sortKey) {
        case 'role':
          av = ROLE_LABELS[a.primary_role] ?? a.primary_role
          bv = ROLE_LABELS[b.primary_role] ?? b.primary_role
          break
        case 'class':
          av = a.classroom_name ?? ''
          bv = b.classroom_name ?? ''
          break
        case 'menu':
          av = a.current_label ?? a.current_path ?? ''
          bv = b.current_label ?? b.current_path ?? ''
          break
        case 'status':
          av = a.is_online ? 0 : 1
          bv = b.is_online ? 0 : 1
          break
        case 'login':
          av = a.last_login ? new Date(a.last_login).getTime() : 0
          bv = b.last_login ? new Date(b.last_login).getTime() : 0
          break
        default:
          av = a.full_name
          bv = b.full_name
      }
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' })
      if (cmp !== 0) return sortDir === 'asc' ? cmp : -cmp
      return a.full_name.localeCompare(b.full_name, 'id', { sensitivity: 'base' })
    })
  }, [rows, query, sortKey, sortDir])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, onlyOnline, sortKey, sortDir, pagination.setPage])

  const exportRows = filtered.map((r, i) => {
    const device = parseDevice(r.user_agent)
    return [
      i + 1,
      r.full_name,
      ROLE_LABELS[r.primary_role] ?? r.primary_role,
      r.nisn ?? r.nisd ?? '—',
      r.classroom_name ?? '—',
      r.current_label ?? r.current_path ?? '—',
      r.is_online ? 'Online' : 'Offline',
      `${device.browser} ${device.version}`.trim(),
      device.device,
      device.os,
      formatDateTime(r.last_login),
    ]
  })

  const detailDevice = detailFor ? parseDevice(detailFor.user_agent) : null

  return (
    <div>
      <PageHeader
        title="Monitoring Pengguna"
        description="Status login, menu yang sedang aktif, dan login terakhir. Admin/Operator/Kepala Sekolah melihat semua; Guru/Walas sesuai kelas/mapel yang menjadi tugasnya."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TableExportToolbar
              title="Monitoring Pengguna"
              subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
                selectedSemester?.name ?? ''
              }`}
              columns={[
                'No', 'Nama', 'Role', 'NISN/NIPD', 'Kelas', 'Menu Aktif', 'Status',
                'Browser', 'Perangkat', 'OS', 'Login Terakhir',
              ]}
              rows={exportRows}
              disabled={filtered.length === 0}
            />
            <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="h-4 w-4" /> Muat ulang
            </button>
          </div>
        }
      />

      <div className="mb-4 space-y-2">
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void load()
            }}
            placeholder="Cari nama / NIPD / NISN / kelas…"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyOnline} onChange={(e) => setOnlyOnline(e.target.checked)} /> Online saja
        </label>
        <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
          <Search className="h-4 w-4" /> Cari
        </button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat status pengguna…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Activity className="h-5 w-5" />} title="Tidak ada pengguna" description="Ubah filter/pencarian." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('role')}>
                      Role <SortIcon column="role" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('class')}>
                      Kelas <SortIcon column="class" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('menu')}>
                      Menu Aktif <SortIcon column="menu" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('status')}>
                      Status <SortIcon column="status" />
                    </button>
                  </th>
                  <th className="th">Perangkat</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('login')}>
                      Login Terakhir <SortIcon column="login" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r) => {
                  const device = parseDevice(r.user_agent)
                  return (
                    <tr key={r.user_id} className="hover:bg-slate-50/60">
                      <td className="td">
                        <div className="font-medium text-slate-800">{r.full_name}</div>
                        <div className="text-[11px] text-slate-400">{r.email ?? '—'}</div>
                      </td>
                      <td className="td">
                        <Badge tone="violet">{ROLE_LABELS[r.primary_role] ?? r.primary_role}</Badge>
                      </td>
                      <td className="td">{r.classroom_name ?? '—'}</td>
                      <td className="td">
                        <div className="text-slate-700">{r.current_label ?? '—'}</div>
                        <div className="font-mono text-[10px] text-slate-400">{r.current_path ?? ''}</div>
                      </td>
                      <td className="td">
                        {r.is_online ? <Badge tone="green">Online</Badge> : <Badge tone="slate">Offline</Badge>}
                      </td>
                      <td className="td text-xs">
                        <div className="flex items-center gap-1 text-slate-600">
                          <Laptop className="h-3.5 w-3.5 text-slate-400" />
                          {device.browser} · {device.os}
                        </div>
                        <button
                          type="button"
                          className="mt-0.5 text-[11px] font-medium text-brand-600 hover:underline"
                          onClick={() => setDetailFor(r)}
                        >
                          Detail perangkat
                        </button>
                      </td>
                      <td className="td text-xs">{formatDateTime(r.last_login)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={filtered.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            itemLabel="pengguna"
          />
        </div>
      )}

      {detailFor && detailDevice && (
        <Modal
          title={`Detail Pengguna · ${detailFor.full_name}`}
          description="Informasi sesi dan perangkat yang dipakai saat terakhir terlihat."
          onClose={() => setDetailFor(null)}
          size="md"
        >
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span className="text-slate-500">Status</span>
              {detailFor.is_online ? <Badge tone="green">Online</Badge> : <Badge tone="slate">Offline</Badge>}
            </div>
            <dl className="divide-y divide-slate-100">
              {[
                ['Nama', detailFor.full_name],
                ['Email akun', detailFor.email ?? '—'],
                ['Role', ROLE_LABELS[detailFor.primary_role] ?? detailFor.primary_role],
                ['Kelas', detailFor.classroom_name ?? '—'],
                ['NISN / NIPD', detailFor.nisn ?? detailFor.nisd ?? '—'],
                ['Menu aktif', detailFor.current_label ?? '—'],
                ['Path', detailFor.current_path ?? '—'],
                ['Login terakhir', formatDateTime(detailFor.last_login)],
                ['Terakhir terlihat', formatDateTime(detailFor.last_seen_at)],
                ['Pertama terlihat', formatDateTime(detailFor.first_seen_at)],
                ['Jenis perangkat', detailDevice.device],
                ['Model / Merk', detailDevice.model],
                ['Browser', `${detailDevice.browser} ${detailDevice.version}`.trim()],
                ['Sistem operasi', detailDevice.os],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-3 py-1.5">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className="text-right font-medium text-slate-800">{value}</dd>
                </div>
              ))}
            </dl>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">User agent</div>
              <div className="max-h-24 overflow-auto rounded-lg bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
                {detailFor.user_agent ?? '—'}
              </div>
            </div>
            <div className="flex justify-end">
              <button className="btn-secondary" onClick={() => setDetailFor(null)}>Tutup</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
