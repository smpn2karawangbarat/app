import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Filter,
  Lock,
  Printer,
  RefreshCw,
  Search,
  AlertTriangle,
  Camera,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRpcRows } from '../lib/fetch-all'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { Alert, Badge, EmptyState, PageHeader, Spinner, StatCard } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'
import {
  BIODATA_STATUS_META,
  type BiodataListItem,
  type BiodataWorkflowStatus,
} from '../lib/biodata-types'

export default function BiodataPage() {
  const { context } = useAuth()
  const { selectedAcademicYear } = usePeriod()
  const navigate = useNavigate()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const isAdmin = roles.includes('superadmin') || roles.includes('operator')
  const canQuickEdit = isAdmin || roles.includes('wali_kelas')

  const [rows, setRows] = useState<BiodataListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const [gradeFilter, setGradeFilter] = useState<string>('all')
  const [classFilter, setClassFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [busyFinalize, setBusyFinalize] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    setRows([])
    try {
      const data = await fetchAllRpcRows<BiodataListItem>('biodata_list', {
        p_academic_year_id: selectedAcademicYear?.id ?? null,
        p_grade_level: null,
        p_classroom_id: null,
        p_status: null,
        p_search: null,
      })
      setRows(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
    setLoading(false)
  }, [selectedAcademicYear?.id])

  useEffect(() => {
    void load()
  }, [load])

  const classroomOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; grade_level: number | null }>()
    for (const r of rows) {
      if (r.classroom_id && r.classroom_name) {
        if (gradeFilter !== 'all' && String(r.grade_level) !== gradeFilter) continue
        map.set(r.classroom_id, { id: r.classroom_id, name: r.classroom_name, grade_level: r.grade_level })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }))
  }, [rows, gradeFilter])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (gradeFilter !== 'all' && String(r.grade_level ?? '') !== gradeFilter) return false
      if (classFilter !== 'all' && r.classroom_id !== classFilter) return false
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (!q) return true
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.nisd.toLowerCase().includes(q) ||
        (r.nisn ?? '').toLowerCase().includes(q) ||
        (r.classroom_name ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, gradeFilter, classFilter, statusFilter, search])

  const summary = useMemo(() => {
    const counts: Record<BiodataWorkflowStatus, number> = {
      draft: 0,
      diajukan: 0,
      divalidasi_walas: 0,
      final: 0,
    }
    let review = 0
    let unlisted = 0
    for (const r of rows) {
      counts[r.status] = (counts[r.status] ?? 0) + 1
      if (r.needs_review) review++
      if (r.region_unlisted) unlisted++
    }
    return { total: rows.length, counts, review, unlisted }
  }, [rows])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [gradeFilter, classFilter, statusFilter, search, pagination.setPage])

  const pageRows = filtered.slice(
    (pagination.page - 1) * pagination.pageSize,
    pagination.page * pagination.pageSize,
  )

  const selectableOnPage = pageRows.filter((r) => r.status === 'divalidasi_walas')

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllPage() {
    const allSelected =
      selectableOnPage.length > 0 && selectableOnPage.every((r) => selectedIds.has(r.student_id))
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const r of selectableOnPage) {
        if (allSelected) next.delete(r.student_id)
        else next.add(r.student_id)
      }
      return next
    })
  }

  async function finalizeSelected() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    setBusyFinalize(true)
    setError(null)
    setMsg(null)
    const { data, error: err } = await supabase.rpc('biodata_finalize', {
      p_student_ids: ids,
      p_academic_year_id: selectedAcademicYear?.id ?? null,
    })
    setBusyFinalize(false)
    if (err) {
      setError(err.message)
      return
    }
    const res = data as { finalized?: number } | null
    setMsg(`Berhasil memfinalisasi dan mengunci ${res?.finalized ?? ids.length} biodata siswa.`)
    setSelectedIds(new Set())
    await load()
  }

  const printLink = classFilter !== 'all' ? `/biodata/cetak?classroomId=${classFilter}` : '/biodata/cetak'

  return (
    <div>
      <PageHeader
        title="Biodata Rapor Digital"
        description="Kelola pengisian, validasi wali kelas, finalisasi admin, dan pencetakan A4 identitas peserta didik."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => void load()} disabled={loading}>
              <RefreshCw className="h-4 w-4" /> Muat Ulang
            </button>
            <Link to={printLink} className="btn-primary">
              <Printer className="h-4 w-4" /> Cetak Massal A4
            </Link>
          </div>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Terjadi Kesalahan">{error}</Alert>
        </div>
      )}
      {msg && (
        <div className="mb-4">
          <Alert tone="success" title="Berhasil">{msg}</Alert>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Total Siswa" value={summary.total} icon={<FileText className="h-5 w-5" />} tone="brand" />
        <StatCard label="Draf" value={summary.counts.draft} icon={<Filter className="h-5 w-5" />} tone="amber" />
        <StatCard label="Diajukan" value={summary.counts.diajukan} icon={<ClipboardCheck className="h-5 w-5" />} tone="blue" />
        <StatCard label="Divalidasi Walas" value={summary.counts.divalidasi_walas} icon={<CheckCircle2 className="h-5 w-5" />} tone="violet" />
        <StatCard label="Final (Terkunci)" value={summary.counts.final} icon={<Lock className="h-5 w-5" />} tone="brand" />
      </div>

      {(summary.review > 0 || summary.unlisted > 0) && (
        <div className="mb-4 flex flex-wrap gap-3">
          {summary.review > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {summary.review} biodata ditandai <strong>Perlu Ditinjau</strong> karena perubahan oleh Orang Tua.
            </div>
          )}
          {summary.unlisted > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {summary.unlisted} siswa memakai Kelurahan/Desa di luar daftar referensi wilayah (dicetak tanpa awalan).
            </div>
          )}
        </div>
      )}

      <div className="card card-pad mb-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Tingkat</label>
            <select
              className="input"
              value={gradeFilter}
              onChange={(e) => {
                setGradeFilter(e.target.value)
                setClassFilter('all')
              }}
            >
              <option value="all">Semua Tingkat</option>
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
            </select>
          </div>
          <div>
            <label className="label">Rombel</label>
            <select className="input" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="all">Semua Rombel</option>
              {classroomOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Status Biodata</label>
            <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">Semua Status</option>
              <option value="draft">Draf</option>
              <option value="diajukan">Diajukan</option>
              <option value="divalidasi_walas">Divalidasi Walas</option>
              <option value="final">Final</option>
            </select>
          </div>
          <div>
            <label className="label">Cari Siswa</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                className="input pl-9"
                placeholder="Nama, NIPD, atau NISN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {isAdmin && selectedIds.size > 0 && (
          <div className="mt-4 flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-3 py-2">
            <span className="text-sm font-medium text-brand-800">
              {selectedIds.size} siswa berstatus Divalidasi Walas dipilih
            </span>
            <button
              type="button"
              className="btn-primary !py-1.5 text-xs"
              onClick={() => void finalizeSelected()}
              disabled={busyFinalize}
            >
              {busyFinalize ? <Spinner /> : <Lock className="h-3.5 w-3.5" />}
              Finalisasi & Kunci Terpilih
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
          <Spinner /> Memuat daftar biodata...
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada data biodata"
          description="Tidak ada siswa yang sesuai dengan filter atau penugasan wali kelas Anda."
          icon={<FileText className="h-6 w-6" />}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {isAdmin && (
                    <th className="th w-10">
                      <input
                        type="checkbox"
                        checked={selectableOnPage.length > 0 && selectableOnPage.every((r) => selectedIds.has(r.student_id))}
                        onChange={toggleSelectAllPage}
                        disabled={selectableOnPage.length === 0}
                        title="Pilih semua baris Divalidasi Walas di halaman ini"
                      />
                    </th>
                  )}
                  <th className="th">Peserta Didik</th>
                  <th className="th">NIPD / NISN</th>
                  <th className="th">Rombel</th>
                  <th className="th">Kelengkapan</th>
                  <th className="th">Foto</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((row) => {
                  const meta = BIODATA_STATUS_META[row.status] ?? BIODATA_STATUS_META.draft
                  return (
                    <tr
                      key={row.student_id}
                      className={canQuickEdit ? 'hover:bg-slate-50/60 cursor-pointer' : 'hover:bg-slate-50/60'}
                      onDoubleClick={() => {
                        if (canQuickEdit) navigate(`/biodata/${row.student_id}`)
                      }}
                      title={canQuickEdit ? 'Klik 2x pada baris untuk edit biodata' : undefined}
                    >
                      {isAdmin && (
                        <td className="td">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(row.student_id)}
                            onChange={() => toggleSelect(row.student_id)}
                            disabled={row.status !== 'divalidasi_walas'}
                          />
                        </td>
                      )}
                      <td className="td">
                        <div className="font-medium text-slate-900">{row.full_name}</div>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {row.needs_review && <Badge tone="amber">Perlu Ditinjau</Badge>}
                          {row.region_unlisted && <Badge tone="blue">Wilayah di luar daftar</Badge>}
                        </div>
                      </td>
                      <td className="td font-mono text-xs">
                        {row.nisd} {row.nisn ? `/ ${row.nisn}` : ''}
                      </td>
                      <td className="td">{row.classroom_name ?? '—'}</td>
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full bg-brand-600 transition-all"
                              style={{ width: `${row.completeness_pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium text-slate-600">{row.completeness_pct}%</span>
                        </div>
                      </td>
                      <td className="td">
                        {row.has_photo ? (
                          <Badge tone="green">
                            <Camera className="h-3 w-3" /> Ada
                          </Badge>
                        ) : (
                          <Badge tone="slate">Belum</Badge>
                        )}
                      </td>
                      <td className="td">
                        <Badge tone={meta.tone}>
                          {row.locked && <Lock className="h-3 w-3" />}
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="td text-right">
                        <Link to={`/biodata/${row.student_id}`} className="btn-secondary !px-2.5 !py-1 text-xs">
                          Buka Formulir
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-4 py-3">
            <Pagination
              page={pagination.page}
              pageSize={pagination.pageSize}
              total={filtered.length}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          </div>
        </div>
      )}
    </div>
  )
}
