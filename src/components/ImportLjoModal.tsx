import { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Link2, RefreshCw, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Alert, Badge, Spinner } from '../components/ui'
import { Modal } from '../components/Modal'

type PreviewStatus = 'valid' | 'warning' | 'error' | 'existing' | 'duplicate'

interface LjoRow {
  timestamp: string
  email: string
  score: string
  name: string
  participant_no: string
  class: string
  email_learning: string
  subject: string
  started: string
  answers: string
  device: string
  submitted: string
}

interface PreviewRow {
  row_no: number
  status: PreviewStatus
  action: 'import' | 'skip'
  message: string
  participant_no: string | null
  name: string | null
  class: string | null
  subject: string | null
  score: number | null
  correct_count: number
  score_sheet: number | null
  score_source: string | null
  answers_count: number
}

interface PreviewResult {
  ok: boolean
  dry_run: boolean
  total: number
  valid: number
  warning: number
  error: number
  existing: number
  duplicate: number
  importable: number
  skipped: number
  imported: number
  updated: number
  score_computed: number
  score_sheet_used: number
  score_mismatch: number
  rows: PreviewRow[]
}

interface PreparedRow {
  row: LjoRow
  rowNo: number
}

const BATCH_SIZE = 400

function normKey(value: string) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function prepareRows(rows: LjoRow[]) {
  const seen = new Map<string, number>()
  const unique: PreparedRow[] = []
  const duplicates: PreviewRow[] = []
  rows.forEach((row, index) => {
    const identity = normKey(row.participant_no) || normKey(row.email_learning || row.email) || normKey(row.name)
    const key = identity && normKey(row.subject) ? `${identity}|${normKey(row.subject)}` : ''
    if (key && seen.has(key)) {
      duplicates.push({
        row_no: index + 2,
        status: 'duplicate',
        action: 'skip',
        message: `Duplikat dengan baris ${seen.get(key)}`,
        participant_no: row.participant_no || null,
        name: row.name || null,
        class: row.class || null,
        subject: row.subject || null,
        score: null,
        correct_count: 0,
        score_sheet: null,
        score_source: null,
        answers_count: row.answers ? row.answers.split(/[|,;/\s]+/).filter(Boolean).length : 0,
      })
      return
    }
    if (key) seen.set(key, index + 2)
    unique.push({ row, rowNo: index + 2 })
  })
  return { unique, duplicates }
}

function emptyResult(total: number): PreviewResult {
  return {
    ok: true, dry_run: true, total, valid: 0, warning: 0, error: 0,
    existing: 0, duplicate: 0, importable: 0, skipped: 0, imported: 0,
    updated: 0, score_computed: 0, score_sheet_used: 0, score_mismatch: 0, rows: [],
  }
}

function addCounts(target: PreviewResult, src: PreviewResult) {
  target.valid += src.valid
  target.warning += src.warning
  target.error += src.error
  target.existing += src.existing
  target.duplicate += src.duplicate
  target.importable += src.importable
  target.skipped += src.skipped
  target.imported += src.imported
  target.updated += src.updated
  target.score_computed += src.score_computed
  target.score_sheet_used += src.score_sheet_used
  target.score_mismatch += src.score_mismatch
}

const HEADER_ALIASES: Record<string, keyof LjoRow> = {
  timestamp: 'timestamp',
  waktupengiriman: 'timestamp',
  emailaddress: 'email',
  email: 'email',
  score: 'score',
  nilai: 'score',
  namalengkap: 'name',
  nama: 'name',
  nomorpeserta: 'participant_no',
  nopeserta: 'participant_no',
  nopesserta: 'participant_no',
  kelas: 'class',
  kls: 'class',
  emailbelajar: 'email_learning',
  emailpembelajaran: 'email_learning',
  matapelajaran: 'subject',
  mapel: 'subject',
  mulai: 'started',
  jawaban: 'answers',
  hpygdigunakan: 'device',
  hp: 'device',
  perangkat: 'device',
  selesai: 'submitted',
}

function normHeader(value: unknown) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function statusBadge(status: PreviewStatus) {
  if (status === 'valid') return <Badge tone="green">Siap</Badge>
  if (status === 'warning') return <Badge tone="amber">Periksa</Badge>
  if (status === 'existing') return <Badge tone="blue">Sudah ada</Badge>
  if (status === 'duplicate') return <Badge tone="violet">Duplikat</Badge>
  return <Badge tone="red">Error</Badge>
}

function fmtScore(value: number | null) {
  if (value === null || value === undefined) return '—'
  return Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })
}

function toCsvUrl(raw: string) {
  const url = raw.trim()
  if (!url) return ''
  if (/output=csv|format=csv|tqx=out:csv/i.test(url)) return url
  const id = url.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)?.[1]
  if (!id) return url
  const gid = url.match(/[#&?]gid=(\d+)/)?.[1]
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`
}

function parseMatrix(matrix: unknown[][]): LjoRow[] {
  const headerIndex = matrix.findIndex((row) => {
    const keys = row.map(normHeader)
    return (
      keys.some((k) => k === 'nomorpeserta' || k === 'namalengkap' || k === 'nama') &&
      keys.some((k) => k === 'jawaban') &&
      keys.some((k) => k === 'matapelajaran' || k === 'mapel')
    )
  })
  if (headerIndex < 0) {
    throw new Error('Header tidak dikenali. Pastikan ada kolom Nomor Peserta/Nama, Mata Pelajaran, dan Jawaban.')
  }
  const header = matrix[headerIndex]
  const indexByKey = new Map<keyof LjoRow, number>()
  header.forEach((value, index) => {
    const key = HEADER_ALIASES[normHeader(value)]
    if (key && !indexByKey.has(key)) indexByKey.set(key, index)
  })
  if (!indexByKey.has('subject') || !indexByKey.has('answers')) {
    throw new Error('Kolom Mata Pelajaran dan Jawaban wajib ada.')
  }
  const rows: LjoRow[] = []
  for (let r = headerIndex + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const out: LjoRow = {
      timestamp: '', email: '', score: '', name: '', participant_no: '', class: '',
      email_learning: '', subject: '', started: '', answers: '', device: '', submitted: '',
    }
    let filled = false
    for (const [key, index] of indexByKey) {
      const value = String(row[index] ?? '').trim()
      out[key] = value
      if (value) filled = true
    }
    if (!filled) continue
    rows.push(out)
  }
  if (rows.length === 0) throw new Error('Tidak ada baris data yang terbaca.')
  return rows
}

function readWorkbook(data: ArrayBuffer) {
  const wb = XLSX.read(data, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) throw new Error('Sheet pertama tidak ditemukan.')
  return XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  }) as unknown[][]
}

function readCsv(text: string) {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: 'greedy',
  })
  if (!parsed.data.length) {
    throw new Error('File CSV kosong atau tidak dapat dibaca.')
  }
  return parsed.data as unknown[][]
}

export default function ImportLjoModal({
  eventId,
  eventTitle,
  onClose,
  onDone,
}: {
  eventId: string
  eventTitle: string
  onClose: () => void
  onDone: () => Promise<void> | void
}) {
  const [url, setUrl] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [rows, setRows] = useState<LjoRow[]>([])
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [result, setResult] = useState<PreviewResult | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [batchText, setBatchText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState<'all' | PreviewStatus>('all')
  const [confirmOpen, setConfirmOpen] = useState(false)

  const pageSize = 25
  const filteredRows = useMemo(() => {
    const list = preview?.rows ?? []
    return filter === 'all' ? list : list.filter((r) => r.status === filter)
  }, [preview, filter])
  const pageRows = filteredRows.slice(page * pageSize, page * pageSize + pageSize)
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize))
  const needsConfirm = Boolean(
    preview && (preview.warning > 0 || preview.error > 0 || preview.existing > 0 || preview.duplicate > 0),
  )

  async function validateRows(nextRows: LjoRow[], nextOverwrite = overwrite, source = sourceName) {
    if (!nextRows.length) {
      setError('Tidak ada baris untuk divalidasi.')
      return
    }
    const { unique, duplicates } = prepareRows(nextRows)
    setBusy(true)
    setError(null)
    setConfirmOpen(false)
    const aggregate = emptyResult(nextRows.length)
    try {
      for (let start = 0; start < unique.length; start += BATCH_SIZE) {
        const batch = unique.slice(start, start + BATCH_SIZE)
        setBatchText(`Memvalidasi ${start + 1}–${start + batch.length} dari ${unique.length} baris…`)
        const { data, error: err } = await supabase.rpc('assessment_import_ljo_results', {
          p_event_id: eventId,
          p_rows: batch.map((item) => item.row),
          p_options: { overwrite_existing: nextOverwrite, source },
          p_dry_run: true,
        })
        if (err) throw new Error(`Batch ${Math.floor(start / BATCH_SIZE) + 1}: ${err.message}`)
        const res = data as unknown as PreviewResult
        addCounts(aggregate, res)
        ;(res.rows ?? []).forEach((row, index) => {
          const sourceRow = batch[index]
          if (sourceRow) aggregate.rows.push({ ...row, row_no: sourceRow.rowNo })
        })
      }
      aggregate.duplicate += duplicates.length
      aggregate.skipped += duplicates.length
      aggregate.rows.push(...duplicates)
      aggregate.rows.sort((a, b) => a.row_no - b.row_no)
      setPreview(aggregate)
      setPage(0)
      setFilter('all')
    } catch (e) {
      setPreview(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setBatchText('')
    }
  }

  async function loadFromUrl() {
    const target = toCsvUrl(url)
    if (!target) {
      setError('Masukkan link Google Sheet/CSV terlebih dahulu.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(target)
      if (!res.ok) throw new Error(`Gagal mengambil data (${res.status}). Pastikan sheet dipublikasikan ke web.`)
      const text = await res.text()
      const parsed = parseMatrix(readCsv(text))
      setRows(parsed)
      setSourceName('google_sheet_url')
      await validateRows(parsed, overwrite, 'google_sheet_url')
    } catch (e) {
      setPreview(null)
      setError(
        e instanceof Error
          ? `${e.message} Jika link tidak bisa diakses karena CORS/publikasi, unduh CSV/XLSX lalu unggah filenya.`
          : String(e),
      )
    } finally {
      setBusy(false)
    }
  }

  async function loadFromFile(file: File | null) {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv'
      const matrix = isCsv
        ? readCsv(await file.text())
        : readWorkbook(await file.arrayBuffer())
      const parsed = parseMatrix(matrix)
      setRows(parsed)
      setSourceName(file.name)
      await validateRows(parsed, overwrite, file.name)
    } catch (e) {
      setPreview(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function applyImport() {
    if (!preview || preview.importable === 0) return
    const { unique, duplicates } = prepareRows(rows)
    setBusy(true)
    setError(null)
    const aggregate = emptyResult(rows.length)
    aggregate.dry_run = false
    aggregate.duplicate = duplicates.length
    aggregate.skipped = duplicates.length
    try {
      for (let start = 0; start < unique.length; start += BATCH_SIZE) {
        const batch = unique.slice(start, start + BATCH_SIZE)
        setBatchText(`Mengimpor ${start + 1}–${start + batch.length} dari ${unique.length} baris…`)
        const { data, error: err } = await supabase.rpc('assessment_import_ljo_results', {
          p_event_id: eventId,
          p_rows: batch.map((item) => item.row),
          p_options: { overwrite_existing: overwrite, source: sourceName || 'ljo_alt' },
          p_dry_run: false,
        })
        if (err) throw new Error(`Batch ${Math.floor(start / BATCH_SIZE) + 1}: ${err.message}`)
        const res = data as unknown as PreviewResult
        addCounts(aggregate, res)
      }
      setResult(aggregate)
      setConfirmOpen(false)
      await onDone()
    } catch (e) {
      if (aggregate.imported + aggregate.updated > 0) await onDone()
      const message = e instanceof Error ? e.message : String(e)
      setError(
        `${message}. ${aggregate.imported + aggregate.updated > 0
          ? `Sebagian data sudah masuk (${aggregate.imported} baru, ${aggregate.updated} diperbarui); jalankan ulang untuk melanjutkan—data yang sudah ada akan dilewati.`
          : ''}`,
      )
    } finally {
      setBusy(false)
      setBatchText('')
    }
  }

  function chooseApply() {
    if (!preview || preview.importable === 0) return
    if (needsConfirm) {
      setConfirmOpen(true)
      return
    }
    void applyImport()
  }

  async function toggleOverwrite(checked: boolean) {
    setOverwrite(checked)
    if (preview && rows.length) await validateRows(rows, checked, sourceName)
  }

  return (
    <Modal
      title="Impor Hasil LJO Alternatif"
      description={`${eventTitle} · hasil dari Google Sheets/CSV masuk ke Hasil Penilaian`}
      onClose={onClose}
      size="xl"
    >
      <div className="space-y-4">
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}

        {!result && (
          <>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 text-sm font-semibold text-slate-800">1. Sumber data</div>
              <div className="grid gap-3 lg:grid-cols-2">
                <div>
                  <label className="label" htmlFor="ljo-import-url">Link Google Sheet publik (CSV)</label>
                  <div className="flex gap-2">
                    <input
                      id="ljo-import-url"
                      className="input"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/.../pub?output=csv"
                    />
                    <button className="btn-secondary whitespace-nowrap" onClick={() => void loadFromUrl()} disabled={busy}>
                      {busy ? <Spinner /> : <Link2 className="h-4 w-4" />} Ambil
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Rekomendasi: <b>Publish to web → CSV</b> atau{' '}
                    <code>.../gviz/tq?tqx=out:csv&amp;sheet=REKAP</code>. Jika CORS menolak, unduh CSV lalu unggah.
                  </p>
                </div>
                <div>
                  <label className="label" htmlFor="ljo-import-file">Atau unggah CSV/XLSX</label>
                  <label className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-sm text-slate-600 hover:border-brand-400">
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>{sourceName && !/^google_sheet/.test(sourceName) ? sourceName : 'Pilih file CSV/XLSX…'}</span>
                    <input
                      id="ljo-import-file"
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="hidden"
                      onChange={(e) => void loadFromFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Kolom standar: Timestamp, Email Address, Score, Nama Lengkap, Nomor Peserta, Kelas,
                Email_Belajar, Mata Pelajaran, Mulai, Jawaban, HP yg digunakan, Selesai.
              </p>
            </div>

            {preview && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-800">2. Pratinjau validasi</div>
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={overwrite}
                      onChange={(e) => void toggleOverwrite(e.target.checked)}
                      disabled={busy}
                    />
                    Timpa jawaban yang sudah ada (submitted/draft)
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                    <div className="text-lg font-bold text-emerald-700">{preview.importable}</div>
                    <div className="text-[11px] text-emerald-700">siap diimpor</div>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                    <div className="text-lg font-bold text-amber-700">{preview.warning}</div>
                    <div className="text-[11px] text-amber-700">perlu periksa</div>
                  </div>
                  <div className="rounded-lg border border-red-200 bg-red-50 p-2">
                    <div className="text-lg font-bold text-red-700">{preview.error}</div>
                    <div className="text-[11px] text-red-700">error</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <div className="text-lg font-bold text-slate-700">{preview.existing + preview.duplicate}</div>
                    <div className="text-[11px] text-slate-600">sudah ada / duplikat</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>{preview.total} baris</span>
                  <span>· skor dihitung {preview.score_computed}</span>
                  {preview.score_sheet_used > 0 && <span>· skor sheet dipakai {preview.score_sheet_used}</span>}
                  {preview.score_mismatch > 0 && <span>· beda skor sheet {preview.score_mismatch}</span>}
                </div>

                {batchText && <div className="text-xs font-medium text-brand-700">{batchText}</div>}

                <div className="flex flex-wrap items-center gap-2">
                  <select className="input !w-auto !py-1 text-xs" value={filter} onChange={(e) => { setFilter(e.target.value as typeof filter); setPage(0) }}>
                    <option value="all">Semua status</option>
                    <option value="valid">Siap</option>
                    <option value="warning">Periksa</option>
                    <option value="error">Error</option>
                    <option value="existing">Sudah ada</option>
                    <option value="duplicate">Duplikat</option>
                  </select>
                  <span className="text-xs text-slate-500">{filteredRows.length} baris</span>
                </div>

                <div className="max-h-[360px] overflow-auto rounded-lg border border-slate-200">
                  <table className="min-w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50">
                      <tr>
                        <th className="th">No</th>
                        <th className="th">Status</th>
                        <th className="th">No. Peserta</th>
                        <th className="th">Nama</th>
                        <th className="th">Kelas</th>
                        <th className="th">Mapel</th>
                        <th className="th">Skor</th>
                        <th className="th">Catatan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row) => (
                        <tr key={row.row_no} className="border-t border-slate-100 align-top">
                          <td className="td text-slate-400">{row.row_no}</td>
                          <td className="td">{statusBadge(row.status)}</td>
                          <td className="td font-mono text-[11px]">{row.participant_no ?? '—'}</td>
                          <td className="td">{row.name ?? '—'}</td>
                          <td className="td">{row.class ?? '—'}</td>
                          <td className="td">{row.subject ?? '—'}</td>
                          <td className="td">
                            {fmtScore(row.score)}
                            {row.score_sheet !== null && row.score_source === 'computed'
                              && Math.abs((row.score ?? 0) - row.score_sheet) > 0.01 && (
                              <span className="block text-[10px] text-amber-600">sheet {fmtScore(row.score_sheet)}</span>
                            )}
                          </td>
                          <td className="td max-w-[280px] text-slate-500">{row.message || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {filteredRows.length > pageSize && (
                  <div className="flex items-center justify-between text-xs">
                    <button className="btn-secondary !py-1" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
                      ← Sebelumnya
                    </button>
                    <span className="text-slate-500">Halaman {page + 1} / {pageCount}</span>
                    <button className="btn-secondary !py-1" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page >= pageCount - 1}>
                      Berikutnya →
                    </button>
                  </div>
                )}

                {needsConfirm && (
                  <Alert tone="warning" title="Perlu konfirmasi">
                    Ada baris yang perlu diperiksa. Baris error/duplikat dilewati; baris “sudah ada” hanya
                    ditimpa jika opsi timpa dicentang. Periksa pratinjau sebelum melanjutkan.
                  </Alert>
                )}

                {confirmOpen && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                      <div className="text-sm text-amber-800">
                        Impor <b>{preview.importable}</b> baris sekarang? {preview.skipped} baris akan dilewati.
                      </div>
                    </div>
                    <div className="mt-2 flex justify-end gap-2">
                      <button className="btn-secondary" onClick={() => setConfirmOpen(false)}>Batal</button>
                      <button className="btn-primary" onClick={() => void applyImport()} disabled={busy}>
                        {busy ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} Ya, impor
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                  <button className="btn-secondary" onClick={() => { setPreview(null); setResult(null); setRows([]); setError(null) }} disabled={busy}>
                    Ganti sumber
                  </button>
                  <button className="btn-secondary" onClick={() => void validateRows(rows, overwrite, sourceName)} disabled={busy || !rows.length}>
                    <RefreshCw className="h-4 w-4" /> Validasi ulang
                  </button>
                  <button className="btn-primary" onClick={chooseApply} disabled={busy || preview.importable === 0}>
                    {busy ? <Spinner /> : <Upload className="h-4 w-4" />} Impor {preview.importable} baris
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {result && (
          <div className="space-y-3">
            <Alert tone="success" title="Impor selesai">
              {result.imported} baru, {result.updated} diperbarui, {result.skipped} dilewati.
              {result.error > 0 && ` ${result.error} error.`}
              {result.duplicate > 0 && ` ${result.duplicate} duplikat.`}
            </Alert>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
                <div className="text-lg font-bold">{result.imported}</div>
                <div className="text-[11px]">baru</div>
              </div>
              <div className="rounded-lg bg-blue-50 p-2 text-blue-700">
                <div className="text-lg font-bold">{result.updated}</div>
                <div className="text-[11px]">diperbarui</div>
              </div>
              <div className="rounded-lg bg-slate-50 p-2 text-slate-700">
                <div className="text-lg font-bold">{result.skipped}</div>
                <div className="text-[11px]">dilewati</div>
              </div>
              <div className="rounded-lg bg-amber-50 p-2 text-amber-700">
                <div className="text-lg font-bold">{result.score_computed}</div>
                <div className="text-[11px]">skor dihitung</div>
              </div>
            </div>
            <div className="flex justify-end">
              <button className="btn-primary" onClick={onClose}>Selesai</button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
