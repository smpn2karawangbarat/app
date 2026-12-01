import { useEffect, useMemo, useState } from 'react'
import { Search, ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface StudentRow {
  id: string
  full_name: string
  nisd: string
  nisn: string | null
  gender: 'L' | 'P' | null
  status: string
}

interface MembershipRow {
  student_id: string
  academic_year_id: string
  is_active: boolean
  classroom: { id: string; name: string } | null
}

type SortKey = 'name' | 'kelas'
type SortDir = 'asc' | 'desc'

export default function SiswaPage() {
  const { context } = useAuth()
  const { selectedAcademicYearId, selectedAcademicYear, selectedSemester } = usePeriod()
  const [students, setStudents] = useState<StudentRow[]>([])
  const [memberships, setMemberships] = useState<MembershipRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [studentRows, membershipRows] = await Promise.all([
          fetchAllRows<StudentRow>(
            'students',
            'id,full_name,nisd,nisn,gender,status',
            { orderBy: { column: 'full_name' } },
          ),
          fetchAllRows<MembershipRow>(
            'class_memberships',
            'student_id,academic_year_id,is_active,classroom:classrooms(id,name)',
            { filter: (q) => q.eq('is_active', true) },
          ),
        ])
        if (!cancelled) {
          setStudents(studentRows)
          setMemberships(membershipRows)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const classByStudent = useMemo(() => {
    const map = new Map<string, string>()
    const preferred = new Map<string, string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id === selectedAcademicYearId) {
        if (!preferred.has(m.student_id)) preferred.set(m.student_id, m.classroom.name)
      } else if (!map.has(m.student_id)) {
        map.set(m.student_id, m.classroom.name)
      }
    }
    for (const [id, name] of preferred) map.set(id, name)
    return map
  }, [memberships, selectedAcademicYearId])

  const classOptions = useMemo(() => {
    const names = new Set<string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id !== selectedAcademicYearId) continue
      names.add(m.classroom.name)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'))
  }, [memberships, selectedAcademicYearId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = students.filter((s) => {
      const kelas = classByStudent.get(s.id) ?? ''
      if (classFilter === '__none__' && kelas) return false
      if (classFilter !== 'all' && classFilter !== '__none__' && kelas !== classFilter) return false
      if (!q) return true
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.nisd.toLowerCase().includes(q) ||
        (s.nisn ?? '').toLowerCase().includes(q) ||
        kelas.toLowerCase().includes(q)
      )
    })
    out.sort((a, b) => {
      const av = sortKey === 'name' ? a.full_name : classByStudent.get(a.id) ?? ''
      const bv = sortKey === 'name' ? b.full_name : classByStudent.get(b.id) ?? ''
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [students, query, classFilter, sortKey, sortDir, classByStudent])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, classFilter, pagination.setPage])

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

  const exportRows = filtered.map((s, i) => [
    i + 1,
    s.full_name,
    s.nisd,
    s.nisn ?? '—',
    classByStudent.get(s.id) ?? '—',
    s.gender ?? '—',
    s.status,
  ])

  return (
    <div>
      <PageHeader
        title="Peserta Didik"
        description="Data siswa dan kelas dari keanggotaan rombel. Filter kelas, urutkan nama/kelas, lalu ekspor."
        actions={
          <TableExportToolbar
            title="Peserta Didik"
            subtitle={`${context?.school_name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
              selectedSemester?.name ?? ''
            }`}
            columns={['No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'JK', 'Status']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal memuat siswa">{error}</Alert>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / NIPD / NISN / kelas…"
          />
        </div>
        <select
          className="input max-w-[220px]"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="Filter kelas"
        >
          <option value="all">Semua kelas</option>
          {classOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
          <option value="__none__">Tanpa kelas</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat siswa…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada siswa"
          description="Ubah filter atau pastikan data siswa/anggota rombel sudah diimpor."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">NIPD</th>
                  <th className="th">NISN</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('kelas')}>
                      Kelas <SortIcon column="kelas" />
                    </button>
                  </th>
                  <th className="th">JK</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                    <td className="td font-medium text-slate-800">{s.full_name}</td>
                    <td className="td font-mono text-xs">{s.nisd}</td>
                    <td className="td font-mono text-xs">{s.nisn || '—'}</td>
                    <td className="td">
                      {classByStudent.get(s.id) ? (
                        <Badge tone="blue">{classByStudent.get(s.id)}</Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="td">{s.gender ?? '—'}</td>
                    <td className="td">{s.status}</td>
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
            itemLabel="siswa"
          />
        </div>
      )}
    </div>
  )
}
