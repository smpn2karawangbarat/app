import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface SubjectRow {
  id: string
  code: string
  name: string
  curriculum: string | null
  is_active: boolean
}

type SortKey = 'code' | 'name'

export default function MapelPage() {
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const [rows, setRows] = useState<SubjectRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('code')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const data = await fetchAllRows<SubjectRow>(
          'subjects',
          'id,code,name,curriculum,is_active',
          { orderBy: { column: 'code' } },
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = rows.filter(
      (r) =>
        !q ||
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.curriculum ?? '').toLowerCase().includes(q),
    )
    out.sort((a, b) => {
      const av = sortKey === 'code' ? a.code : a.name
      const bv = sortKey === 'code' ? b.code : b.name
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [rows, query, sortKey, sortDir])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, sortKey, sortDir, pagination.setPage])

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
    r.code,
    r.name,
    r.curriculum ?? '—',
    r.is_active ? 'Aktif' : 'Nonaktif',
  ])

  return (
    <div>
      <PageHeader
        title="Mata Pelajaran"
        description="Kode & nama mapel standar Dapodik. Urutkan kode/nama, lalu ekspor."
        actions={
          <TableExportToolbar
            title="Mata Pelajaran"
            subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
              selectedSemester?.name ?? ''
            }`}
            columns={['No', 'Kode', 'Nama Mapel', 'Kurikulum', 'Status']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal memuat mapel">{error}</Alert>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari kode / nama mapel…"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat mapel…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="Tidak ada mapel" description="Impor data mata pelajaran terlebih dahulu." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('code')}>
                      Kode <SortIcon column="code" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama Mapel <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">Kurikulum</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                    <td className="td font-mono text-xs">{r.code}</td>
                    <td className="td font-medium text-slate-800">{r.name}</td>
                    <td className="td">{r.curriculum ?? '—'}</td>
                    <td className="td">
                      {r.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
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
            itemLabel="mapel"
          />
        </div>
      )}
    </div>
  )
}
