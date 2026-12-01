import { useEffect, useMemo, useState } from 'react'
import {
  ScrollText,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  KeyRound,
  Eye,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../../components/ui'

/* ========================================================================== */
/* Pengguna & Role — lihat UsersPage.tsx (B-12)                               */
/* ========================================================================== */
export { UsersPage } from './UsersPage'

/* ========================================================================== */
/* Audit Log                                                                  */
/* ========================================================================== */

interface AuditRow {
  id: number
  changed_at: string
  action: string
  table_name: string
  record_id: string | null
  actor_id: string | null
  actor: { full_name: string } | null
  metadata: Record<string, unknown> | null
}

export function AuditLogPage() {
  const [rows, setRows] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      const { data, error: err } = await supabase
        .from('audit_logs')
        .select('id, changed_at, action, table_name, record_id, actor_id, actor:users(full_name), metadata')
        .order('changed_at', { ascending: false })
        .limit(200)
      if (cancelled) return
      if (err) setError(err.message)
      else setRows((data ?? []) as unknown as AuditRow[])
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="Jejak aktivitas import, rollback, dan perubahan data. Hanya SuperAdmin dan Kepala Sekolah yang dapat membaca."
      />
      {error ? (
        <Alert tone="error" title="Gagal memuat audit log">
          {error}
        </Alert>
      ) : loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat audit log…
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<ScrollText className="h-5 w-5" />} title="Belum ada aktivitas tercatat" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Waktu</th>
                  <th className="th">Aksi</th>
                  <th className="th">Tabel</th>
                  <th className="th">Record</th>
                  <th className="th">Aktor</th>
                  <th className="th">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="td whitespace-nowrap text-xs">
                      {new Date(r.changed_at).toLocaleString('id-ID')}
                    </td>
                    <td className="td">
                      <Badge
                        tone={
                          r.action === 'IMPORT'
                            ? 'blue'
                            : r.action === 'ROLLBACK'
                              ? 'violet'
                              : r.action === 'DELETE'
                                ? 'red'
                                : 'slate'
                        }
                      >
                        {r.action}
                      </Badge>
                    </td>
                    <td className="td font-mono text-xs">{r.table_name}</td>
                    <td className="td max-w-[160px] truncate font-mono text-[10px]">{r.record_id ?? '—'}</td>
                    <td className="td text-xs">{r.actor?.full_name ?? '—'}</td>
                    <td className="td max-w-[280px] truncate font-mono text-[10px] text-slate-500">
                      {r.metadata ? JSON.stringify(r.metadata) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

/* ========================================================================== */
/* Keamanan & RLS                                                             */
/* ========================================================================== */

interface Overview {
  tables: { table: string; rls_enabled: boolean; policy_count: number }[]
  functions: { function: string; security_definer: boolean }[]
  checked_at: string
}

export function SecurityPage() {
  const [data, setData] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setError(null)
    const { data: res, error: err } = await supabase.rpc('security_overview')
    if (err) setError(err.message)
    else setData(res as Overview)
    setLoading(false)
  }

  useEffect(() => {
    void load()
  }, [])

  const protectedCount = useMemo(
    () => data?.tables.filter((t) => t.rls_enabled).length ?? 0,
    [data],
  )

  return (
    <div>
      <PageHeader
        title="Keamanan & RLS"
        description="Status Row Level Security dan fungsi backend yang menjaga isolasi data antar sekolah dan antar peran."
        actions={
          <button className="btn-secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" /> Muat ulang
          </button>
        }
      />

      {error ? (
        <Alert tone="error" title="Gagal memuat ringkasan keamanan">
          {error}
        </Alert>
      ) : loading || !data ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memeriksa katalog database…
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Tabel terproteksi
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {protectedCount}
                <span className="text-sm font-normal text-slate-400"> / {data.tables.length}</span>
              </div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Policy RLS</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.tables.reduce((n, t) => n + t.policy_count, 0)}
              </div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Fungsi security definer
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.functions.filter((f) => f.security_definer).length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="card overflow-hidden lg:col-span-2">
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span className="text-sm font-semibold text-slate-800">Status RLS per tabel</span>
              </div>
              <div className="max-h-[420px] overflow-auto">
                <table className="min-w-full divide-y divide-slate-100">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">Tabel</th>
                      <th className="th">RLS</th>
                      <th className="th">Policy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.tables.map((t) => (
                      <tr key={t.table}>
                        <td className="td font-mono text-xs">{t.table}</td>
                        <td className="td">
                          {t.rls_enabled ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                              <XCircle className="h-3.5 w-3.5" /> Nonaktif
                            </span>
                          )}
                        </td>
                        <td className="td">
                          {t.policy_count > 0 ? (
                            <Badge tone="green">{t.policy_count}</Badge>
                          ) : (
                            <Badge tone="red">0</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-4">
              <div className="card card-pad">
                <div className="mb-2 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-brand-600" />
                  <h3 className="text-sm font-semibold text-slate-800">Aturan akses inti</h3>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  <li className="flex gap-1.5">
                    <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" /> Semua tabel difilter
                    <code className="rounded bg-slate-100 px-1">school_id</code>
                  </li>
                  <li>SuperAdmin/Operator: tulis data referensi & import.</li>
                  <li>Kepala Sekolah: baca seluruh data sekolah + audit.</li>
                  <li>Guru: hanya kelas/mapel yang diampu.</li>
                  <li>Wali Kelas: kelas yang menjadi tanggung jawabnya.</li>
                  <li>Siswa: hanya data dirinya sendiri.</li>
                </ul>
              </div>

              <div className="card card-pad">
                <div className="mb-2 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-slate-800">Uji isolasi</h3>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  Uji otomatis end-to-end tersedia di <code>scripts/test-e2e.mjs</code>. Skrip login
                  sebagai tiap peran dan memastikan data di luar kewenangan tidak dapat dibaca.
                </p>
              </div>
            </div>
          </div>

          <div className="card mt-4 overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800">
              Fungsi backend kritis
            </div>
            <div className="flex flex-wrap gap-1.5 p-4">
              {data.functions.map((f) => (
                <Badge key={f.function} tone={f.security_definer ? 'green' : 'slate'}>
                  {f.function}
                  {f.security_definer ? ' · definer' : ''}
                </Badge>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
