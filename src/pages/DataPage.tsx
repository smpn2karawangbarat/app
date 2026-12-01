import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Search, AlertTriangle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader, Spinner, EmptyState, Alert } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'

export interface ColumnDef<T = Record<string, unknown>> {
  key: string
  label: string
  render?: (row: T) => ReactNode
  className?: string
}

export interface DataPageConfig<T = Record<string, unknown>> {
  title: string
  description: string
  table: string
  select: string
  orderBy?: { column: string; ascending?: boolean }
  columns: ColumnDef<T>[]
  searchKeys?: string[]
  note?: ReactNode
  emptyTitle?: string
}

function get(row: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[key]
    return undefined
  }, row)
}

export default function DataPage<T extends Record<string, unknown>>({
  config,
}: {
  config: DataPageConfig<T>
}) {
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      let q = supabase.from(config.table).select(config.select).limit(2000)
      if (config.orderBy) q = q.order(config.orderBy.column, { ascending: config.orderBy.ascending ?? true })
      const { data, error: err } = await q
      if (cancelled) return
      if (err) {
        setError(err.message)
        setRows([])
      } else {
        setRows((data ?? []) as unknown as T[])
      }
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [config.table, config.select, config.orderBy?.column, config.orderBy?.ascending])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return rows
    const keys = config.searchKeys?.length
      ? config.searchKeys
      : config.columns.map((c) => c.key)
    return rows.filter((row) =>
      keys.some((k) => String(get(row as Record<string, unknown>, k) ?? '').toLowerCase().includes(term)),
    )
  }, [rows, query, config.searchKeys, config.columns])

  const pagination = usePagination(filtered.length, 15)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  return (
    <div>
      <PageHeader
        title={config.title}
        description={config.description}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input w-64 pl-9"
              placeholder="Cari…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        }
      />

      {config.note && <div className="mb-4">{config.note}</div>}

      {error ? (
        <Alert tone="error" title="Gagal memuat data">
          {error}
        </Alert>
      ) : loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat data…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={config.emptyTitle ?? 'Belum ada data'}
          description={
            query
              ? 'Tidak ada baris yang cocok dengan pencarian.'
              : 'Data akan muncul setelah diimpor atau ditambahkan.'
          }
          icon={<AlertTriangle className="h-5 w-5" />}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            <span>
              Menampilkan <b className="text-slate-700">{filtered.length}</b> dari {rows.length} baris
            </span>
            <span className="hidden sm:inline">Hak akses mengikuti RLS</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  {config.columns.map((c) => (
                    <th key={c.key} className="th">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((row, idx) => (
                  <tr key={String((row as Record<string, unknown>).id ?? idx)} className="hover:bg-slate-50/60">
                    {config.columns.map((c) => (
                      <td key={c.key} className={`td ${c.className ?? ''}`}>
                        {c.render ? c.render(row) : String(get(row as Record<string, unknown>, c.key) ?? '—')}
                      </td>
                    ))}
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
            itemLabel="baris"
          />
        </div>
      )}
    </div>
  )
}
