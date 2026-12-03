import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { Download, Mail, Search, Trash2, Upload, UserCog } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface TeacherRow {
  id: string
  full_name: string
  nip: string | null
  user_id: string | null
}

interface TeacherEmailRow {
  id: string
  teacher_id: string
  email: string
  is_active: boolean
}

interface ImportRow {
  nip: string
  name: string
  email: string
}

type PreviewStatus = 'valid' | 'warning' | 'error'
interface PreviewRow extends ImportRow {
  rowNo: number
  status: PreviewStatus
  message: string
  teacherId: string | null
}

function norm(v: unknown) {
  return String(v ?? '').replace(/\s+/g, ' ').trim()
}

function nameTokens(name: string): string[] {
  return norm(name)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function checkTeacherEmail(emailRaw: string, teacherName: string): { status: PreviewStatus; message: string } {
  const email = norm(emailRaw).toLowerCase()
  if (!email) return { status: 'error', message: 'Email kosong' }
  if (!/^[a-z0-9._%+-]+@(guru|admin)\.smp\.belajar\.id$/.test(email)) {
    return { status: 'error', message: 'Domain harus @guru.smp.belajar.id / @admin.smp.belajar.id' }
  }
  const local = email.split('@')[0]
  const flat = local.replace(/[^a-z]/g, '')
  const tokens = nameTokens(teacherName).filter((t) => t.length >= 3)
  if (tokens.length === 0) return { status: 'warning', message: 'Nama singkat' }
  const matched = tokens.filter((t) => flat.includes(t.slice(0, 3))).length
  if (matched === 0) return { status: 'error', message: 'Email tidak cocok dengan nama guru' }
  if (matched === 1 && tokens.length > 1) {
    return { status: 'warning', message: 'Satu nama cocok; tetap diimpor' }
  }
  return { status: 'valid', message: 'Sesuai nama & domain' }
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
  const iNip = find(['nip', 'nuptk'])
  const iName = find(['nama'])
  const iEmail = find(['email belajar', 'email_belajar', 'email', 'e-mail'])
  const start = (headerIndex >= 0 ? headerIndex : 0) + 1
  const rows: ImportRow[] = []
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const nip = iNip >= 0 ? norm(row[iNip]) : ''
    const name = iName >= 0 ? norm(row[iName]) : ''
    const email = iEmail >= 0 ? norm(row[iEmail]).toLowerCase() : ''
    if (!email && !nip && !name) continue
    rows.push({ nip, name, email })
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

export default function TeacherEmailSection() {
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const [teachers, setTeachers] = useState<TeacherRow[]>([])
  const [emails, setEmails] = useState<TeacherEmailRow[]>([])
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
    rejected: number
    total: number
  } | null>(null)

  const emailByTeacher = useMemo(() => {
    const map = new Map<string, TeacherEmailRow>()
    for (const e of emails) map.set(e.teacher_id, e)
    return map
  }, [emails])

  const byNip = useMemo(() => {
    const map = new Map<string, TeacherRow>()
    for (const t of teachers) if (t.nip) map.set(t.nip.trim(), t)
    return map
  }, [teachers])

  const byName = useMemo(() => {
    const map = new Map<string, TeacherRow>()
    for (const t of teachers) map.set(norm(t.full_name).toLowerCase(), t)
    return map
  }, [teachers])

  const emailOwners = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of emails) map.set(e.email.toLowerCase(), e.teacher_id)
    return map
  }, [emails])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [teacherRows, emailRows] = await Promise.all([
        fetchAllRows<TeacherRow>('teachers', 'id,full_name,nip,user_id', {
          orderBy: { column: 'full_name' },
        }),
        fetchAllRows<TeacherEmailRow>(
          'teacher_learning_emails',
          'id,teacher_id,email,is_active',
          { orderBy: { column: 'email' } },
        ),
      ])
      setTeachers(teacherRows)
      setEmails(emailRows)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return teachers.filter((t) => {
      const email = emailByTeacher.get(t.id)
      if (filter === 'has' && !email) return false
      if (filter === 'empty' && email) return false
      if (!q) return true
      return (
        t.full_name.toLowerCase().includes(q) ||
        (t.nip ?? '').toLowerCase().includes(q) ||
        (email?.email ?? '').toLowerCase().includes(q)
      )
    })
  }, [teachers, query, filter, emailByTeacher])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, filter, pagination.setPage])

  const withEmail = teachers.filter((t) => emailByTeacher.has(t.id)).length
  const linked = teachers.filter((t) => t.user_id).length

  const previewRows = useMemo<PreviewRow[]>(() => {
    const seen = new Set<string>()
    return importRows.map((row, idx) => {
      const teacher =
        (row.nip && byNip.get(row.nip)) ||
        (row.name && byName.get(norm(row.name).toLowerCase())) ||
        null
      const base = { ...row, rowNo: idx + 1 }
      if (!teacher) {
        return { ...base, status: 'error', message: 'Guru tidak ditemukan (NIP/nama)', teacherId: null }
      }
      const check = checkTeacherEmail(row.email, teacher.full_name)
      if (check.status === 'error') {
        return { ...base, status: 'error', message: check.message, teacherId: teacher.id }
      }
      const key = row.email.toLowerCase()
      if (seen.has(key)) {
        return { ...base, status: 'error', message: 'Email duplikat di file', teacherId: teacher.id }
      }
      seen.add(key)
      const owner = emailOwners.get(key)
      if (owner && owner !== teacher.id) {
        return { ...base, status: 'error', message: 'Email sudah dipakai guru lain', teacherId: teacher.id }
      }
      return { ...base, status: check.status, message: check.message, teacherId: teacher.id }
    })
  }, [importRows, byNip, byName, emailOwners])

  const previewCounts = useMemo(
    () => ({
      valid: previewRows.filter((r) => r.status === 'valid').length,
      warning: previewRows.filter((r) => r.status === 'warning').length,
      error: previewRows.filter((r) => r.status === 'error').length,
    }),
    [previewRows],
  )

  const importable = previewRows.filter((r) => r.status !== 'error')

  async function submitImport() {
    if (importable.length === 0) {
      setImportError('Tidak ada baris valid untuk diimpor.')
      return
    }
    setImportBusy(true)
    setImportError(null)
    setImportResult(null)
    let created = 0
    let updated = 0
    let errors = 0
    try {
      const chunkSize = 200
      for (let i = 0; i < importable.length; i += chunkSize) {
        const chunk = importable.slice(i, i + chunkSize).map((r) => ({
          nip: r.nip,
          name: r.name,
          email: r.email,
        }))
        const { data, error: err } = await supabase.rpc('admin_import_teacher_learning_emails', {
          p_rows: chunk,
        })
        if (err) throw new Error(err.message)
        const res = data as { created: number; updated: number; errors: number }
        created += res.created
        updated += res.updated
        errors += res.errors
      }
      setImportResult({
        created,
        updated,
        errors,
        rejected: previewCounts.error,
        total: previewRows.length,
      })
      await load()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImportBusy(false)
    }
  }

  async function removeEmail(row: TeacherEmailRow) {
    if (!window.confirm(`Hapus email belajar ${row.email}? Identitas login email ini juga dilepas.`)) return
    const { error: err } = await supabase.from('teacher_learning_emails').delete().eq('id', row.id)
    if (err) setError(err.message)
    else {
      setNotice(`Email ${row.email} dihapus.`)
      await load()
    }
  }

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['No', 'NAMA', 'NIP', 'EMAIL_BELAJAR'],
      ['1', 'Nama Guru Contoh', '198001012005011001', 'namaguru@guru.smp.belajar.id'],
    ])
    ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 20 }, { wch: 38 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Email Guru')
    XLSX.writeFile(wb, 'template-import-email-guru.xlsx')
  }

  const exportRows = filtered.map((t, i) => [
    i + 1,
    t.full_name,
    t.nip ?? '—',
    emailByTeacher.get(t.id)?.email ?? '—',
    t.user_id ? 'Aktif' : 'Belum',
  ])

  return (
    <div>
      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          Email belajar guru dipakai untuk login selain username/NIP. Domain{' '}
          <span className="font-mono">@guru.smp.belajar.id</span> atau{' '}
          <span className="font-mono">@admin.smp.belajar.id</span>.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <TableExportToolbar
            title="Email Belajar Guru"
            subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
              selectedSemester?.name ?? ''
            }`}
            columns={['No', 'Nama', 'NIP', 'Email Belajar', 'Akun']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
          <button className="btn-secondary" onClick={downloadTemplate}>
            <Download className="h-4 w-4" /> Template
          </button>
          <button className="btn-primary" onClick={() => setShowImport(true)}>
            <Upload className="h-4 w-4" /> Import Email Guru
          </button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total guru</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{teachers.length}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya email</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{withEmail}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya akun</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{linked}</div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / NIP / email…"
          />
        </div>
        <select
          className="input max-w-[200px]"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          aria-label="Filter email guru"
        >
          <option value="all">Semua guru</option>
          <option value="has">Sudah punya email</option>
          <option value="empty">Belum punya email</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat email guru…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<UserCog className="h-5 w-5" />} title="Tidak ada data" description="Import email guru atau ubah filter." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">Nama</th>
                  <th className="th">NIP</th>
                  <th className="th">Email Belajar</th>
                  <th className="th">Akun</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((t, idx) => {
                  const email = emailByTeacher.get(t.id)
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/60">
                      <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                      <td className="td font-medium text-slate-800">{t.full_name}</td>
                      <td className="td font-mono text-xs">{t.nip || '—'}</td>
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
                        {t.user_id ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Belum</Badge>}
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
            itemLabel="guru"
          />
        </div>
      )}

      {showImport && (
        <Modal
          title="Import Email Belajar Guru"
          description="Format: No, NAMA, NIP (opsional), EMAIL_BELAJAR. Domain @guru.smp.belajar.id atau @admin.smp.belajar.id. Baris merah dilewati."
          onClose={() => setShowImport(false)}
          size="xl"
        >
          <div className="space-y-3">
            {importError && <Alert tone="error">{importError}</Alert>}
            {importResult && (
              <Alert tone="success" title="Import selesai">
                {importResult.total} baris: {importResult.created} baru, {importResult.updated}{' '}
                diperbarui, {importResult.errors} gagal RPC, {importResult.rejected} dilewati validasi.
              </Alert>
            )}
            <div>
              <label className="label" htmlFor="teacher-email-file">File XLSX / CSV</label>
              <input
                id="teacher-email-file"
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="input"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  setImportError(null)
                  setImportResult(null)
                  setImportRows([])
                  setImportFileName(file?.name ?? '')
                  if (!file) return
                  void parseFile(file)
                    .then((rows) => {
                      if (rows.length === 0) setImportError('Tidak ada baris email yang dapat dibaca.')
                      else setImportRows(rows)
                    })
                    .catch((err) => setImportError(err instanceof Error ? err.message : String(err)))
                }}
              />
              {importFileName && (
                <p className="mt-1 text-xs text-slate-500">
                  {importFileName} · {importRows.length} baris ·{' '}
                  <span className="text-emerald-700">{previewCounts.valid} valid</span> ·{' '}
                  <span className="text-amber-700">{previewCounts.warning} peringatan</span> ·{' '}
                  <span className="text-red-600">{previewCounts.error} dilewati</span>
                </p>
              )}
            </div>
            {importRows.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">No</th>
                      <th className="th">Nama</th>
                      <th className="th">NIP</th>
                      <th className="th">Email</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.slice(0, 100).map((r) => (
                      <tr key={r.rowNo} className="border-t border-slate-100">
                        <td className="td">{r.rowNo}</td>
                        <td className="td">{r.name || '—'}</td>
                        <td className="td font-mono">{r.nip || '—'}</td>
                        <td className="td font-mono">{r.email || '—'}</td>
                        <td className="td">
                          {r.status === 'valid' ? (
                            <Badge tone="green">Valid</Badge>
                          ) : r.status === 'warning' ? (
                            <Badge tone="amber">{r.message}</Badge>
                          ) : (
                            <Badge tone="red">{r.message}</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setShowImport(false)}>Tutup</button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitImport()}
                disabled={importBusy || importable.length === 0}
              >
                {importBusy ? <Spinner /> : <Upload className="h-4 w-4" />} Import {importable.length || ''} Email
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
