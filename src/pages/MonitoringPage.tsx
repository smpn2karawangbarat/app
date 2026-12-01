import { useEffect, useMemo, useState } from 'react'
import { Activity, RefreshCw, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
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
  current_path: string | null
  current_label: string | null
  is_online: boolean
  last_login: string | null
  nisd: string | null
  nisn: string | null
  classroom_name: string | null
}

export default function MonitoringPage() {
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const [rows, setRows] = useState<PresenceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyOnline, setOnlyOnline] = useState(false)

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) =>
      [r.full_name, r.email ?? '', r.nisd ?? '', r.nisn ?? '', r.classroom_name ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [rows, query])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, onlyOnline, pagination.setPage])

  const exportRows = filtered.map((r, i) => [
    i + 1,
    r.full_name,
    ROLE_LABELS[r.primary_role] ?? r.primary_role,
    r.nisn ?? r.nisd ?? '—',
    r.classroom_name ?? '—',
    r.current_label ?? r.current_path ?? '—',
    r.is_online ? 'Online' : 'Offline',
    r.last_login ? new Date(r.last_login).toLocaleString('id-ID') : '—',
  ])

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
              columns={['No', 'Nama', 'Role', 'NISN/NIPD', 'Kelas', 'Menu Aktif', 'Status', 'Login Terakhir']}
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
                  <th className="th">Nama</th>
                  <th className="th">Role</th>
                  <th className="th">NISN/NIPD</th>
                  <th className="th">Kelas</th>
                  <th className="th">Menu Aktif</th>
                  <th className="th">Status</th>
                  <th className="th">Login Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r) => (
                  <tr key={r.user_id} className="hover:bg-slate-50/60">
                    <td className="td">
                      <div className="font-medium text-slate-800">{r.full_name}</div>
                      <div className="text-[11px] text-slate-400">{r.email ?? '—'}</div>
                    </td>
                    <td className="td">
                      <Badge tone="violet">{ROLE_LABELS[r.primary_role] ?? r.primary_role}</Badge>
                    </td>
                    <td className="td font-mono text-xs">{r.nisn ?? r.nisd ?? '—'}</td>
                    <td className="td">{r.classroom_name ?? '—'}</td>
                    <td className="td">
                      <div className="text-slate-700">{r.current_label ?? '—'}</div>
                      <div className="font-mono text-[10px] text-slate-400">{r.current_path ?? ''}</div>
                    </td>
                    <td className="td">
                      {r.is_online ? <Badge tone="green">Online</Badge> : <Badge tone="slate">Offline</Badge>}
                    </td>
                    <td className="td text-xs">
                      {r.last_login ? new Date(r.last_login).toLocaleString('id-ID') : '—'}
                    </td>
                  </tr>
                ))}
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
    </div>
  )
}
