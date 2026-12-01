import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (pageSize: number) => void
  pageSizes?: number[]
  itemLabel?: string
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizes = [10, 25, 50, -1],
  itemLabel = 'baris',
}: PaginationProps) {
  const showAll = pageSize === -1
  const totalPages = showAll ? 1 : Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, page), totalPages)
  const start = total === 0 ? 0 : showAll ? 1 : (current - 1) * pageSize + 1
  const end = showAll ? total : Math.min(current * pageSize, total)

  const pages = useMemo(() => {
    const list: number[] = []
    const from = Math.max(1, current - 2)
    const to = Math.min(totalPages, current + 2)
    for (let i = from; i <= to; i++) list.push(i)
    return list
  }, [current, totalPages])

  return (
    <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2">
        <span>
          Menampilkan <b className="text-slate-700">{start}</b>–<b className="text-slate-700">{end}</b>{' '}
          dari <b className="text-slate-700">{total}</b> {itemLabel}
        </span>
        {onPageSizeChange && (
          <select
            className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs"
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value))
              onPageChange(1)
            }}
            aria-label="Baris per halaman"
          >
            {pageSizes.map((n) => (
              <option key={n} value={n}>
                {n === -1 ? 'Semua' : `${n}/hal`}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="rounded-md border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          onClick={() => onPageChange(current - 1)}
          disabled={current <= 1}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        {pages[0] > 1 && (
          <>
            <button
              type="button"
              className="min-w-[26px] rounded-md border border-slate-300 bg-white px-1.5 py-1 hover:bg-slate-50"
              onClick={() => onPageChange(1)}
            >
              1
            </button>
            {pages[0] > 2 && <span className="px-0.5">…</span>}
          </>
        )}
        {pages.map((p) => (
          <button
            key={p}
            type="button"
            className={
              p === current
                ? 'min-w-[26px] rounded-md border border-brand-600 bg-brand-600 px-1.5 py-1 font-semibold text-white'
                : 'min-w-[26px] rounded-md border border-slate-300 bg-white px-1.5 py-1 hover:bg-slate-50'
            }
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        ))}
        {pages[pages.length - 1] < totalPages && (
          <>
            {pages[pages.length - 1] < totalPages - 1 && <span className="px-0.5">…</span>}
            <button
              type="button"
              className="min-w-[26px] rounded-md border border-slate-300 bg-white px-1.5 py-1 hover:bg-slate-50"
              onClick={() => onPageChange(totalPages)}
            >
              {totalPages}
            </button>
          </>
        )}
        <button
          type="button"
          className="rounded-md border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          onClick={() => onPageChange(current + 1)}
          disabled={current >= totalPages}
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}

/** State pagination sederhana dengan clamp otomatis saat total berubah. */
export function usePagination(total: number, initialPageSize = 15) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(initialPageSize)
  const showAll = pageSize === -1
  const totalPages = showAll ? 1 : Math.max(1, Math.ceil(total / pageSize))

  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const start = showAll ? 0 : (Math.min(page, totalPages) - 1) * pageSize
  const end = showAll ? total : start + pageSize

  return {
    page: Math.min(page, totalPages),
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    start,
    end,
    slice<T>(rows: T[]): T[] {
      return rows.slice(start, end)
    },
  }
}
