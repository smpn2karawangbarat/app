import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  History,
  Upload,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  ShieldCheck,
  FileSpreadsheet,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { ENTITY_BY_KEY } from '../../lib/import-config'
import type { ImportHistoryRow, ImportIssue } from '../../lib/types'
import { PageHeader, Spinner, Alert, EmptyState, StatusBadge, Badge } from '../../components/ui'

const ROLLBACK_WINDOW_DAYS = 7

function withinWindow(createdAt: string) {
  const ms = Date.now() - new Date(createdAt).getTime()
  return ms <= ROLLBACK_WINDOW_DAYS * 24 * 60 * 60 * 1000
}

export default function ImportHistoryPage() {
  const [rows, setRows] = useState<ImportHistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [issues, setIssues] = useState<Record<string, ImportIssue[]>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('dapodik_imports')
      .select(
        'id, entity, status, file_name, row_count, success_count, update_count, skip_count, error_count, review_count, created_at, rolled_back_at, summary',
      )
      .order('created_at', { ascending: false })
      .limit(200)
    if (err) {
      setError(err.message)
      setRows([])
    } else {
      setRows((data ?? []) as unknown as ImportHistoryRow[])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function toggle(row: ImportHistoryRow) {
    if (openId === row.id) {
      setOpenId(null)
      return
    }
    setOpenId(row.id)
    if (!issues[row.id]) {
      const { data, error: err } = await supabase
        .from('import_issues')
        .select('row_number, severity, code, message')
        .eq('import_id', row.id)
        .order('row_number', { ascending: true })
        .limit(500)
      if (!err) {
        setIssues((prev) => ({
          ...prev,
          [row.id]: (data ?? []).map((x) => ({
            row: x.row_number ?? undefined,
            severity: x.severity,
            code: x.code,
            message: x.message,
          })) as ImportIssue[],
        }))
      }
    }
  }

  async function rollback(row: ImportHistoryRow) {
    const label = ENTITY_BY_KEY[row.entity]?.label ?? row.entity
    const ok = window.confirm(
      `Batalkan import ${label}?\n\nFile: ${row.file_name ?? '-'}\nWaktu: ${new Date(
        row.created_at,
      ).toLocaleString('id-ID')}\n\nRecord yang dibuat akan dihapus dan record yang diperbarui akan dipulihkan.`,
    )
    if (!ok) return

    setBusyId(row.id)
    setNotice(null)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('import_rollback', {
        p_import_id: row.id,
      })
      if (rpcError) {
        setNotice({ tone: 'error', text: rpcError.message })
      } else {
        const res = data as { ok: boolean; error?: string; deleted?: number; restored?: number }
        if (res?.ok) {
          setNotice({
            tone: 'success',
            text: `Rollback berhasil. ${res.deleted ?? 0} record dihapus, ${res.restored ?? 0} record dipulihkan.`,
          })
        } else {
          setNotice({ tone: 'error', text: res?.error ?? 'Rollback ditolak.' })
        }
        await load()
      }
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Riwayat Import Dapodik"
        description="Setiap sesi import tercatat lengkap dengan jumlah baris, issue, backup before-image, dan status rollback."
        actions={
          <Link to="/import" className="btn-primary">
            <Upload className="h-4 w-4" /> Import Baru
          </Link>
        }
      />

      {notice && (
        <div className="mb-4">
          <Alert tone={notice.tone}>{notice.text}</Alert>
        </div>
      )}
      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal memuat riwayat">
            {error}
          </Alert>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat riwayat…
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="Belum ada riwayat import"
          description="Riwayat akan muncul setelah Anda mengimpor data dari wizard."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th w-8"></th>
                  <th className="th">Waktu</th>
                  <th className="th">Entitas</th>
                  <th className="th">File</th>
                  <th className="th">Status</th>
                  <th className="th">Hasil</th>
                  <th className="th">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const expanded = openId === row.id
                  const canRollback =
                    !row.rolled_back_at &&
                    ['completed', 'completed_with_warnings'].includes(row.status) &&
                    withinWindow(row.created_at)
                  const rowIssues = issues[row.id]
                  return (
                    <ImportRow
                      key={row.id}
                      row={row}
                      expanded={expanded}
                      issues={rowIssues}
                      canRollback={canRollback}
                      busy={busyId === row.id}
                      onToggle={() => void toggle(row)}
                      onRollback={() => void rollback(row)}
                    />
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
            Rollback tersedia 7 hari setelah import, hanya untuk SuperAdmin/Operator.
          </div>
        </div>
      )}
    </div>
  )
}

function ImportRow({
  row,
  expanded,
  issues,
  canRollback,
  busy,
  onToggle,
  onRollback,
}: {
  row: ImportHistoryRow
  expanded: boolean
  issues?: ImportIssue[]
  canRollback: boolean
  busy: boolean
  onToggle: () => void
  onRollback: () => void
}) {
  const entityLabel = ENTITY_BY_KEY[row.entity]?.label ?? row.entity
  const summary = (row.summary ?? {}) as Record<string, unknown>
  const failure = typeof summary.failure === 'string' ? summary.failure : null

  return (
    <>
      <tr className="hover:bg-slate-50/60">
        <td className="td">
          <button className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={onToggle}>
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        </td>
        <td className="td whitespace-nowrap">
          <div className="text-xs text-slate-700">
            {new Date(row.created_at).toLocaleDateString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-400">
            {new Date(row.created_at).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </td>
        <td className="td">
          <div className="text-sm font-medium text-slate-800">{entityLabel}</div>
          <div className="text-[11px] text-slate-400">{row.entity}</div>
        </td>
        <td className="td">
          <div className="flex max-w-[220px] items-center gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate text-xs" title={row.file_name ?? ''}>
              {row.file_name ?? '—'}
            </span>
          </div>
        </td>
        <td className="td">
          <StatusBadge status={row.status} />
          {row.rolled_back_at && (
            <div className="mt-1 text-[10px] text-slate-400">
              {new Date(row.rolled_back_at).toLocaleDateString('id-ID')}
            </div>
          )}
        </td>
        <td className="td">
          <div className="flex flex-wrap gap-1 text-[11px]">
            <Badge>{row.row_count} baris</Badge>
            {row.success_count > 0 && <Badge tone="green">+{row.success_count} record</Badge>}
            {row.update_count > 0 && <Badge tone="blue">{row.update_count} update</Badge>}
            {row.error_count > 0 && <Badge tone="red">{row.error_count} error</Badge>}
            {row.review_count > 0 && <Badge tone="amber">{row.review_count} review</Badge>}
          </div>
        </td>
        <td className="td">
          {canRollback ? (
            <button className="btn-secondary !px-2 !py-1 text-xs" onClick={onRollback} disabled={busy}>
              {busy ? <Spinner /> : <RotateCcw className="h-3.5 w-3.5" />} Rollback
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">—</span>
          )}
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={7} className="bg-slate-50/70 px-4 py-3">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <AlertTriangle className="h-3.5 w-3.5" /> Issue ({issues?.length ?? 0})
                </div>
                {!issues ? (
                  <div className="text-xs text-slate-400">Memuat issue…</div>
                ) : issues.length === 0 ? (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-600">
                    <ShieldCheck className="h-3.5 w-3.5" /> Tidak ada issue tercatat.
                  </div>
                ) : (
                  <ul className="max-h-56 space-y-1 overflow-auto text-xs">
                    {issues.slice(0, 200).map((i, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Badge tone={i.severity === 'error' ? 'red' : i.severity === 'review' ? 'violet' : 'amber'}>
                          {i.severity}
                        </Badge>
                        <span className="text-slate-600">
                          {i.row ? `Baris ${i.row}: ` : ''}
                          {i.message}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Ringkasan
                </div>
                <dl className="space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">File hash</dt>
                    <dd className="max-w-[180px] truncate font-mono text-[10px] text-slate-600">
                      {String((summary.file_hash as string) ?? '—')}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Dilewati</dt>
                    <dd className="text-slate-700">{row.skip_count}</dd>
                  </div>
                  {failure && (
                    <div className="rounded bg-red-50 px-2 py-1 text-red-700">{failure}</div>
                  )}
                </dl>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
