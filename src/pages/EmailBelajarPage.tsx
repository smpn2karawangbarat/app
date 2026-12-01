import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { Download, Mail, Search, Trash2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'

interface StudentRow {
  id: string
  full_name: string
  nisd: string
  nisn: string | null
  user_id: string | null
}

interface EmailRow {
  id: string
  student_id: string
  email: string
  is_active: boolean
}

interface ImportRow {
  nisd: string
  nisn: string
  email: string
}

function norm(v: unknown) {
  return String(v ?? '').replace(/\s+/g, ' ').trim()
}

function parseMatrix(matrix: unknown[][]): ImportRow[] {
  if (matrix.length === 0) return []
  const headerIndex = matrix.findIndex((row) =>
    row.some((c) => norm(c).toLowerCase().includes('email')),
  )
  const header = (matrix[headerIndex >= 0 ? headerIndex : 0] ?? []).map((c) =>
    norm(c).toLowerCase(),
  )
  const find = (aliases: string[]) =>
    header.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
  let iNisd = find(['nipd', 'nisd', 'nomor induk'])
  let iNisn = find(['nisn'])
  let iEmail = find(['email belajar', 'email', 'e-mail'])
  if (iEmail < 0) iEmail = 2
  if (iNisd < 0) iNisd = 0
  if (iNisn < 0) iNisn = 1
  const start = (headerIndex >= 0 ? headerIndex : 0) + 1
  const rows: ImportRow[] = []
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const nisd = norm(row[iNisd])
    const nisn = norm(row[iNisn])
    const email = norm(row[iEmail]).toLowerCase()
    if (!email && !nisd && !nisn) continue
    if (!email) continue
    rows.push({ nisd, nisn, email })
  }
  return rows
}

async function parseFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text()
    const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: 'greedy' })
    return parseMatrix((parsed.data ?? []) as unknown[][])
  }
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  }) as unknown[][]
  return parseMatrix(matrix)
}

export default function EmailBelajarPage() {
  const [students, setStudents] = useState<StudentRow[]>([])
  const [emails, setEmails] = useState<EmailRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'has' | 'empty'>('all')
  const [showImport, setShowImport] = useState(false)
  const [importRows, setImportRows] = useState<ImportRow[]>([])
  const [importFileName, setImportFileName] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<{
    created: number
    updated: number
    errors: number
    total: number
  } | null>(null)

  const emailByStudent = useMemo(() => {
    const map = new Map<string, EmailRow>()
    for (const e of emails) map.set(e.student_id, e)
    return map
  }, [emails])

  async function load() {
    setLoading(true)
    setError(null)
    const [sRes, eRes] = await Promise.all([
      supabase
        .from('students')
        .select('id,full_name,nisd,nisn,user_id')
        .order('full_name')
        .limit(4000),
      supabase
        .from('student_learning_emails')
        .select('id,student_id,email,is_active')
        .limit(4000),
    ])
    if (sRes.error) setError(sRes.error.message)
    else setStudents((sRes.data ?? []) as unknown as StudentRow[])
    if (eRes.error) setError(eRes.error.message)
    else setEmails((eRes.data ?? []) as unknown as EmailRow[])
    setLoading(false)
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return students.filter((s) => {
      const email = emailByStudent.get(s.id)
      if (filter === 'has' && !email) return false
      if (filter === 'empty' && email) return false
      if (!q) return true
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.nisd.toLowerCase().includes(q) ||
        (s.nisn ?? '').toLowerCase().includes(q) ||
        (email?.email ?? '').toLowerCase().includes(q)
      )
    })
  }, [students, query, filter, emailByStudent])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, filter, pagination.setPage])

  const withEmail = students.filter((s) => emailByStudent.has(s.id)).length
  const linkedAccounts = students.filter((s) => s.user_id).length

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['NIPD', 'NISN', 'Email Belajar'],
      ['2400000001', '', 'siswa@belajar.id'],
    ])
    ws['!cols'] = [{ wch: 16 }, { wch: 14 }, { wch: 30 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Email Belajar')
    XLSX.writeFile(wb, 'template-import-email-belajar.xlsx')
  }

  async function onFile(file: File | null) {
    setImportError(null)
    setImportResult(null)
    setImportRows([])
    setImportFileName(file?.name ?? '')
    if (!file) return
    try {
      const rows = await parseFile(file)
      if (rows.length === 0) {
        setImportError('Tidak ada baris email yang dapat dibaca. Pastikan ada kolom Email.')
        return
      }
      setImportRows(rows)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    }
  }

  async function submitImport() {
    if (importRows.length === 0) return
    setImportBusy(true)
    setImportError(null)
    setImportResult(null)
    let created = 0
    let updated = 0
    let errors = 0
    try {
      const chunkSize = 200
      for (let i = 0; i < importRows.length; i += chunkSize) {
        const chunk = importRows.slice(i, i + chunkSize)
        const { data, error: err } = await supabase.rpc('admin_import_learning_emails', {
          p_rows: chunk,
        })
        if (err) throw new Error(err.message)
        const res = data as { created: number; updated: number; errors: number }
        created += res.created
        updated += res.updated
        errors += res.errors
      }
      setImportResult({ created, updated, errors, total: importRows.length })
      await load()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImportBusy(false)
    }
  }

  async function removeEmail(row: EmailRow) {
    if (!window.confirm(`Hapus email belajar ${row.email}? Identitas login email ini juga dilepas.`)) return
    const { error: err } = await supabase.from('student_learning_emails').delete().eq('id', row.id)
    if (err) setError(err.message)
    else {
      setNotice(`Email ${row.email} dihapus.`)
      await load()
    }
  }

  return (
    <div>
      <PageHeader
        title="Email Belajar Siswa"
        description="Email belajar (mis. belajar.id) sebagai identitas login alternatif siswa. Import dari XLSX/CSV; email otomatis aktif sebagai identitas login saat siswa punya akun."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={downloadTemplate}>
              <Download className="h-4 w-4" /> Template
            </button>
            <button className="btn-primary" onClick={() => setShowImport(true)}>
              <Upload className="h-4 w-4" /> Import Email
            </button>
          </div>
        }
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total siswa</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{students.length}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya email</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{withEmail}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya akun</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{linkedAccounts}</div>
          <div className="text-[11px] text-slate-400">email aktif sebagai login setelah akun ada</div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / NIPD / NISN / email…"
          />
        </div>
        <select
          className="input max-w-[220px]"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          aria-label="Filter email"
        >
          <option value="all">Semua siswa</option>
          <option value="has">Sudah punya email</option>
          <option value="empty">Belum punya email</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat email belajar…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Mail className="h-5 w-5" />} title="Tidak ada data" description="Import email belajar atau ubah filter." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Nama Siswa</th>
                  <th className="th">NIPD</th>
                  <th className="th">NISN</th>
                  <th className="th">Email Belajar</th>
                  <th className="th">Akun</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((s) => {
                  const email = emailByStudent.get(s.id)
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="td font-medium text-slate-800">{s.full_name}</td>
                      <td className="td font-mono text-xs">{s.nisd}</td>
                      <td className="td font-mono text-xs">{s.nisn || '—'}</td>
                      <td className="td">
                        {email ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-brand-700">
                            <Mail className="h-3.5 w-3.5" /> {email.email}
                          </span>
                        ) : (
                          <Badge tone="amber">Belum ada</Badge>
                        )}
                      </td>
                      <td className="td">
                        {s.user_id ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Belum</Badge>}
                      </td>
                      <td className="td text-right">
                        {email && (
                          <button
                            type="button"
                            className="text-xs text-red-600 hover:underline"
                            onClick={() => void removeEmail(email)}
                          >
                            <Trash2 className="inline h-3.5 w-3.5" /> Hapus
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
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

      {showImport && (
        <Modal
          title="Import Email Belajar"
          description="Format: NIPD, NISN (opsional), Email Belajar. Email dipakai sebagai identitas login alternatif."
          onClose={() => setShowImport(false)}
          size="lg"
        >
          <div className="space-y-3">
            {importError && <Alert tone="error">{importError}</Alert>}
            {importResult && (
              <Alert tone="success" title="Import selesai">
                {importResult.total} baris: {importResult.created} baru, {importResult.updated}{' '}
                diperbarui, {importResult.errors} gagal.
              </Alert>
            )}
            <div>
              <label className="label" htmlFor="email-file">File XLSX / CSV</label>
              <input
                id="email-file"
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="input"
                onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
              />
              {importFileName && (
                <p className="mt-1 text-xs text-slate-500">
                  {importFileName} · {importRows.length} baris email terbaca
                </p>
              )}
            </div>
            {importRows.length > 0 && (
              <div className="max-h-52 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">NIPD</th>
                      <th className="th">NISN</th>
                      <th className="th">Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 50).map((r, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="td font-mono">{r.nisd || '—'}</td>
                        <td className="td font-mono">{r.nisn || '—'}</td>
                        <td className="td font-mono">{r.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setShowImport(false)}>
                Tutup
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitImport()}
                disabled={importBusy || importRows.length === 0}
              >
                {importBusy ? <Spinner /> : <Upload className="h-4 w-4" />} Import{' '}
                {importRows.length || ''} Email
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
