import { supabase } from './supabase'

/**
 * Ambil seluruh baris melewati batas `max_rows` PostgREST (default 1000).
 * Query dibangun ulang per halaman agar filter/order tetap konsisten.
 */
export async function fetchAllRows<T>(
  table: string,
  select: string,
  options: {
    orderBy?: { column: string; ascending?: boolean }
    filter?: (query: any) => any
    pageSize?: number
    maxRows?: number
  } = {},
): Promise<T[]> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 1000, 1), 1000)
  const maxRows = options.maxRows ?? 50000
  const out: T[] = []
  let from = 0

  while (from < maxRows) {
    let query: any = supabase.from(table).select(select).range(from, from + pageSize - 1)
    if (options.orderBy) {
      query = query.order(options.orderBy.column, {
        ascending: options.orderBy.ascending ?? true,
      })
    }
    if (options.filter) query = options.filter(query)
    const { data, error } = await query
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < pageSize) break
    from += pageSize
  }

  return out
}
