import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface AssignmentRow {
  id: string
  jjm: number
  is_homeroom: boolean
  classroom: { name: string } | null
  subject: { code: string; name: string } | null
  teacher: { full_name: string } | null
  semester: { code: string; name: string } | null
}

type SortKey = 'class' | 'subject' | 'code' | 'teacher'

export default function PembelajaranPage() {
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const [rows, setRows] = useState<AssignmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [subjectFilter, setSubjectFilter] = useState('all')
  const [teacherFilter, setTeacherFilter] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('class')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const data = await fetchAllRows<AssignmentRow>(
          'teaching_assignments',
          'id,jjm,is_homeroom,classroom:classrooms(name),subject:subjects(code,name),teacher:teachers(full_name),semester:semesters(code,name)',
          { orderBy: { column: 'id' } },
        )
        if (!cancelled) setRows(data)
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

  const classOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.classroom?.name).filter((x): x is string => Boolean(x))))
        .filter((name) => tingkatFilter === 'all' || name.startsWith(`${tingkatFilter}.`))
        .sort((a, b) => a.localeCompare(b, 'id')),
    [rows, tingkatFilter],
  )
  const subjectOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.subject?.name).filter((x): x is string => Boolean(x)))).sort(
        (a, b) => a.localeCompare(b, 'id'),
      ),
    [rows],
  )
  const teacherOptions = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.teacher?.full_name).filter((x): x is string => Boolean(x)))).sort(
        (a, b) => a.localeCompare(b, 'id'),
      ),
    [rows],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = rows.filter((r) => {
      const className = r.classroom?.name ?? ''
      if (tingkatFilter !== 'all' && !className.startsWith(`${tingkatFilter}.`)) return false
      if (classFilter !== 'all' && r.classroom?.name !== classFilter) return false
      if (subjectFilter !== 'all' && r.subject?.name !== subjectFilter) return false
      if (teacherFilter !== 'all' && r.teacher?.full_name !== teacherFilter) return false
      if (!q) return true
      return (
        (r.classroom?.name ?? '').toLowerCase().includes(q) ||
        (r.subject?.name ?? '').toLowerCase().includes(q) ||
        (r.subject?.code ?? '').toLowerCase().includes(q) ||
        (r.teacher?.full_name ?? '').toLowerCase().includes(q)
      )
    })
    out.sort((a, b) => {
      const av =
        sortKey === 'class'
          ? a.classroom?.name ?? ''
          : sortKey === 'subject'
            ? a.subject?.name ?? ''
            : sortKey === 'code'
              ? a.subject?.code ?? ''
              : a.teacher?.full_name ?? ''
      const bv =
        sortKey === 'class'
          ? b.classroom?.name ?? ''
          : sortKey === 'subject'
            ? b.subject?.name ?? ''
            : sortKey === 'code'
              ? b.subject?.code ?? ''
              : b.teacher?.full_name ?? ''
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [rows, query, classFilter, tingkatFilter, subjectFilter, teacherFilter, sortKey, sortDir])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, classFilter, tingkatFilter, subjectFilter, teacherFilter, sortKey, sortDir, pagination.setPage])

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

  const exportRows = filtered.map((r, i) => [
    i + 1,
    r.semester?.code ?? '—',
    r.classroom?.name ?? '—',
    r.subject?.name ?? '—',
    r.subject?.code ?? '—',
    r.teacher?.full_name ?? '—',
    r.jjm,
    r.is_homeroom ? 'Wali Kelas' : '—',
  ])

  return (
    <div>
      <PageHeader
        title="Pembelajaran"
        description="Relasi rombel–mapel–guru. Filter kelas/mapel/guru, urutkan kolom, lalu ekspor."
        actions={
          <TableExportToolbar
            title="Pembelajaran"
            subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
              selectedSemester?.name ?? ''
            }`}
            columns={['No', 'Semester', 'Kelas', 'Mapel', 'Kode', 'Guru', 'JJM', 'Wali']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal memuat pembelajaran">{error}</Alert>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kelas / mapel / kode / guru…"
          />
        </div>
        <select
          className="input max-w-[160px]"
          value={tingkatFilter}
          onChange={(e) => { setTingkatFilter(e.target.value); setClassFilter('all') }}
          aria-label="Filter tingkat"
        >
          <option value="all">Semua tingkat</option>
          <option value="7">Tingkat 7</option>
          <option value="8">Tingkat 8</option>
          <option value="9">Tingkat 9</option>
        </select>
        <select className="input max-w-[170px]" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Filter kelas">
          <option value="all">Semua kelas</option>
          {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="input max-w-[200px]" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} aria-label="Filter mapel">
          <option value="all">Semua mapel</option>
          {subjectOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input max-w-[200px]" value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)} aria-label="Filter guru">
          <option value="all">Semua guru</option>
          {teacherOptions.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat pembelajaran…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="Tidak ada pembelajaran" description="Ubah filter atau impor data pembelajaran." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">Semester</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('class')}>
                      Kelas <SortIcon column="class" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('subject')}>
                      Mapel <SortIcon column="subject" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('code')}>
                      Kode <SortIcon column="code" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('teacher')}>
                      Nama Guru <SortIcon column="teacher" />
                    </button>
                  </th>
                  <th className="th">JJM</th>
                  <th className="th">Wali</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                    <td className="td">{r.semester?.code ?? '—'}</td>
                    <td className="td">{r.classroom?.name ?? '—'}</td>
                    <td className="td">{r.subject?.name ?? '—'}</td>
                    <td className="td font-mono text-xs">{r.subject?.code ?? '—'}</td>
                    <td className="td">{r.teacher?.full_name ?? '—'}</td>
                    <td className="td">{r.jjm}</td>
                    <td className="td">
                      {r.is_homeroom ? <Badge tone="green">Wali Kelas</Badge> : <span className="text-slate-400">—</span>}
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
            itemLabel="pembelajaran"
          />
        </div>
      )}
    </div>
  )
}
